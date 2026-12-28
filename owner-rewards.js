import {supabase,$,esc,err,money,todayIndia,readableDate,readSettings} from "./farm-core.js";
import {couponLabel} from "./plan-billing.js?v=20261227f";

const terms=["monthly","quarterly"];
let saved=null,editing=null,busy=false,loaded=false,masterEarning=true;
function status(id,text="",error=false){
 const el=$("#"+id);
 el.className=text?(error?"error":"success"):"";
 el.textContent=text;
}
function lock(value){
 busy=value;
 for(const id of ["saveCoupon","saveLoyalty"])$("#"+id).disabled=value||!saved;
 $("#reloadRewards").disabled=$("#cancelCoupon").disabled=value;
 for(const b of document.querySelectorAll("#couponList button"))b.disabled=value;
}
function explain(){
 const examples=[];
 for(const term of terms){
   const enable=$("#"+term+"Enabled").checked,a=$("#"+term+"Reward"),m=$("#"+term+"Minimum");
   a.disabled=m.disabled=!enable;
   if(enable&&a.value&&m.value)examples.push((term==="monthly"?"30 days":"90 days")+" · Pay at least "+money(m.value)+" after credits and discounts to earn "+money(a.value)+".");
 }
 $("#loyaltyExplanation").textContent=(masterEarning?"":"New earning is paused in Control Centre. Saved amounts are retained. ")+(examples.join(" ")||"Only the payment you verify counts toward the minimum. Unused rewards carry forward.");
}
function showSettings(settings){
 $("#offersPaused").classList.toggle("hide",settings.coupons_enabled!==false);
 masterEarning=settings.loyalty_earning_enabled!==false;
 saved={};
 for(const term of terms){
   const amount=Number(settings[term+"_reward"]||0),minimum=Number(settings[term+"_reward_minimum"]||0);
   saved[term+"_reward"]=amount;
   saved[term+"_reward_minimum"]=minimum;
   $("#"+term+"Enabled").checked=amount>0;
   $("#"+term+"Reward").value=amount||"";
   $("#"+term+"Minimum").value=minimum||"";
 }
 explain();
}
async function saveRewards(e){
 e.preventDefault();
 if(!saved||busy)return;
 try{
   const values={};
   for(const term of terms){
     const active=$("#"+term+"Enabled").checked;
     const amount=active?Number($("#"+term+"Reward").value):0;
     const minimum=active?Number($("#"+term+"Minimum").value):0;
     if(active&&(!(amount>0)||!(minimum>=amount)))throw Error("Each reward must be positive and no higher than the minimum payment.");
     values[term+"_reward"]=amount;values[term+"_reward_minimum"]=minimum;
   }
   const summary=terms.map(t=>(t==="monthly"?"30 days":"90 days")+" · "+(values[t+"_reward"]?money(values[t+"_reward"])+" back on payments of at least "+money(values[t+"_reward_minimum"]):"Off"));
   if(!confirm("Save these rules for future requests?\n"+summary.join("\n")))return;
   lock(true);
   let query=supabase.from("settings").update(values).eq("id",1);
   for(const [key,old] of Object.entries(saved))query=query.eq(key,old);
   const {data,error}=await query.select("*").maybeSingle();
   if(error)throw error;
   if(!data)throw Error("These rules changed elsewhere. Refresh offers and review them again.");
   showSettings(data);
   status("loyaltyResult","Reward rules saved. Existing plans are unchanged.");
 }catch(e){status("loyaltyResult",err(e),true);}
 finally{lock(false);}
}
function setKind(){
 const percent=$("#couponKind").value==="percent";
 $("#couponValue").max=percent?"99.99":"99999999.99";
 $("#amountLabel").textContent=percent?"Discount (%)":"Discount (₹)";
}
const offerTypes={welcome:"First-order welcome",festival:"Festival special",regular:"Standard coupon"};
function setOfferType(){
 const type=$("#couponType").value,welcome=type==="welcome",festival=type==="festival";
 $("#offerRule").textContent=welcome?"Verified customers can use one welcome code on their first order. Pending orders and plans count. Rejected requests release eligibility.":
  festival?"Choose the festival name and inclusive dates. Verified customers see the offer in My Account and at checkout during this period.":"Select a welcome or festival offer to add special terms.";
 $("#offerNameField").classList.toggle("hide",type==="regular");
 $("#offerNameLabel").textContent=festival?"Festival name":"Welcome message (optional)";
 $("#offerName").placeholder=festival?"e.g. Sankranti":"e.g. Welcome to the farm";
 $("#offerName").required=festival;
 $("#couponPersonal").disabled=welcome;
 if(welcome)$("#couponPersonal").value="1";
}
function edit(c=null){
 editing=c;
 $("#couponForm").reset();
 $("#couponCode").readOnly=!!c;
 $("#couponType").value=c?.offer_type||"regular";
 $("#couponType").disabled=!!c;
 $("#offerName").value=c?.offer_title||"";
 $("#couponTitle").textContent=c?"Edit "+c.code:"New offer";
 $("#couponCode").value=c?.code||"";
 $("#couponKind").value=c?.kind||"amount";
 $("#couponValue").value=c?.value??"";
 $("#couponMinimum").value=c?.minimum||"";
 $("#couponStart").value=c?.starts_on||todayIndia();
 $("#couponEnd").value=c?.ends_on||"";
 $("#couponPersonal").value=c?.per_customer||1;
 $("#couponLimit").value=c?.total_limit??"";
 $("#couponActive").checked=!!c?.active;
 setKind();setOfferType();status("couponResult");
}
function offerState(c){
 if(!c.active)return "Disabled";
 if(c.ends_on<todayIndia())return "Expired";
 if(c.starts_on>todayIndia())return "Scheduled";
 if(c.total_limit!=null&&c.reserved_uses>=c.total_limit)return "Limit reached";
 return "Active";
}
function offerHeading(c){
 return esc(offerTypes[c.offer_type]||offerTypes.regular)+(c.offer_title?" · "+esc(c.offer_title):"");
}
async function historyList(){
 const root=$("#offerChanges");
 try{
  const {data,error}=await supabase.rpc("owner_offer_changes");
  if(error||!Array.isArray(data))throw Error();
  root.innerHTML=data.map(c=>'<div class="item"><div><b>'+offerHeading(c)+'</b><br>'+esc(couponLabel(c,money))+' · '+(c.active?'Enabled':'Disabled')+
   '<p>'+esc(c.starts_on)+' – '+esc(c.ends_on)+' · '+Number(c.per_customer)+' per customer · '+(c.total_limit?Number(c.total_limit)+' total':'No total limit')+
   '</p><span class="muted sm">'+esc(new Date(c.changed_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}))+' IST</span></div></div>').join("")||"No changes recorded yet.";
 }catch{root.textContent="Offer history could not load. Refresh offers to retry.";}
}
async function listCoupons(){
 const rows=[];
 for(let n=0;;n+=100){
   const {data,error}=await supabase.from("owner_coupon_usage").select("*").order("code").range(n,n+99);
   if(error)throw error;
   rows.push(...data);
   if(data.length<100)break;
 }
 const list=$("#couponList");
 list.replaceChildren();
 if(!rows.length)list.textContent="No coupons saved yet.";
 for(const c of rows){
   const line=document.createElement("div");
   line.className="item";
   line.innerHTML='<div><span class="offer-caption">'+offerHeading(c)+'</span><br><strong>'+esc(couponLabel(c,money))+'</strong> <span class="tag">'+esc(offerState(c))+'</span>'+
     '<p>'+esc(readableDate(c.starts_on))+' – '+esc(readableDate(c.ends_on))+'</p><p>'+esc(c.reserved_uses)+' used'+
     (c.total_limit?' of '+esc(c.total_limit):'')+' · '+esc(c.per_customer)+' per customer · '+esc(money(c.reserved_discount||0))+' in discounts including pending orders</p></div><div class="actions">'+
     '<button type="button" class="button secondary">Edit</button><button type="button" class="button secondary">'+(c.active?'Disable':'Enable')+'</button></div>';
   const [change,toggle]=line.querySelectorAll("button");
   change.addEventListener("click",()=>{edit(c);$("#couponTitle").scrollIntoView({block:"nearest"});$("#couponValue").focus();});
   toggle.addEventListener("click",()=>saveCode(c,{active:!c.active}));
   list.append(line);
 }
 await historyList();
}
async function saveCode(c,values){
 if(busy||!saved)return;
 const code=c?.code||values.code;
 const action=values.active?"Enable":"Save disabled";
 const toggle=Object.keys(values).length===1;
 if(values.active&&(values.ends_on||c?.ends_on)<todayIndia()){
   status("couponResult","Choose a current or future expiry date before enabling this coupon.",true);
   $("#couponResult").scrollIntoView({block:"nearest"});return;
 }
 if(!confirm((toggle&&!values.active?"Disable":action)+" "+code+" for one-time orders?"))return;
 lock(true);
 try{
   const table=supabase.from("order_coupons");
   const q=c?table.update({...values,revision:crypto.randomUUID()}).eq("id",c.id).eq("revision",c.revision):table.insert(values);
   const {data,error}=await q.select("id").maybeSingle();
   if(error)throw error;
   if(!data)throw Error("This coupon has changed. Refresh offers and try again.");
   if(!toggle||editing?.id===c?.id)edit();
   status("couponResult",code+" saved.");
   try{await listCoupons();}catch{status("couponResult",code+" saved. Refresh offers to see the list.",true);}
 }catch(e){status("couponResult",e.code==="23505"?"This code is already in use. Edit the saved coupon instead.":err(e),true);}
 finally{lock(false);}
}
function saveCoupon(e){
 e.preventDefault();
 const code=$("#couponCode").value.trim().toUpperCase();
 if(!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code))return status("couponResult","Use 3–32 letters, numbers, underscores or hyphens. Start with a letter or digit.",true);
 const v={kind:$("#couponKind").value,value:Number($("#couponValue").value),minimum:Number($("#couponMinimum").value),
   starts_on:$("#couponStart").value,ends_on:$("#couponEnd").value,per_customer:Number($("#couponPersonal").value),
   total_limit:Number($("#couponLimit").value)||null,active:$("#couponActive").checked};
 if(v.ends_on<v.starts_on)return status("couponResult","The last day must be on or after the first day.",true);
 const type=$("#couponType").value;
 v.offer_title=type==="regular"?"":$("#offerName").value.trim();
 if(type==="festival"&&!v.offer_title)return status("couponResult","Enter the festival name.",true);
 if(type==="welcome")v.per_customer=1;
 if(!editing){v.code=code;v.offer_type=type;}
 return saveCode(editing,v);
}
export async function loadRewards(refresh=false){
 if(busy||(loaded&&!refresh))return;
 lock(true);
 try{
   const [settings]=await Promise.all([readSettings(),listCoupons()]);
   showSettings(settings);edit();loaded=true;status("loyaltyResult");
 }catch(e){saved=null;loaded=false;status("loyaltyResult","Could not load offers. Refresh to retry. "+err(e),true);}
 finally{lock(false);}
}
export function initRewards(){
 $("#loyaltyForm").addEventListener("input",explain);
 $("#loyaltyForm").addEventListener("submit",saveRewards);
 $("#couponType").addEventListener("change",setOfferType);
 $("#couponKind").addEventListener("change",setKind);
 $("#couponForm").addEventListener("submit",saveCoupon);
 $("#cancelCoupon").addEventListener("click",()=>edit());
 $("#reloadRewards").addEventListener("click",()=>loadRewards(true));
}

import {supabase,session,esc,fetchCatalog,todayIndia,money} from "./farm-core.js";
import {readLayout,visibleCatalog} from "./shop-layout.js?v=20261229i";
const root=document.getElementById("groceries");
const t=(en,te,hi=en)=>document.documentElement.lang==="te"?te:document.documentElement.lang==="hi"?hi:en;
let intended="",uid="",prefs={},catalog,lines=[],suggestions=[],serial=0,addPacks=null,order=false,working=false,clock;
const get=id=>root.querySelector("#"+id),entry=id=>lines.find(r=>r.variant_id===id);
function pack(id){
 const v=catalog.variants.find(v=>v.id===id),p=catalog.products.find(p=>p.id===v?.product_id);
 return {v,p,label:p?(t(p.name_en,p.name_te||p.name_en)+" · "+v.size):t("Unavailable pack","అందుబాటులో లేదు","अनुपलब्ध")};
}
function usable(l){
 const {p,v}=pack(l.variant_id);
 return !!(p&&l.quantity&&v.available&&v.price>0&&!p.requires_preferred_date&&(!order||(p.availability&&(v.left??1000)>=l.quantity)));
}
function showMessage(msg){
 const el=get("groceryStatus");if(el)el.textContent=msg;
}
function btn(action,label,id="",val=""){
 return `<button class="button secondary" type="button" data-gl="${action}" data-pack="${esc(id)}" data-value="${esc(val)}">${esc(label)}</button>`;
}
function due(r){return !!(prefs.reminders_enabled&&r.due_on&&r.due_on<=todayIndia()&&pack(r.variant_id).p);}
function render(){
 if(!catalog)return;
 const count=lines.filter(due).length,enabled=prefs.lists_enabled||prefs.reminders_enabled;
 if(!enabled&&!lines.length){root.hidden=true;return;}
 root.hidden=false;
 const title=t("Grocery list & refills","సరుకుల జాబితా & రిమైండర్లు","किराना सूची और रिमाइंडर");
 const summary=`<summary>${title} ${count?`<b>${count} ${t("due","ఈరోజు","आज")}</b>`:""}</summary>`;
 if(!uid){
  root.innerHTML=summary+`<p><a href="account.html#groceries">${t("Sign in to manage your list and reminders","మీ జాబితా కోసం సైన్ ఇన్ చేయండి","साइन इन करें")}</a></p>`;
  return;
 }
 const all=catalog.variants.map(v=>pack(v.id)).filter(x=>x.p).sort((a,b)=>a.label.localeCompare(b.label));
 const active=get("groceryPack")?.value;
 const opts=all.map(x=>`<option value="${esc(x.v.id)}" ${x.v.id===active?"selected":""}>${esc(x.label)}</option>`).join("");
 const eligible=lines.filter(usable);
 const details=[...lines].sort((a,b)=>Number(due(b))-Number(due(a))).map(r=>{
  const id=r.variant_id,{p,v,label}=pack(id),isDue=due(r);
  return `<div class="gl-line" data-due="${isDue}"><div><strong>${esc(label)}</strong>
   ${r.quantity?`<div>× ${r.quantity} ${p&&v.price>0?esc(money(v.price*r.quantity)):""}
    ${!usable(r)?t(" · Check availability or date"," · లభ్యత లేదా తేదీ చూడండి"," · उपलब्धता जाँचें"):""}</div>`:""}
   ${r.due_on?`<div>${!prefs.reminders_enabled||!p?t("Paused","విరామం","बंद"):isDue?t("Refill due","మళ్లీ కొనాల్సిన సమయం","फिर खरीदें"):t("Next refill","తదుపరి రిమైండర్","अगला रिमाइंडर")} · ${esc(r.due_on)} · ${r.interval_days} ${t("days","రోజులు","दिन")}</div>`:""}</div>
   <div class="gl-actions">${p&&enabled?btn("edit",t("Edit","మార్చండి","बदलें"),id):""}
   ${isDue?btn("refilled",t("Refilled","కొన్నాను","खरीद लिया"),id)+btn("later",t("Tomorrow","రేపు","कल"),id):""}
   ${r.due_on?btn("stop",t("Stop reminder","రిమైండర్ ఆపు","रिमाइंडर रोकें"),id):""}
   ${r.quantity?btn("remove",t("Remove from list","జాబితా నుండి తొలగించు","सूची से हटाएँ"),id):""}</div></div>`;
 }).join("");
 root.innerHTML=summary+`<p>${t("Reminders appear here when signed in. Saving a pack never places an order.","సైన్ ఇన్ చేసినప్పుడు ఇక్కడ రిమైండర్లు కనిపిస్తాయి. జాబితాలో ఉంచితే ఆర్డర్ కాదు.","साइन इन करने पर यहाँ रिमाइंडर दिखेंगे। सेव करने से ऑर्डर नहीं होता।")}</p>
 <fieldset ${working?"disabled":""}>${enabled&&opts?`<label>${t("Product and pack","ఉత్పత్తి & ప్యాక్","उत्पाद और पैक")}<select id="groceryPack">${opts}</select></label>
 <div class="gl-actions">${prefs.lists_enabled?`<label>${t("Quantity","పరిమాణం","मात्रा")}<input type="number" id="groceryQty" min="1" max="1000" required value="1"></label>${btn("save",t("Save quantity","పరిమాణం సేవ్","मात्रा सेव करें"))}`:""}
 ${prefs.reminders_enabled?`<label>${t("Remind every (days)","ప్రతి ఎన్ని రోజులకు","कितने दिन बाद")}<input type="number" id="groceryDays" min="1" max="365" required value="7"></label>${btn("remind",t("Set reminder","రిమైండర్ పెట్టు","रिमाइंडर लगाएँ"))}`:""}</div>`:""}
 <p id="groceryStatus" role="status"></p>
 ${prefs.lists_enabled&&eligible.length?(addPacks?btn("basket",order?t("Add available to basket","బుట్టలో చేర్చు","टोकरी में डालें"):t("Add available to interest list","ఆసక్తి జాబితాలో చేర్చు","रुचि सूची में डालें"))+" ("+eligible.length+")":`<a href="./index.html#groceries">${t("Review list in shop","షాపులో జాబితా చూడండి","दुकान में देखें")}</a>`):""}
 ${details}
 ${suggestions.length?`<h3>${t("Bought more than once in 90 days","90 రోజుల్లో మళ్లీ కొన్నవి","90 दिनों में दोबारा खरीदे")}</h3>
 ${suggestions.map(s=>`<div class="gl-line">${esc(pack(s.variant_id).label)} × ${s.quantity}${btn("suggest",t("Add to list","జాబితాలో చేర్చు","सूची में डालें"),s.variant_id,s.quantity)}</div>`).join("")}`:""}</fieldset>`;
 defaults();
 if(location.hash==="#groceries")root.open=true;
 clearTimeout(clock);
 clock=setTimeout(()=>{if(uid&&!working)void reload().catch(()=>{});},Math.max(100,Date.parse(todayIndia()+"T00:00:00+05:30")+86400100-Date.now()));
}
function defaults(){
 const row=entry(get("groceryPack")?.value);
 if(get("groceryQty"))get("groceryQty").value=row?.quantity||1;
 if(get("groceryDays"))get("groceryDays").value=row?.interval_days||7;
}
async function reload(){
 const stamp=++serial;
 const [r,s]=await Promise.all([supabase.from("grocery_lines").select("variant_id,quantity,interval_days,due_on,revision").eq("user_id",uid),
   prefs.lists_enabled?supabase.rpc("grocery_suggestions"):{data:[]}]);
 if(stamp!==serial)return;
 if(r.error)throw Error();
 lines=r.data||[];suggestions=(s.data||[]).filter(x=>pack(x.variant_id).p);working=false;render();
}
function pick(id){
 root.open=true;
 if(get("groceryPack")){get("groceryPack").value=id;defaults();get("groceryPack").focus({preventScroll:true});}
 root.scrollIntoView({block:"center"});
}
root?.addEventListener("change",e=>{if(e.target.id==="groceryPack")defaults();});
root?.addEventListener("click",async e=>{
 const b=e.target.closest("[data-gl]");if(!b||working||!uid)return;
 const action=b.dataset.gl,id=b.dataset.pack||get("groceryPack")?.value;
 if(action==="edit")return pick(id);
 if(action==="basket"){
  try{
   addPacks(lines.filter(usable));
   showMessage(t("Saved. Check your selections below.","క్రింద మీ ఎంపికలు చూడండి.","नीचे देखें।"));
   document.getElementById("cart").scrollIntoView();
  }catch{showMessage(t("Check pack availability and the basket limit.","లభ్యత, బుట్ట పరిమితి చూడండి.","उपलब्धता जाँचें।"));}
  return;
 }
 const field=action==="save"?get("groceryQty"):action==="remind"?get("groceryDays"):null;
 if(field&&!field.reportValidity())return;
 const current=uid;working=true;root.querySelector("fieldset").disabled=true;
 try{
  const r=await supabase.rpc("grocery_update",{p_variant:id,p_revision:entry(id)?.revision||null,p_action:action==="suggest"?"save":action,p_value:Number(field?.value||b.dataset.value)||null});
  if(current!==uid)return;
  if(r.error||!r.data)throw Error();
  await reload();if(current===uid)showMessage(t("Saved","సేవ్ అయింది","सेव हुआ"));
 }catch{
  if(current!==uid)return;
  working=false;root.querySelector("fieldset").disabled=false;
  showMessage(t("Could not confirm. Refresh and check your list.","నిర్ధారణ కాలేదు. మళ్లీ లోడ్ చేయండి.","सूची फिर से खोलें।"));
 }
});
export function clearGroceries(){
 serial++;clearTimeout(clock);intended="";uid="";lines=[];suggestions=[];catalog=null;working=false;
 if(root){root.hidden=true;root.replaceChildren();}
}
export function refreshGroceryLanguage(){if(catalog&&!working)render();}
export async function startGroceries(c,settings,open,add){
 if(!settings.lists_enabled&&!settings.reminders_enabled)return;
 const stamp=++serial;
 try{
  const user=await session();if(serial!==stamp)return;
  prefs=settings;order=open;catalog=c;addPacks=add;uid=user?.id||"";
  if(uid)await reload();else render();
  if(intended){pick(intended);intended="";}
  else if(location.hash==="#groceries"){root.open=true;root.scrollIntoView();}
 }catch{
  clearGroceries();root.hidden=false;root.open=true;
  root.textContent=t("Grocery list unavailable. Refresh to try again.","జాబితా రాలేదు. మళ్లీ ప్రయత్నించండి.","सूची नहीं मिली। फिर कोशिश करें।");
 }
}
export async function accountGroceries(user){
 const stamp=++serial;
 try{
  const settings=await readLayout(supabase);if(stamp!==serial||!settings.revision)return;
  if(!settings.lists_enabled&&!settings.reminders_enabled){
   const existing=await supabase.from("grocery_lines").select("variant_id").eq("user_id",user).limit(1);
   if(stamp!==serial||!existing.data?.length)return;
  }
  const data=await fetchCatalog();if(stamp!==serial)return;
  prefs=settings;uid=user;catalog=visibleCatalog(data,prefs);
  await reload();
  if(location.hash==="#groceries"&&!root.hidden)root.scrollIntoView();
 }catch{if(uid===user)clearGroceries();}
}
export function bindGroceryCards(grid,c,settings){
 if(!settings.lists_enabled&&!settings.reminders_enabled)return;
 for(const card of grid.querySelectorAll("[data-recent-id]")){
  const options=c.variants.filter(v=>v.product_id===card.dataset.recentId);if(!options.length)continue;
  const b=document.createElement("button");b.className="gl-card";b.type="button";
  b.textContent=settings.lists_enabled?t("Save to list","జాబితాలో పెట్టు","सूची में रखें"):t("Refill reminder","రిమైండర్","रिमाइंडर");
  b.onclick=()=>{
   const id=card.querySelector("[data-size]")?.value||options[0].id;
   if(!root.hidden)pick(id);else intended=id;
  };
  card.querySelector(".body").append(b);
 }
}
supabase.auth.onAuthStateChange?.((event,value)=>{
 if(event==="SIGNED_OUT"||(uid&&value?.user&&uid!==value.user.id))clearGroceries();
});

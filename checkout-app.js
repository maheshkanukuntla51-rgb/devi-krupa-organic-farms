import {setPackaging} from "./village-photos.js?v=20261230d";
import {milkPicker,milkOpen,milkNote,milkTitle} from "./extra-milk.js?v=20261230d";
import {milkCount,explainDeposit} from "./bottles.js?v=20261229b";
import {terms,familyPath,familyName,getFamily,deliveryCalendar,text} from "./family.js?v=20261230d";
import {campaignCards,syncOfferSelection} from "./offer-display.js?v=20261228k";
import {checkLocation,rememberPoint,outsideDialog,pinText} from "./area-map.js?v=20261227g";
import {supabase,$,esc,session,readSettings,showMaintenanceNotice,fetchCatalog,message,err,registerLogout,setBusy,money,todayIndia,readableDate} from "./farm-core.js";
import {isStoreHost} from "./store-host.js";
import {plans,registrationPlan,quote,shiftDate,morningWindow,upcomingSlots,extraMilkSlots,planReward,couponSavings,couponLabel,orderExtras} from "./plan-billing.js?v=20261229e";
import {comboKey,readCombos,loadSaleData,checkCombo,checkStock} from "./combo-shop.js?v=20261230d";
let comboRaw=null,comboLines=[],comboItems=[],stockLines=[],checkoutCatalog;
const source=new URLSearchParams(location.search);
const extraMilk=source.has("milk"),availableSlots=(prefs,day)=>extraMilk?extraMilkSlots(prefs,day):upcomingSlots(prefs,day);
let milkChoice=null;
function milkReviewText(){
 $("#sourceNote").setAttribute("data-no-translate","");
 $("#sourceNote").textContent=milkNote();
 $("#editBasket").href="checkout.html?milk=1";
 $("#editBasket").textContent=text("Change milk request","పాల ఆర్డర్ మార్చండి","दूध का अनुरोध बदलें");
}
let creditPaise=0,applied=0,itemsPaise=0,feePaise=0,earliest="",selectedPlan="once",interval=1;
let extras={handling:0,surge:0,donation:0},deliveryPaise=0;
let rewardPaise=0,reward={used:0,earned:0},coupons=[],coupon=null,couponPaise=0,couponError=false;
function loadCoupons(result){
 couponError=!!result.error;
 coupons=couponError?[]:result.data||[];
 const select=$("#orderCoupon");
 select.disabled=couponError;
 const root=$("#specialOffers");
 window.addEventListener("farm:language",()=>{
  root.innerHTML=campaignCards(coupons,itemsPaise);syncOfferSelection(root,select.value);
 });
 root.innerHTML=campaignCards(coupons,itemsPaise);
 root.classList.toggle("hide",!root.firstElementChild);
 root.onclick=e=>{
  const b=e.target.closest("[data-offer-code]");
  if(!b||busy||!ready)return;
  select.value=select.value===b.dataset.offerCode?"":b.dataset.offerCode;
  showBill();
 };
 for(const c of coupons){
  const option=document.createElement("option");
  option.value=c.code;
  option.disabled=!couponSavings(c,itemsPaise);
  option.textContent=couponLabel(c,money)+" · through "+readableDate(c.ends_on);
  select.append(option);
 }
 $("#couponHint").textContent=couponError?"Coupons could not load. Refresh to try again or continue at full price.":
  "Coupons apply to products only. The product total after the discount must be above zero.";
}
let family=null,weeklyRenewal=false;
function familyDraft(){
 const box={id:source.get("family"),revision:source.get("rev")};
 return familyPath(box,source.get("term"));
}
async function weeklyLines(id,revision,term){
 if(!settings.family_essentials_enabled||!terms.includes(term))throw Error(text("Weekly family plans are paused.","వారపు కుటుంబ ప్లాన్‌లు నిలిపివేశారు."));
 family=await getFamily(id,revision);
 selectedPlan=term;interval=7;
 return family.packs.map(({variant_id,quantity})=>({variant_id,quantity}));
}
function refreshWeekly(){
 if(!family)return;
 const details=$("#familySchedule"),date=$("#orderDate").value,term=$("#orderPlan").value;
 const count=term==="monthly30"?5:13;
 $("#sourceNote").textContent=familyName(family)+" · "+text("Quantities are per weekly box. Review the current contents and prices.","వారానికి ఒక బుట్టలో వచ్చే పరిమాణాలు. ప్రస్తుత ధరలు, ఉత్పత్తులు సరిచూడండి.","हर साप्ताहिक बॉक्स की मात्रा। सामान और कीमतें जाँचें।");
 $("#planInterval").options[0].textContent=text("Every 7 days","ప్రతి 7 రోజులకు","हर 7 दिन");
 details.hidden=!date||!terms.includes(term)||date<$("#orderDate").min;
 if(details.hidden)return;
 details.querySelector("summary").textContent=text("Review "+count+" weekly delivery dates",count+" వారపు డెలివరీ తేదీలు చూడండి",count+" साप्ताहिक डिलीवरी की तारीखें देखें");
 details.querySelector("div").innerHTML=deliveryCalendar(date,count);
}
async function sourceLines(){
 if(source.has("family")){
  familyDraft();
  return weeklyLines(source.get("family"),source.get("rev"),source.get("term"));
 }
 if(source.has("renew")){
  const id=source.get("renew");
  if(!uuid.test(id))throw Error("Open the plan from My Account.");
  const {data:s,error}=await supabase.from("plan_progress").select("invoice_id,start_date,end_date,plan,interval_days,deliveries,family_id").eq("user_id",user.id).eq("id",id).eq("payment_status","verified").single();
  if(error||!s?.invoice_id)throw Error("Your previous plan was not found.");
  if(s.interval_days===7){
   weeklyRenewal=true;
   earliest=shiftDate(s.start_date,s.deliveries*7);
   return weeklyLines(s.family_id,null,s.plan);
  }
  const items=await supabase.from("order_items").select("variant_id,quantity").eq("order_id",s.invoice_id);
  if(items.error)throw items.error;
  selectedPlan=s.plan==="quarterly90"?"quarterly90":"monthly30";
  interval=s.interval_days;
  earliest=shiftDate(s.end_date,1);
  $("#sourceNote").textContent="Previous quantities per delivery, at current prices. Review a new term before requesting it.";
  return items.data;
 }
 if(source.has("registration")){
  const reg=await supabase.from("registrations").select("id,plan_preference").eq("user_id",user.id).single();
  if(reg.error)throw reg.error;
  const items=await supabase.from("interest_lines").select("variant_id,quantity,preferred_date").eq("registration_id",reg.data.id);
  if(items.error)throw items.error;
  selectedPlan=registrationPlan[reg.data.plan_preference]||"once";
  $("#sourceNote").textContent="Your saved registration, priced per delivery. Review quantities before you confirm.";
  return items.data;
 }
 return readBasket();
}
let cashOffered=false;
function renderCashOption(recurring){
 const method=$("#orderMethod"),cash=method.querySelector('option[value="cash"]');
 if(recurring||!cashOffered){
  if(method.value==="cash")method.value="";
  cash?.remove();
 }else if(!cash){
  const option=document.createElement("option");option.value="cash";option.textContent="Cash on delivery";method.append(option);
 }
}
function showBill(){
 const plan=$("#orderPlan").value,recurring=plan!=="once",date=$("#orderDate"),slot=$("#deliverySlot");
 if(!plan||(plan==="once"?settings.one_time_requests_enabled===false:settings.subscription_requests_enabled===false)){
  total=null;$("#submitOrder").disabled=true;$("#requestConfirm").checked=false;$("#checkoutTotal").replaceChildren();$("#finalBill").textContent="Choose an available order type.";return;}
 refreshWeekly();
 renderCashOption(recurring);
 const canDonate=!recurring&&settings.donation_enabled===true&&Number(settings.donation_amount)>0;
 $("#donationBlock").classList.toggle("hide",!canDonate);
 $("#donationOptIn").disabled=!canDonate;if(!canDonate)$("#donationOptIn").checked=false;
 $("#donationAmount").textContent=canDonate?money(settings.donation_amount):"";
 $("#planOptions").classList.toggle("hide",!recurring);
 $("#slotBlock").classList.toggle("hide",recurring);
 $("#couponBlock").classList.toggle("hide",recurring||(!coupons.length&&!couponError));
 if(recurring)$("#orderCoupon").value="";
 syncOfferSelection($("#specialOffers"),$("#orderCoupon").value);
 slot.disabled=recurring;slot.required=!recurring;
 const today=todayIndia(),tomorrow=shiftDate(today,1);
 date.min=recurring?(earliest>tomorrow?earliest:tomorrow):today;
 $("#requestConfirm").checked=false;
 total=null;applied=0;
 $("#checkoutTotal").replaceChildren();
 $("#slotNote").textContent="";
 try{
  if(!recurring&&!requiredDate&&!upcomingSlots(settings,today).length)date.min=tomorrow;
  if(!requiredDate&&(!date.value||date.value<date.min))date.value=date.min;
  if(recurring){
   slot.replaceChildren();
   $("#slotNote").textContent="Free morning delivery · "+morningWindow(settings)+" IST on every scheduled day.";
  }else{
   const prior=slot.value,choices=availableSlots(settings,date.value);
   slot.innerHTML='<option value="">Choose a delivery slot</option>'+choices.map(s=>'<option value="'+esc(s.label)+'">'+esc(s.label)+'</option>').join("");
   if(choices.some(s=>s.label===prior))slot.value=prior;
   if(!choices.length&&extraMilk)throw Error(text("No slots remain. Choose Change milk request to review other dates.","సమయాలు అందుబాటులో లేవు. మరో తేదీ ఎంచుకోండి.","कोई स्लॉट नहीं बचा। दूसरी तारीख चुनें।"));
   if(!choices.length)throw Error(requiredDate?"No upcoming slots remain on this date. Choose another published date in the catalogue.":"Choose another delivery date.");
  }
  const q=quote(plan,Number($("#planInterval").value),itemsPaise,feePaise,settings,date.value);
  checkStock(checkoutCatalog,stockLines,q.count);
  extras=orderExtras(plan,settings,date.value,$("#donationOptIn").checked);deliveryPaise=q.fee;
  const term=recurring?" · through "+readableDate(shiftDate(date.value,q.days-1)):"";
  const delivery=q.fee?money(q.fee/100):"Free";
  $("#checkoutTotal").innerHTML='<div class="item"><span>Products per delivery</span><strong>'+esc(money(itemsPaise/100))+'</strong></div>'+
   '<div class="item"><span>Delivery charge</span><strong>'+esc(delivery)+'</strong></div>'+
   (extras.handling?'<div class="item"><span>Handling charge</span><strong>'+esc(money(extras.handling/100))+'</strong></div>':"")+
   (extras.surge?'<div class="item"><span>High-demand surcharge</span><strong>'+esc(money(extras.surge/100))+'</strong></div>':"")+
   (extras.donation?'<div class="item"><span>Voluntary contribution</span><strong>'+esc(money(extras.donation/100))+'</strong></div>':"")+
   (q.remaining?'<p class="notice">Add '+esc(money(q.remaining/100))+' more in products for free delivery. <a href="./#products">Browse products</a></p>':"")+
   '<div class="payment-total"><strong>Per delivery before offers</strong><b>'+esc(money((itemsPaise+q.fee+extras.handling+extras.surge+extras.donation)/100))+'</b></div>';
  applied=recurring?Math.min(q.total,creditPaise):0;
  reward=planReward(plan,q.total-applied,rewardPaise,settings);
  coupon=recurring?null:coupons.find(c=>c.code===$("#orderCoupon").value);
  couponPaise=couponSavings(coupon,itemsPaise);
  if(coupon&&!couponPaise)throw Error("Choose an eligible coupon or remove it.");
  const finalPaise=q.total-applied-reward.used-couponPaise+extras.handling+extras.surge+extras.donation;
  if(!Number.isSafeInteger(finalPaise)||finalPaise<0||finalPaise>999999999999)throw Error("Check the bill total.");
  total=finalPaise/100;
  $("#orderMethod").disabled=total===0;
  $("#orderMethod").required=total>0;
  $("#methodBlock").classList.toggle("hide",total===0);
  $("#finalBill").innerHTML="<strong>"+esc(plans[plan]+term)+"</strong><p>"+q.count+" × "+esc(money(itemsPaise/100))+" of products"+
   (q.fee?" + "+esc(delivery)+" delivery":" · Free delivery")+
   (extras.handling?" + "+esc(money(extras.handling/100))+" handling":"")+
   (extras.surge?" + "+esc(money(extras.surge/100))+" surge":"")+
   (extras.donation?" + "+esc(money(extras.donation/100))+" voluntary contribution":"")+
   (q.discount?" − "+esc(money(q.discount/100))+" offer ("+q.pct+"%)":"")+
   (applied?" − "+esc(money(applied/100))+" plan credit":"")+
   (reward.used?" − "+esc(money(reward.used/100))+" loyalty reward":"")+
   (coupon?" − "+esc(money(couponPaise/100))+" coupon "+esc(coupon.code):"")+"</p><strong>"+
   (total===0?(reward.used?"Fully covered · owner approval required":"Covered by credit · owner approval required"):($("#orderMethod").value==="cash"?"Cash due at delivery · ":"Due after approval · ")+esc(money(total)))+"</strong>"+
   (reward.earned?"<p>After payment verification, earn "+esc(money(reward.earned/100))+" toward your next 30- or 90-day plan.</p>":"");
 }catch(e){total=null;$("#finalBill").textContent=err(e);}
 $("#submitOrder").disabled=total===null;
}
const KEY="dko_order_basket_v1",REQUEST_KEY="dko_direct_request_v1";
let user=null,settings=null,lines=[],basketRaw="",total=null,busy=false,ready=false,requiredDate=null;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function block(text,link,label){const el=$("#checkoutLoading");el.textContent=text;el.classList.remove("hide");$("#checkoutContent").classList.add("hide");if(link){const a=document.createElement("a");a.href=link;a.className="button";a.textContent=label;el.append(document.createElement("p"),a);}}
function readBasket(){
 try{basketRaw=localStorage.getItem(KEY)||"[]";const rows=JSON.parse(basketRaw);if(!Array.isArray(rows)||rows.length>100)return[];const seen=new Set();
 return rows.map(row=>{const quantity=Number(row?.quantity),variant_id=String(row?.variant_id||""),preferred_date=row?.preferred_date||null;
 if(!uuid.test(variant_id)||!Number.isInteger(quantity)||quantity<1||quantity>1000||seen.has(variant_id)||(preferred_date&&!/^\d{4}-\d{2}-\d{2}$/.test(preferred_date)))throw Error("Invalid basket");seen.add(variant_id);return{variant_id,quantity,preferred_date};});
 }catch{return[];}
}
function requestId(args){
 const fingerprint=JSON.stringify([user.id,args]);try{const record=JSON.parse(sessionStorage.getItem(REQUEST_KEY)||"null");if(record&&record.fingerprint===fingerprint&&uuid.test(record.key))return record.key;const key=crypto.randomUUID();sessionStorage.setItem(REQUEST_KEY,JSON.stringify({fingerprint,key}));return key;}catch{return crypto.randomUUID();}
}
async function load(){
 settings=await readSettings();setPackaging(settings);showMaintenanceNotice(settings);
 if(!isStoreHost()||!settings.ordering_open){block("Ordering is closed here. You can still browse the catalogue. No order or payment has been created.","./#products","Browse farm products");
 const a=document.createElement("a");a.href="area.html";a.className="button secondary";a.textContent="Check delivery or join the waiting list";$("#checkoutLoading").append(" ",a);return;}
 if(extraMilk&&(source.get("milk")!=="1"||["renew","registration","family"].some(key=>source.has(key))||!milkOpen(settings))){
  block(text("Extra milk requests are paused or this link is invalid.","అదనపు పాల ఆర్డర్లు ప్రస్తుతం అందుబాటులో లేవు.","अतिरिक्त दूध के अनुरोध अभी बंद हैं।"),"./#products","Browse farm products");return;
 }
 if((settings.one_time_requests_enabled===false&&settings.subscription_requests_enabled===false)||((source.has("renew")||source.has("family"))&&settings.subscription_requests_enabled===false)){
  block("New requests of this type are temporarily paused. Your existing orders, plans and payment records are unchanged.","account.html","My Account");return;
 }
 user=await session();if(!user){const back=extraMilk?"checkout.html?milk=1":source.has("family")?familyDraft():source.has("registration")?"checkout.html?registration=1":uuid.test(source.get("renew")||"")?"checkout.html?renew="+source.get("renew"):"checkout.html";
 block("Sign in to request an order. No payment will be requested until approval.","account.html?next="+encodeURIComponent(back),"Sign in / create account");return;}
 const profile=await supabase.from("profiles").select("first_name,last_name,phone,address,area,pin_code,maps_url").eq("id",user.id).maybeSingle();
 if(profile.error)throw profile.error;
 const address=profile.data||{};
 const service=await checkLocation(address.pin_code||"",address.maps_url);
 if(service!=="covered"){
  block(pinText[service]+" No order or payment has been created.","account.html#address","Edit delivery location");
  const wait=()=>rememberPoint(address.pin_code,address.maps_url,address.area);
  const a=document.createElement("a");a.href="area.html";a.className="button secondary";a.textContent="Check delivery or join the waiting list";a.onclick=wait;
  $("#checkoutLoading").append(" ",a);
  if(service!=="missing")outsideDialog(service,()=>{wait();location.href="area.html";});
  return;
 }
 const balance=await supabase.from("plan_balances").select("available_credit,available_reward").eq("user_id",user.id).maybeSingle();
 if(balance.error)throw balance.error;
 creditPaise=Math.max(0,Math.round(Number(balance.data?.available_credit||0)*100));
 rewardPaise=Math.max(0,Math.round(Number(balance.data?.available_reward||0)*100));
 try{lines=extraMilk?[]:await sourceLines();}
 catch(error){
  if(source.has("family")||weeklyRenewal){block(err(error),"./#family",text("Review family boxes","కుటుంబ బుట్టలు చూడండి"));return;}
  throw error;
 }
 if(!family&&!extraMilk&&!source.has("renew")&&!source.has("registration")){
  comboRaw=localStorage.getItem(comboKey);comboLines=readCombos();
  if(comboLines.length&&settings.one_time_requests_enabled===false){block("Combos require one-time ordering, which is paused.","./#cart","Edit basket");return;}
  if(comboLines.length+lines.length>100)throw Error("Choose up to 100 packs and combos.");
 }
 if(source.has("renew")||source.has("registration")){
  $("#editBasket").href="./#products";$("#editBasket").textContent="Choose different products";
 }
 if(family){
  $("#editBasket").href="./#family";$("#editBasket").textContent=text("Review family boxes","కుటుంబ బుట్టలు చూడండి");
  $("#orderPlan").querySelectorAll("option").forEach(option=>{if(!terms.includes(option.value))option.remove();});
  $("#planInterval").replaceChildren(new Option("Every 7 days","7"));$("#planInterval").disabled=true;
  $("#specialOffers").classList.add("hide");
  window.addEventListener("farm:language",refreshWeekly);
 }
 if(!extraMilk&&!lines.length&&!comboLines.length){block("Choose products and quantities from the farm catalogue first.","./#products","Browse products");return;}
 const [catalog,methods,offers]=await Promise.all([fetchCatalog(),supabase.rpc("direct_payment_methods"),supabase.rpc("available_order_coupons")]);
 if(methods.error)throw methods.error;
 checkoutCatalog=catalog;
 const bundles=await loadSaleData(catalog,settings);
 if(extraMilk){
  if(!methods.data?.upi&&!methods.data?.bank&&!methods.data?.cash){block("Payment methods are currently unavailable.","account.html","My Account");return;}
  try{milkChoice=await milkPicker(settings,catalog,user.id);}
  catch(ex){block(err(ex),"account.html","My Account");return;}
  lines=[milkChoice.line];selectedPlan="once";
  $("#orderPlan").disabled=true;
  $("#orderPlan").querySelectorAll("option").forEach(o=>{if(o.value!=="once")o.remove();});
  milkReviewText();window.addEventListener("farm:language",milkReviewText);
 }
 comboItems=comboLines.map(row=>checkCombo(catalog,bundles,row));
 stockLines=[...lines,...comboItems.flatMap(row=>row.packs)];
 checkStock(catalog,stockLines);
 const milkUnits=milkCount(catalog,stockLines);
 const showDeposit=()=>explainDeposit($("#bottleTerms"),settings,milkUnits);
 showDeposit();window.addEventListener("farm:language",showDeposit);
 const p=profile.data||{};const errors=[];let subtotalPaise=0;const dates=new Set();
 $("#checkoutItems").innerHTML=lines.map(l=>{
  const v=catalog.variants.find(x=>x.id===l.variant_id),prod=catalog.products.find(x=>x.id===v?.product_id);
  const amount=v?.price==null?null:Number(v.price),valid=!!(v&&prod&&prod.active&&prod.availability&&v.available&&amount!==null&&Number.isFinite(amount)&&amount>0&&Math.abs(amount*100-Math.round(amount*100))<0.00001);
  if(family&&valid)l.expected_unit_price=amount;
  if(!valid)errors.push((prod?.name_en||"A selected product")+" is unavailable or unpriced.");else subtotalPaise+=Math.round(amount*100)*l.quantity;
  if(prod?.requires_preferred_date){if(!l.preferred_date||!catalog.dates.some(d=>d.product_id===prod.id&&d.available_on===l.preferred_date&&d.available_on>=todayIndia()))errors.push("Choose a current published date for "+prod.name_en+".");else dates.add(l.preferred_date);}
  return '<div class="item"><span><b data-en-label="'+esc(prod?.name_en||"Unavailable product")+'" data-te-label="'+esc(prod?.name_te||prod?.name_en||"ఉత్పత్తి అందుబాటులో లేదు")+'">'+esc(prod?.name_en||"Unavailable product")+'</b><br>'+esc(v?.size||"")+' × '+esc(l.quantity)+(l.preferred_date?' · '+esc(readableDate(l.preferred_date)):'')+'</span><strong>'+esc(valid?money(amount*l.quantity):"Unavailable")+'</strong></div>';
 }).join("");
 for(const item of comboItems){
  subtotalPaise+=item.total;
  $("#checkoutItems").insertAdjacentHTML("beforeend",'<div class="item"><span><b data-en-label="'+esc(item.label)+'" data-te-label="'+esc(item.labelTe)+'">'+esc(item.label)+'</b> × '+item.line.quantity+'<br><span data-en-label="'+esc(item.detail)+'" data-te-label="'+esc(item.detailTe)+'">'+esc(item.detail)+'</span>'+(item.saving?'<br><span data-ui>Combo savings</span> '+esc(money(item.saving/100)):'')+'</span><strong>'+esc(money(item.total/100))+'</strong></div>');
  lines.push(item.line);
 }
 if(dates.size>1)errors.push("Date-specific products must have the same delivery date. Separate your orders if needed.");requiredDate=milkChoice?.date||(dates.size===1?[...dates][0]:null);
 const fee=settings.delivery_fee==null?null:Number(settings.delivery_fee);if(fee===null||!Number.isFinite(fee)||fee<0||Math.abs(fee*100-Math.round(fee*100))>0.00001)errors.push("Delivery charge is not yet configured.");
 else total=(subtotalPaise+Math.round(fee*100))/100;
 if(total===null||total<=0)errors.push("A payable order total is required.");
 $("#checkoutProfile").innerHTML='<p><b>'+esc([p.first_name,p.last_name].filter(Boolean).join(" ")||"Name not saved")+'</b></p><p>'+esc(p.phone||"Mobile number not saved")+'</p><p>'+esc([p.address,p.area,p.pin_code].filter(Boolean).join(", ")||"Address not saved")+'</p>';
 if(!p.first_name?.trim()||!p.phone?.trim()||p.phone.length<7||!p.address?.trim()||!p.area?.trim()||!/^[0-9]{6}$/.test(p.pin_code||""))errors.push("Complete your delivery profile with name, phone, address, area and PIN code.");
 const d=$("#orderDate");d.min=todayIndia();d.value=requiredDate||todayIndia();if(requiredDate)d.readOnly=true;
 $("#orderMethod").innerHTML='<option value="">Choose a payment method</option>'+(methods.data?.upi?'<option value="manual_upi">UPI transfer (manual verification)</option>':"")+(methods.data?.bank?'<option value="bank_transfer">Direct bank transfer (manual verification)</option>':"");
 cashOffered=methods.data?.cash===true;
 if(!methods.data?.upi&&!methods.data?.bank&&!cashOffered)errors.push("The owner has not enabled a payment method.");
 ready=errors.length===0;$("#orderFields").disabled=!ready;
 if(!ready)message(errors.join(" "),"error");
 else {
  itemsPaise=subtotalPaise;feePaise=Math.round(fee*100);
  loadCoupons(family||settings.coupons_enabled===false||comboItems.some(x=>!x.coupon)?{data:[]}:offers);
  if(!extraMilk&&(requiredDate||comboItems.length)){
   selectedPlan="once";$("#orderPlan").disabled=true;
   $("#sourceNote").textContent=comboItems.length?"Combos are for a single delivery."+(comboItems.some(x=>!x.coupon)?" An extra coupon cannot be used with this combo.":""):"Date-specific items need a one-time order. Choose other products separately for a plan.";
  }
  const planSelect=$("#orderPlan");
  for(const op of planSelect.options)op.disabled=op.value==="once"?settings.one_time_requests_enabled===false:settings.subscription_requests_enabled===false;
  if(requiredDate&&settings.one_time_requests_enabled===false){block("New one-time orders are paused. Date-specific products cannot be requested as a prepaid plan.","./#products","Browse products");return;}
  if([...planSelect.options].find(op=>op.value===selectedPlan)?.disabled){
   const choose=new Option("Choose an available order type","",true,true);choose.disabled=true;planSelect.prepend(choose);selectedPlan="";
   message("Your selected order type is temporarily paused. Choose an available type only if you wish to continue.","error");
  }
  planSelect.required=true;planSelect.value=selectedPlan;$("#planInterval").value=String(interval);showBill();
  $("#deliverySlot").addEventListener("change",()=>{$("#requestConfirm").checked=false;});
  for(const id of ["orderPlan","planInterval","orderDate","orderCoupon","orderMethod","donationOptIn"])$("#"+id).addEventListener("change",showBill);
 }
 $("#checkoutLoading").classList.add("hide");$("#checkoutContent").classList.remove("hide");
}
async function submit(e){
 e.preventDefault();if(busy||!ready||!user)return;
 const plan=$("#orderPlan").value,date=$("#orderDate").value;
 if(!plan||(plan==="once"?settings.one_time_requests_enabled===false:settings.subscription_requests_enabled===false)){
  message("Choose an available order type. New requests of the selected type are paused.","error");return;}
 if(extraMilk&&(plan!=="once"||date!==milkChoice?.date)){message("Review your extra milk delivery again.","error");return;}
 if(comboItems.length&&plan!=="once"){message("Combos require one-time delivery.","error");return;}
 if(family&&(!terms.includes(plan)||$("#planInterval").value!=="7")){message("Review your weekly plan.","error");return;}
 const slot=plan==="once"?$("#deliverySlot").value:morningWindow(settings);
 if(plan==="once"&&!availableSlots(settings,date).some(s=>s.label===slot)){
  showBill();message("Choose an upcoming time slot and review your delivery date.","error");return;
 }
 const method=total===0?"plan_credit":$("#orderMethod").value,notes=$("#orderNotes").value.trim();
 if(method==="cash"&&(plan!=="once"||!cashOffered)){message("Choose a prepaid method for this plan.","error");return;}
 if(total===null||!date||date<$("#orderDate").min||date<todayIndia()||(requiredDate&&date!==requiredDate)||!slot||!method||!$("#requestConfirm").checked){message("Review the delivery date, slot, payment method and confirmation.","error");return;}
 const telugu=document.documentElement.lang==="te";
 const question=telugu?window.farmLanguage.translate(plans[plan])+" · "+money(total)+
  (applied?" · వాడిన క్రెడిట్ "+money(applied/100):"")+(reward.used?" · బహుమతి "+money(reward.used/100):"")+
  (coupon?" · కూపన్ "+coupon.code:"")+(extras.donation?" · విరాళం "+money(extras.donation/100):"")+
  " · డెలివరీ "+date+" · "+slot+" IST. ఆర్డర్ పంపాలా? "+(method==="cash"?"డెలివరీ సమయంలో డ్రైవర్‌కు నగదు చెల్లించండి.":"ఇప్పుడు చెల్లింపు జరగదు."):
  "Request "+plans[plan]+" for "+money(total)+(applied?" using "+money(applied/100)+" of your credit":"")+(reward.used?" with "+money(reward.used/100)+" loyalty reward":"")+(coupon?" with coupon "+coupon.code:"")+(extras.donation?" including voluntary contribution "+money(extras.donation/100):"")+" for delivery "+date+" · "+slot+" IST? "+(method==="cash"?"Pay the driver in cash at delivery.":"No payment is made now.");
 const cadence=family?familyName(family)+" · "+(plan==="monthly30"?5:13)+" "+text("weekly deliveries","వారపు డెలివరీలు","साप्ताहिक डिलीवरी")+"\n":"";
 if(!confirm((extraMilk?milkTitle()+" · ":"")+cadence+question))return;
 const args={p_lines:lines,p_delivery_date:date,p_delivery_slot:slot,p_method:method,p_notes:notes||null,p_expected_total:total};
 if(plan!=="once"){
  args.p_lines=lines.map((l,i)=>i?l:{...l,expected_credit:applied/100,expected_reward_used:reward.used/100,expected_reward_earned:reward.earned/100});
  if(family)Object.assign(args.p_lines[0],{family_id:family.id,family_revision:family.revision});
  Object.assign(args,{p_plan:plan,p_interval:Number($("#planInterval").value)});
 }else args.p_lines=lines.map((l,i)=>i?l:{...l,
  ...(coupon?{coupon_code:coupon.code,expected_coupon_discount:couponPaise/100}:{}),
  expected_delivery_fee:deliveryPaise/100,expected_handling_fee:extras.handling/100,expected_surge_fee:extras.surge/100,
  donation_opt_in:$("#donationOptIn").checked,expected_donation_amount:extras.donation/100});
 const b=$("#submitOrder"),key=requestId(args);busy=true;setBusy(b,true);$("#orderFields").disabled=true;
 try{
  if(milkCount(checkoutCatalog,stockLines)){
   const fresh=await readSettings();
   if(extraMilk&&(!milkOpen(fresh)||fresh.extra_milk_limit!==settings.extra_milk_limit||fresh.extra_milk_notice_minutes!==settings.extra_milk_notice_minutes||!extraMilkSlots(fresh,date).some(s=>s.label===slot))){
    $("#requestConfirm").checked=false;
    throw Error(text("Extra milk availability changed. Review your request again.","అదనపు పాల లభ్యత మారింది. మీ ఆర్డర్‌ను మళ్లీ పరిశీలించండి.","अतिरिक्त दूध की उपलब्धता बदल गई है। फिर जाँचें।"));
   }
   if(fresh.bottles_enabled!==settings.bottles_enabled||fresh.bottles_enabled&&fresh.bottle_rate_paise!==settings.bottle_rate_paise){
    $("#requestConfirm").checked=false;
    throw Error("Milk bottle terms changed. Refresh checkout and review them before submitting.");
   }
  }
  const r=plan==="once"?await supabase.rpc("create_direct_order",{p_key:key,...args}):await supabase.rpc("request_prepaid_plan",{p_key:key,...args});if(r.error)throw r.error;if(!uuid.test(String(r.data)))throw Error("Order result could not be confirmed. Check My Account before retrying.");
 try{if(comboRaw!==null&&localStorage.getItem(comboKey)===comboRaw)localStorage.removeItem(comboKey);if(!extraMilk&&!family&&localStorage.getItem(KEY)===basketRaw)localStorage.removeItem(KEY);sessionStorage.removeItem(REQUEST_KEY);}catch{}
 location.href="payment.html?order="+encodeURIComponent(r.data);
 }catch(e){message(err(e)+" Review My Account before resubmitting if unsure.","error");}finally{busy=false;setBusy(b,false);$("#orderFields").disabled=false;}
}
$("#checkoutForm").addEventListener("submit",submit);
registerLogout();load().catch(e=>{block("Checkout could not load. No order has been created.","./#cart","Return to selections");message(err(e),"error");});

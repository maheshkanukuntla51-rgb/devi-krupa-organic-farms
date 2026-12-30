import {villagePhoto} from "./village-photos.js?v=20261230d";
import {supabase,money,todayIndia} from "./farm-core.js";
import {extraMilkSlots,shiftDate} from "./plan-billing.js?v=20261229e";
import {storeIsOpen} from "./store-host.js";

const t=(en,te,hi)=>document.documentElement.lang==="te"?te:document.documentElement.lang==="hi"?hi:en;
export function milkOpen(settings){
 return storeIsOpen(settings)&&settings.one_time_requests_enabled===true&&settings.extra_milk_enabled===true;
}
export function milkLink(el,settings){
 el.hidden=!milkOpen(settings);el.classList.toggle("hide",el.hidden);el.style.display=el.hidden?"none":"";
 el.textContent=t("Need extra milk?","అదనంగా పాలు కావాలా?","अतिरिक्त दूध चाहिए?");
}
export const milkTitle=()=>t("Extra milk","అదనపు పాలు","अतिरिक्त दूध");
export const milkNote=()=>t("Extra milk · One delivery, subject to farm approval. Your existing basket and subscription stay unchanged.",
 "అదనపు పాలు · ఫారం ఆమోదంతో ఒక్కసారి డెలివరీ. మీ బుట్ట, చందా మారవు.",
 "अतिरिक्त दूध · फ़ार्म की मंज़ूरी पर एक डिलीवरी। आपकी टोकरी और सदस्यता नहीं बदलेंगी।");
export function milkPacks(catalog){
 return catalog.variants.flatMap(v=>{
  const p=catalog.products.find(x=>x.id===v.product_id);
  if(!p?.active||!p.availability||p.requires_preferred_date||!v.available||!(v.price>0)||(v.left??1)<1||
     !/^(cow|buffalo) milk$/i.test(p.name_en.trim()))return [];
  return [{v,p}];
 });
}
export async function milkPicker(settings,catalog,uid){
 const root=document.getElementById("milkPicker"),packs=milkPacks(catalog);
 const today=todayIndia(),dates=[today,shiftDate(today,1)];
 if(!packs.length)throw Error(t("No extra milk is in stock right now.","ప్రస్తుతం అదనపు పాలు అందుబాటులో లేవు.","अभी अतिरिक्त दूध उपलब्ध नहीं है।"));
 const r=await supabase.from("orders").select("delivery_date,extra_milk_units").eq("user_id",uid).gt("extra_milk_units",0).neq("status","rejected").in("delivery_date",dates);
 if(r.error)throw Error(t("Could not check your daily allowance. Refresh to retry.","రోజువారీ పరిమితి చూడలేకపోయాం. మళ్లీ ప్రయత్నించండి.","दैनिक सीमा की जाँच नहीं हुई। फिर कोशिश करें।"));
 const remaining=day=>settings.extra_milk_limit-(r.data||[]).reduce((n,o)=>n+(o.delivery_date===day?o.extra_milk_units:0),0);
 const available=dates.filter(day=>remaining(day)>0&&extraMilkSlots(settings,day).length);
 if(!available.length)throw Error(t("No eligible slots remain today or tomorrow. Check your daily limit and pending orders.","ఈ రోజు, రేపు అందుబాటులో సమయాలు లేవు. మీ పరిమితి, ఆర్డర్లు చూడండి.","आज या कल का स्लॉट उपलब्ध नहीं है। अपनी सीमा और ऑर्डर देखें।"));
 const intro=document.querySelector(".payment-shell .intro");
 const loading=document.getElementById("checkoutLoading");
 if(intro)intro.classList.add("hide");
 loading.classList.add("hide");root.hidden=false;
 const get=id=>root.querySelector("#"+id),pack=get("milkPack"),date=get("milkDay"),units=get("milkUnits");
 const update=()=>{
  const chosen=packs.find(x=>x.v.id===pack.value),variant=chosen?.v;
  const image=get("milkPhoto"),photo=/^https:\/\//i.test(chosen?.p.image_url||"")?chosen.p.image_url:villagePhoto(chosen?.p.name_en);
  if(photo&&image.getAttribute("src")!==photo){image.hidden=false;image.onerror=()=>{image.hidden=true;};image.src=photo;}
  const max=Math.min(remaining(date.value),variant?.left??Infinity);
  units.max=String(max);
  const valid=variant&&units.validity.valid&&extraMilkSlots(settings,date.value).length>0;
  const upcoming=extraMilkSlots(settings,date.value);
  get("milkWhen").textContent=upcoming[0]?upcoming[0].label+" IST":t("Refresh for new slots","సమయాలను మళ్లీ చూడండి","फिर कोशिश करें");
  get("milkReview").disabled=!valid;
  get("milkBounds").textContent=t("Available for this request","ఈ ఆర్డర్‌కు అందుబాటులో","इस अनुरोध के लिए उपलब्ध")+" · "+max+" "+t(max===1?"pack":"packs",max===1?"ప్యాకెట్":"ప్యాకెట్లు","पैक");
  get("milkSubtotal").textContent=valid?t("Milk subtotal","పాల మొత్తం","दूध का मूल्य")+" · "+money(Math.round(variant.price*100)*units.valueAsNumber/100):
    t("Check quantity and delivery time.","పరిమాణం, సమయం తనిఖీ చేయండి.","मात्रा और समय जाँचें।");
 };
 const draw=()=>{
  get("milkHeading").textContent=milkTitle();
  get("milkWindow").textContent=t("Next available slot","తదుపరి అందుబాటు సమయం","अगला उपलब्ध समय");
  get("milkIntro").textContent=milkNote();
  get("milkPackLabel").textContent=t("Milk and pack size","పాల రకం, ప్యాక్ పరిమాణం","दूध और पैक का आकार");
  get("milkDayLabel").textContent=t("Delivery day · India","డెలివరీ రోజు · భారత కాలమానం","डिलीवरी का दिन · भारत");
  get("milkUnitLabel").textContent=t("Number of packs","ప్యాకెట్ల సంఖ్య","पैक की संख्या");
  get("milkReview").textContent=t("Review delivery and total","డెలివరీ, మొత్తం చూడండి","डिलीवरी और कुल राशि देखें");
  get("milkPolicy").textContent=t("Daily limit per customer","ఒక్కో కస్టమర్‌కు రోజువారీ పరిమితి","प्रति ग्राहक दैनिक सीमा")+" · "+settings.extra_milk_limit+" "+t(settings.extra_milk_limit===1?"pack":"packs",settings.extra_milk_limit===1?"ప్యాకెట్":"ప్యాకెట్లు","पैक")+" · "+
   settings.extra_milk_notice_minutes+" "+t("minutes’ notice. Usual charges apply.","నిమిషాల ముందు ఆర్డర్ చేయాలి. సాధారణ ఛార్జీలు వర్తిస్తాయి.","मिनट पहले अनुरोध करें। सामान्य शुल्क लागू हैं।");
  const id=pack.value,day=date.value;
  pack.replaceChildren(...packs.map(({v,p})=>new Option(t(p.name_en,p.name_te||p.name_en,p.name_en)+" · "+v.size+" · "+money(v.price),v.id)));
  date.replaceChildren(...available.map(d=>new Option((d===today?t("Today","ఈ రోజు","आज"):t("Tomorrow","రేపు","कल"))+" · "+d,d)));
  if(id)pack.value=id;if(day)date.value=day;
  update();
 };
 units.oninput=pack.onchange=date.onchange=update;
 draw();window.addEventListener("farm:language",draw);
 return new Promise(resolve=>{
  root.onsubmit=e=>{
   e.preventDefault();update();if(get("milkReview").disabled)return;
   const variant=packs.find(x=>x.v.id===pack.value).v;
   root.hidden=true;if(intro)intro.classList.remove("hide");loading.classList.remove("hide");window.removeEventListener("farm:language",draw);
   resolve({date:date.value,line:{variant_id:variant.id,quantity:units.valueAsNumber,extra_milk:true,expected_unit_price:Number(variant.price)}});
  };
 });
}

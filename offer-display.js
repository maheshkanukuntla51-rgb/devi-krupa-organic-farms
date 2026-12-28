import {esc,money} from "./farm-core.js";
import {couponSavings} from "./plan-billing.js?v=20261228c";

const messages={
 en:{welcome:"First-order welcome",festival:"Festival special",minimum:"Minimum product total",until:"Through",apply:"Apply",remove:"Remove",chosen:"Applied",unavailable:"Unavailable for this basket",add:"Add products worth",one:"Choose one offer for a single delivery. Dates use India time.",off:"off",save:"Save",shop:"Browse products"},
 te:{welcome:"మొదటి ఆర్డర్ ఆఫర్",festival:"పండుగ ప్రత్యేక ఆఫర్",minimum:"కనీస ఉత్పత్తుల మొత్తం",until:"చివరి తేదీ",apply:"వర్తింపజేయండి",remove:"తొలగించండి",chosen:"వర్తించింది",unavailable:"ఈ ఆర్డర్‌కు అందుబాటులో లేదు",add:"ఇంకా ఈ విలువైన ఉత్పత్తులు జోడించండి",one:"ఒక డెలివరీకి ఒక ఆఫర్ ఎంచుకోండి. తేదీలు భారత కాలమానం ప్రకారం.",off:"తగ్గింపు",save:"ఆదా",shop:"ఉత్పత్తులు చూడండి"},
 hi:{welcome:"पहले ऑर्डर का स्वागत ऑफ़र",festival:"त्योहार का विशेष ऑफ़र",minimum:"उत्पादों की न्यूनतम राशि",until:"अंतिम तारीख",apply:"लगाएँ",remove:"हटाएँ",chosen:"लागू है",unavailable:"इस ऑर्डर के लिए उपलब्ध नहीं",add:"इतने के और उत्पाद जोड़ें",one:"एक डिलीवरी के लिए एक ऑफ़र चुनें। तारीखें भारतीय समय के अनुसार हैं।",off:"छूट",save:"बचत",shop:"उत्पाद देखें"}
};
function language(){
 try{const l=localStorage.getItem("dko_language");if(l==="te"||l==="hi")return l;}catch{}
 return "en";
}
export const special=c=>c.offer_type==="welcome"||c.offer_type==="festival";
export function campaignCards(rows,subtotal=null){
 const lang=language(),t=messages[lang],checkout=subtotal!==null;
 const offers=rows.filter(special);
 if(!offers.length)return "";
 const formatter=new Intl.DateTimeFormat(lang+"-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric"});
 const cards=offers.map(c=>{
  const amount=c.kind==="percent"?Number(c.value)+"%":money(c.value);
  const remaining=Math.round(Number(c.minimum)*100)-subtotal;
  const savings=checkout?couponSavings(c,subtotal):0;
  const end=formatter.format(new Date(c.ends_on+"T12:00:00+05:30"));
  const action=!checkout?"":savings?
   `<div class="offer-action"><strong>${t.save} ${esc(money(savings/100))}</strong>
    <button type="button" class="button secondary" data-offer-code="${esc(c.code)}" aria-pressed="false">${t.apply}</button></div>`:
   `<p class="sm">${remaining>0?t.add+" "+esc(money(remaining/100)):t.unavailable}</p>`;
  return `<article class="offer-card ${c.offer_type}"><div>
   <span class="offer-caption">${t[c.offer_type]}</span>
   ${c.offer_title?'<h4>'+esc(c.offer_title)+'</h4>':""}
   <p><b>${esc(amount)} ${t.off}</b> · <span class="offer-code">${esc(c.code)}</span></p>
   <p class="muted sm">${Number(c.minimum)>0?t.minimum+" "+esc(money(c.minimum))+" · ":""}${t.until} ${esc(end)}</p>
   </div>${action}</article>`;
 }).join("");
 return `<div lang="${lang}"><p class="sm">${t.one}</p>${cards}${checkout?"":'<a href="./#products">'+t.shop+'</a>'}</div>`;
}
export function syncOfferSelection(root,code){
 const t=messages[language()];
 for(const button of root.querySelectorAll("[data-offer-code]")){
  const chosen=code===button.dataset.offerCode;
  button.setAttribute("aria-pressed",String(chosen));
  button.textContent=chosen?t.chosen+" · "+t.remove:t.apply;
  button.setAttribute("aria-label",button.textContent+" "+button.dataset.offerCode);
  button.closest(".offer-card").classList.toggle("selected",chosen);
 }
}

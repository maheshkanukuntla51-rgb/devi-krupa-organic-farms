import {supabase,esc,session} from "./farm-core.js";

const copy={
 en:{
  title:"Birthday & anniversary gifts",birthday:"Birthday",anniversary:"Anniversary",
  intro:"Save just the month and day for each gift you want. We use these dates for gifts only. Remove a date at any time to stop future gifts. Already reserved gifts stay yours.",
  rule:"One free gift per occasion each year, while stock lasts. We reserve it when a qualifying delivery is assigned. In non-leap years we use 28 February for 29 February.",
  gift:"Free gift",days:"Delivery window",empty:"Currently out of stock. You can still save your date.",
  day:"Day",month:"Month",save:"Save date",remove:"Remove date",saved:"Date saved",removed:"Date removed",paused:"This offer is paused.",
  confirm:"Remove this date and stop future gifts for this occasion?",consent:"I agree to save this date and receive this gift with my delivery.",
  changed:"The gift has changed. Review it and save again to receive it.",wait:"Saving…",again:"Refresh",fail:"Unable to confirm your saved dates. Refresh and check before trying again."
 },
 te:{
  title:"పుట్టినరోజు, వివాహ వార్షికోత్సవ కానుకలు",birthday:"పుట్టినరోజు",anniversary:"వివాహ వార్షికోత్సవం",
  intro:"మీకు కావలసిన కానుకకు నెల, తేదీ మాత్రమే నమోదు చేయండి. ఇవి కానుకల కోసం మాత్రమే. ఎప్పుడైనా తేదీని తొలగించవచ్చు. ఇప్పటికే కేటాయించిన కానుకలు మీకే అందుతాయి.",
  rule:"స్టాక్ ఉన్నంతవరకు ప్రతి సందర్భానికి ఏడాదికి ఒక ఉచిత కానుక. అర్హత ఉన్న డెలివరీని సిబ్బందికి కేటాయించినప్పుడు కానుకను జత చేస్తాం. ఫిబ్రవరి 29 లేని సంవత్సరాల్లో ఫిబ్రవరి 28ని పరిగణిస్తాం.",
  gift:"ఉచిత కానుక",days:"మీ తేదీ నుంచి డెలివరీకి అర్హమైన రోజులు",empty:"ప్రస్తుతం స్టాక్ లేదు. తేదీని నమోదు చేయవచ్చు.",
  day:"తేదీ",month:"నెల",save:"తేదీని సేవ్ చేయండి",remove:"తేదీని తొలగించండి",saved:"తేదీ సేవ్ అయింది",removed:"తేదీ తొలగించబడింది",paused:"ఈ ఆఫర్ తాత్కాలికంగా నిలిపివేశారు.",
  confirm:"తేదీని తొలగించి ఈ సందర్భానికి భవిష్యత్ కానుకలను ఆపాలా?",consent:"ఈ తేదీని సేవ్ చేయడానికి, డెలివరీతో ఈ కానుకను స్వీకరించడానికి అంగీకరిస్తున్నాను.",
  changed:"కానుక మారింది. కొత్త కానుకను చూసి మళ్లీ సేవ్ చేయండి.",wait:"సేవ్ అవుతోంది…",again:"రిఫ్రెష్",fail:"సేవ్ చేసిన తేదీలను నిర్ధారించలేకపోయాం. మళ్లీ ప్రయత్నించే ముందు రిఫ్రెష్ చేయండి."
 },
 hi:{
  title:"जन्मदिन और सालगिरह के उपहार",birthday:"जन्मदिन",anniversary:"सालगिरह",
  intro:"हर मनचाहे उपहार के लिए केवल महीना और दिन सेव करें। इनका इस्तेमाल सिर्फ़ उपहारों के लिए होता है। आप कभी भी तारीख हटा सकते हैं। पहले से तय उपहार मिलेंगे।",
  rule:"स्टॉक रहने तक हर अवसर पर साल में एक मुफ़्त उपहार। योग्य डिलीवरी कर्मचारी को सौंपते समय उपहार तय होता है। जिन सालों में 29 फ़रवरी नहीं है, उनमें 28 फ़रवरी मानी जाएगी।",
  gift:"मुफ़्त उपहार",days:"आपकी तारीख से डिलीवरी की अवधि, दिनों में",empty:"अभी स्टॉक नहीं है। आप तारीख फिर भी सेव कर सकते हैं।",
  day:"दिन",month:"महीना",save:"तारीख सेव करें",remove:"तारीख हटाएँ",saved:"तारीख सेव हुई",removed:"तारीख हट गई",paused:"यह ऑफ़र अभी बंद है।",
  confirm:"तारीख हटाकर इस अवसर के आगे के उपहार बंद करें?",consent:"मैं इस तारीख को सेव करने और अपनी डिलीवरी के साथ यह उपहार लेने को सहमत हूँ।",
  changed:"उपहार बदल गया है। नया उपहार देखकर फिर से सेव करें।",wait:"सेव हो रहा है…",again:"रीफ़्रेश",fail:"सेव की गई तारीख की पुष्टि नहीं हुई। दोबारा कोशिश करने से पहले रीफ़्रेश करें।"
 }
};
const panel=()=>document.getElementById("occasions");
let epoch=0,activeUser=null,currentRows=[];
window.addEventListener("farm:language",()=>{
 const root=panel();
 if(!activeUser||root.inert||root.classList.contains("hide"))return;
 // These drafts stay in memory and are never written to browser storage.
 const drafts=new Map();
 for(const f of root.querySelectorAll("form[data-occasion]")){
  if(f.elements.consent)drafts.set(f.dataset.occasion,[f.elements.month.value,f.elements.day.value,f.elements.consent.checked]);
 }
 if(currentRows.length)void loadOccasions(activeUser,null,drafts);
});
function language(){
 try{const lang=localStorage.getItem("dko_language");if(lang==="hi"||lang==="te")return lang;}catch{}
 return "en";
}
export function clearOccasions(nextUser){
 if(nextUser&&nextUser===activeUser)return;
 ++epoch;activeUser=null;currentRows=[];panel().replaceChildren();panel().classList.add("hide");panel().inert=false;
}
function card(row,t){
 const saved=row.month_day!=null;
 return `<form class="reward-admin-card form" data-occasion="${esc(row.occasion)}" autocomplete="off">
  <h3>${t[row.occasion]}${saved?'<span class="tag">'+t.saved+'</span>':""}</h3>
  ${row.enabled?`<p>${t.gift} · <strong>${esc(row.gift)}</strong></p>
   <p class="muted sm">${t.days} · ${Number(row.days)}${t===copy.en?(row.days===1?" day":" days")+", starting on your date":""}</p>
   ${row.available?"":'<p class="notice">'+t.empty+'</p>'}
   ${saved&&!row.accepted?'<p class="notice">'+t.changed+'</p>':""}`:'<p>'+t.paused+'</p>'}
  <div class="occasion-date">
   <label class="field">${t.month}<select required name="month"></select></label>
   <label class="field">${t.day}<select required name="day"></select></label>
  </div>
  ${row.enabled?`<label class="field payment-check"><input type="checkbox" required name="consent">${t.consent}</label>`:""}
  <div class="actions">
   ${row.enabled?'<button type="submit" class="button">'+t.save+'</button>':""}
   ${saved?'<button type="button" class="button secondary" data-remove>'+t.remove+'</button>':""}
  </div><span role="status" data-result></span>
 </form>`;
}
function dates(form,row,lang){
 const {month,day}=form.elements;
 const fmt=new Intl.DateTimeFormat(lang+"-IN",{month:"long",timeZone:"UTC"});
 month.add(new Option("—",""));
 for(let i=1;i<=12;i++)month.add(new Option(fmt.format(Date.UTC(2000,i-1,1)),String(i)));
 month.value=row.month_day?String(Math.floor(row.month_day/100)):"";
 month.disabled=!row.enabled;
 function days(value){
  const max=month.value?new Date(Date.UTC(2000,Number(month.value),0)).getUTCDate():0;
  day.replaceChildren(new Option("—",""));
  for(let i=1;i<=max;i++)day.add(new Option(String(i),String(i)));
  day.value=value&&value<=max?String(value):"";
  day.disabled=!row.enabled||!max;
 }
 days(row.month_day%100);
 month.onchange=()=>days(Number(day.value));
}
export async function loadOccasions(uid,feedback=null,drafts=null){
 const token=++epoch,root=panel(),lang=language(),t=copy[lang];
 activeUser=uid;
 try{
  const {data,error}=drafts?{data:currentRows}:await supabase.rpc("my_occasions");
  if(token!==epoch)return;
  if(error)throw error;
  const rows=Array.isArray(data)?data.filter(r=>["birthday","anniversary"].includes(r.occasion)):[];
  currentRows=rows;root.lang=lang;root.classList.toggle("hide",!rows.length&&!feedback);
  if(!rows.length&&!feedback){root.replaceChildren();return;}
  root.innerHTML='<h2>'+t.title+'</h2>'+(rows.length?'<p>'+t.intro+'</p><p class="muted sm">'+t.rule+'</p>':"")+
   '<div class="occasion-grid">'+rows.map(row=>card(row,t)).join("")+'</div><span role="status" data-feedback></span>';
  for(const row of rows){
   const form=root.querySelector('[data-occasion="'+row.occasion+'"]');
   dates(form,row,lang);
   if(row.enabled&&drafts?.has(row.occasion)){
    const [month,day,checked]=drafts.get(row.occasion);
    form.elements.month.value=month;form.elements.month.onchange();
    form.elements.day.value=day;form.elements.consent.checked=checked;
   }
   // Keep unsaved input on the other card only for the same preferences and offer.
   const draft=feedback?.draft;
   if(draft&&row.occasion===draft.row.occasion&&row.enabled&&row.gift===draft.row.gift&&
      row.revision===draft.row.revision&&row.offer_revision===draft.row.offer_revision){
    form.elements.month.value=draft.month;form.elements.month.onchange();
    form.elements.day.value=draft.day;form.elements.consent.checked=draft.consent;
   }
   form.onsubmit=e=>{e.preventDefault();if(row.enabled)void save(rows,form,row,Number(form.elements.month.value)*100+Number(form.elements.day.value));};
   const remove=form.querySelector("[data-remove]");
   if(remove)remove.onclick=()=>{if(confirm(t.confirm))void save(rows,form,row,null);};
  }
  if(feedback){
   const result=root.querySelector('[data-occasion="'+feedback.occasion+'"] [data-result]')||root.querySelector("[data-feedback]");
   result.className="notice";result.textContent=feedback.text;
  }else if(location.hash==="#occasions")root.scrollIntoView({block:"start"});
 }catch{if(token===epoch)failure();}
 finally{if(token===epoch)root.inert=false;}
 function failure(){
  currentRows=[];
  root.classList.remove("hide");root.innerHTML='<h2>'+t.title+'</h2><p class="error" role="alert">'+t.fail+'</p><button type="button" class="button secondary">'+t.again+'</button>';
  root.querySelector("button").onclick=()=>loadOccasions(uid);
 }
 async function save(rows,form,row,value){
  if(token!==epoch||root.inert)return;
  root.inert=true;form.querySelector("[data-result]").textContent=t.wait;
  try{
   const user=await session();
   if(token!==epoch)return;
   if(user?.id!==uid){clearOccasions();return;}
   const {error}=await supabase.rpc("save_occasion_date",{p_occasion:row.occasion,p_month_day:value,p_revision:row.revision,p_offer_revision:row.offer_revision,p_label:row.gift});
   if(token!==epoch)return;
   if(error)throw error;
   const other=rows.find(r=>r.occasion!==row.occasion&&r.enabled);
   const fields=other&&root.querySelector('[data-occasion="'+other.occasion+'"]').elements;
   const draft=fields&&{row:other,month:fields.month.value,day:fields.day.value,consent:fields.consent.checked};
   await loadOccasions(uid,{occasion:row.occasion,text:value===null?t.removed:t.saved,draft});
  }catch{if(token===epoch)failure();}
  finally{if(token===epoch)root.inert=false;}
 }
}

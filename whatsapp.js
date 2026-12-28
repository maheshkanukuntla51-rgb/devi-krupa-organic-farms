// Only build chat links for a public Indian business mobile number.
export function indianMobile(number){
 const digits=String(number??"").trim().replace(/[ ()-]/g,"");
 const match=/^(?:\+?91|0)?([6-9]\d{9})$/.exec(digits);
 return match?.[1]||"";
}
export function supportLink(number){
 const mobile=indianMobile(number);
 return mobile?"https://wa.me/91"+mobile:"";
}

// Drafts are fixed phrases. Never add form fields, URLs, order details or session information.
const copy={
 en:{
  label:"How can we help?",action:"Open WhatsApp",note:"Review your draft in WhatsApp. Only you can send it.",
  topics:[
   ["General enquiry","Hello Devi Krupa Organic Farms, I have a question about the farm."],
   ["Products and stock","Hello, could you help me check which farm products are available?"],
   ["Delivery area and timings","Hello, could you help me check delivery coverage and timings?"],
   ["Order or subscription","Hello, I need help with an order or subscription."],
   ["Payment or refund","Hello, I have a payment or refund question."]
  ]
 },
 te:{
  label:"మీకు ఏ సహాయం కావాలి?",action:"WhatsApp తెరవండి",note:"WhatsAppలో సందేశాన్ని సరిచూసి మీరే పంపండి.",
  topics:[
   ["సాధారణ సమాచారం","నమస్కారం దేవి కృప ఆర్గానిక్ ఫార్మ్స్, ఫార్మ్ గురించి కొంత సమాచారం కావాలి."],
   ["ఉత్పత్తులు, స్టాక్","నమస్కారం, ప్రస్తుతం ఏయే ఉత్పత్తులు అందుబాటులో ఉన్నాయో తెలియజేస్తారా?"],
   ["డెలివరీ ప్రాంతాలు, సమయాలు","నమస్కారం, డెలివరీ అందించే ప్రాంతాలు, సమయాల గురించి తెలియజేస్తారా?"],
   ["ఆర్డర్ లేదా చందా","నమస్కారం, నా ఆర్డర్ లేదా చందా విషయంలో సహాయం కావాలి."],
   ["చెల్లింపు లేదా రీఫండ్","నమస్కారం, చెల్లింపు లేదా రీఫండ్ గురించి ఒక సందేహం ఉంది."]
  ]
 },
 hi:{
  label:"आपको किस बारे में मदद चाहिए?",action:"WhatsApp खोलें",note:"WhatsApp में संदेश जाँचकर खुद भेजें।",
  topics:[
   ["सामान्य जानकारी","नमस्ते देवी कृपा ऑर्गेनिक फ़ार्म्स, मुझे फ़ार्म के बारे में कुछ जानकारी चाहिए।"],
   ["उत्पाद और स्टॉक","नमस्ते, अभी कौन से उत्पाद उपलब्ध हैं?"],
   ["डिलीवरी क्षेत्र और समय","नमस्ते, किन क्षेत्रों में और किस समय डिलीवरी होती है?"],
   ["ऑर्डर या सदस्यता","नमस्ते, मुझे अपने ऑर्डर या सदस्यता के बारे में मदद चाहिए।"],
   ["भुगतान या रिफ़ंड","नमस्ते, मेरा भुगतान या रिफ़ंड से जुड़ा एक सवाल है।"]
  ]
 }
};
export function mountWhatsApp(root,initial,refresh){
 if(!root)return;
 const select=root.querySelector("select"),link=root.querySelector("a"),label=root.querySelector("label"),note=root.querySelector("small");
 const events=new AbortController(),options={signal:events.signal};
 let config=initial,checked=Date.now(),busy=false;
 function render(){
  const url=config?.whatsapp_enabled===true?supportLink(config.whatsapp):"";
  root.hidden=!url;
  if(!url){link.removeAttribute("href");return;}
  const language=document.documentElement.lang;
  const text=Object.hasOwn(copy,language)?copy[language]:copy.en;
  const topic=Math.max(0,select.selectedIndex);
  label.textContent=text.label;
  if(select.lang!==language||!select.options.length){
   select.replaceChildren(...text.topics.map(([name],i)=>new Option(name,String(i))));
   select.lang=language;select.selectedIndex=topic;
  }
  link.textContent=text.action;
  link.href=url+"?text="+encodeURIComponent(text.topics[topic][1]);
  note.textContent=text.note;
 }
 async function recheck(event){
  if(busy||document.hidden||(!event.persisted&&Date.now()-checked<30000))return;
  busy=true;
  try{config=await refresh();checked=Date.now();}
  catch{config=null;}
  finally{busy=false;if(!events.signal.aborted)render();}
 }
 select.addEventListener("change",render,options);
 window.addEventListener("farm:language",render,options);
 window.addEventListener("pageshow",recheck,options);
 window.addEventListener("focus",recheck,options);
 document.addEventListener("visibilitychange",recheck,options);
 render();
 return ()=>{
  events.abort();root.hidden=true;link.removeAttribute("href");select.replaceChildren();
 };
}

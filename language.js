// Loaded after the static content, before the application modules. No remote translation requests.
(()=>{
 "use strict";
 const words=window.farmTelugu;
 if(!words)return;
 const key="dko_language",allowed=["en","te","hi"],home=document.getElementById("language");
 let lang="en";
 try{lang=localStorage.getItem(key)||lang;}catch{}
 const requested=new URLSearchParams(location.search).get("lang");
 if(allowed.includes(requested))lang=requested;
 if(!allowed.includes(lang))lang="en";
 const picker=home||document.createElement("select");
 if(!home){
  picker.id="language";picker.className="select-lang";
  for(const [i,name] of ["English","తెలుగు","हिंदी"].entries()){
   const item=new Option(name,allowed[i]);item.lang=allowed[i];picker.add(item);
  }
  document.querySelector(".top .actions")?.prepend(picker);
 }else{
  const menu=document.getElementById("menu");
  if(menu)menu.before(picker);
  for(const option of picker.options)option.lang=option.value;
 }
 picker.setAttribute("aria-label","Language / భాష");
 const originals=new WeakMap();
 const translatedLabels=new Map(),sources=new Map();
 // Modules that already carry their own strings register only fixed labels.
 function label(en,te,hi){
  if(typeof en==="string"&&te&&hi){
   translatedLabels.set(en,{en,te,hi});
   for(const s of [en,te,hi])sources.set(s,en);
  }
  return lang==="te"?te:lang==="hi"?hi:en;
 }
 const clean=s=>s.trim().replace(/\s+/g," ");
 const translate=s=>lang==="te"&&Object.hasOwn(words,s)?words[s]:s;
 // A day-only value belongs to the farm's calendar, including for customers abroad.
 const dates=new Map();
 function date(value,weekday=false){
  const instant=/^\d{4}-\d{2}-\d{2}$/.test(value)?new Date(value+"T12:00:00+05:30"):new Date(value);
  if(!Number.isFinite(instant.getTime()))return "";
  const key=lang+weekday;
  if(!dates.has(key))dates.set(key,new Intl.DateTimeFormat(lang+"-IN",{
   day:"numeric",month:"short",year:"numeric",weekday:weekday?"short":undefined,timeZone:"Asia/Kolkata"
  }));
  return dates.get(key).format(instant);
 }
 // Only process a controlled set of UI labels after the application starts.
 // Never scan product descriptions, messages, user fields or receipt values for translations.
 const live=[
  "#support summary","#supportPanel label","#supportPanel option","#supportPanel .muted","#supportPanel h3:not([dir])",
  "#supportPanel .case-notice","#supportNotice","#reviews summary","#reviews>p","#reviews label","#reviews legend","#reviewPrivacy","#reviewStars option",
  "#customerRewardBalance","#rewardOddsCaption","#rewardSpinResult","#rewardMemberDetail","#rewardDailyDetail","#referralTerms","#referralCounts","#rewardHistory>p","#rewardLegend>li",
  "#fssaiDownloadState","#dailyVideoTitle","#toast","#cartContents [role=alert]",".combo-row","[data-combo-note]",
  "#categoryGrid>p","#cartContents>p",".date-note",".bill-note p","#checkoutItems .item>strong",
  "#watchItems>p","#dailyVideoUpdated","#dailyVideoCaption","#milkTestReading","#catalogueAdvice",".zone-dialog span",".zone-dialog p",".zone-dialog h2",
  "#savedInterest>p","#subscriptions>p","#orders>p","#watchCount","#orders .tag",".bill-link","#checkoutTotal .item>strong",
  "#checkoutLoading+a","#checkoutContent a","#checkoutLoading~a",".payment-shell>a","#myWatches>p",
  "[data-ui]",".zone-picker .field",".zone-picker [data-panel]>p",".zone-picker [data-list]",".zone-basemap",
  ".zone-output","#areaStatus","#currentWait p","#interestList label","#interestList option[value='']",
  "#interestList .muted:not(summary *)","[data-selected-count]","#interestSummary","#interestEstimate","#recurringEstimate",
  "#message","#loading","#signupStatus","#passwordStatus","#checkoutLoading","#checkoutLoading a","#paymentLoading",
  "#checkoutTotal .item>span:first-child","#checkoutTotal .payment-total strong","#orderMethod option","#deliverySlot option[value='']",
  "#paymentOrderSummary .item span","#paymentOrderSummary .item strong","#paymentOrderSummary .payment-total strong",
  "#finalBill>p","#couponHint","#slotNote","#finalBill>strong","#finalBill","#sourceNote","#paymentState","#instructionsTitle",
  ".payment-detail>span","#paymentOrderStatus","#paymentOrderTitle","#billState",".bill-total>span",
  ".bill-header h1",".bill-parties small",".bill-parties>div:nth-child(2)>b",".bill-note","#billPaper th",
  "#inboxFilter","#inboxBadge","#inboxStatus",".inbox-entry strong",".inbox-entry a","#inboxCount","#watchInfo",
  "#customerRewardStatus","#rewardTier","#myOffers h4","#myOffers>div>p","#ordersIntro","#savedSummary",
  ".dko-install summary",".dko-install p",".dko-connectivity","body>.notice","body>.notice>strong","#home .notice",".no-products",
  "#basketHint","#basketMode","#basketActionTitle","#basketActionDescription",".preferred-date-label",
  ".product [data-preferred-date] option[value='']",".product .body>small",".product .body>small strong",
  ".wide-cta p",".steps .step p",".steps .step h3","#about .text p","#cart .panel p","#account .panel p",
  "button:not([data-filter],[data-add],[data-wish],[data-combo])"
 ].join(",");
 const ignore="script,style,svg,textarea,template,[contenteditable],#language,[data-lang],.leaflet-pane,[data-no-translate]";
 function copy(source){
  const k=clean(source);
  if(!k)return source;
  const native=translatedLabels.get(sources.get(k));
  let result=native?native[lang]:translate(k);
  if(lang==="te"&&/^\d+ × ₹[\d,.]+ of products/.test(k)){
   result=k.replace("of products","ఉత్పత్తులు").replace("Free delivery","ఉచిత డెలివరీ")
    .replace(" delivery"," డెలివరీ").replace(" handling"," నిర్వహణ").replace(" surge"," అదనపు రుసుము")
    .replace(" voluntary contribution"," స్వచ్ఛంద విరాళం").replace(" plan credit"," ప్లాన్ క్రెడిట్")
    .replace(" loyalty reward"," లాయల్టీ బహుమతి").replace(" offer ("," ఆఫర్ (").replace(" coupon "," కూపన్ ");
  }
  if(lang==="te"&&result===k){
   for(const [re,format] of patterns)if(re.test(k)){result=k.replace(re,format);break;}
  }
  return result===k?source:source.replace(/\S[\s\S]*\S|\S/,()=>result);
 }
 const patterns=[
  [/^(.+) · insufficient stock for this selection\. Review quantities, including combos and all plan visits\.$/,"$1 · సరిపడా స్టాక్ లేదు. కాంబోలు, ప్లాన్‌లోని అన్ని డెలివరీలతో సహా పరిమాణాలు సరిచూడండి."],
  [/^Free morning delivery · (.+) IST on every scheduled day\.$/,"ప్రతి డెలివరీ రోజున ఉదయం ఉచిత డెలివరీ · $1 IST"],
  [/^30-day subscription · through (.+)$/,"30 రోజుల చందా · $1 వరకు"],
  [/^90-day subscription · through (.+)$/,"90 రోజుల చందా · $1 వరకు"],
  [/^7-day paid trial · through (.+)$/,"7 రోజుల చెల్లింపు ట్రయల్ · $1 వరకు"],
  [/^(₹[\d,.]+) available toward your next eligible 30- or 90-day prepaid plan\.$/,"అర్హత ఉన్న తదుపరి 30 లేదా 90 రోజుల ప్రీపెయిడ్ ప్లాన్ కోసం $1 అందుబాటులో ఉంది."],
  [/^(\d+) verified delivery days? · Gold level reached\..*$/,"ధృవీకరించిన డెలివరీ రోజులు $1 · గోల్డ్ స్థాయికి చేరారు. సభ్యత్వంతో ఆటోమేటిక్ రాయితీ లేదు."],
  [/^(\d+) verified delivery days? · (\d+) more to (Silver|Gold)\..*$/,"ధృవీకరించిన డెలివరీ రోజులు $1 · $3 స్థాయికి ఇంకా $2 రోజులు. సభ్యత్వంతో ఆటోమేటిక్ రాయితీ లేదు."],
  [/^After (\d+) consecutive verified delivery days, we may add .* Your current streak qualifies.*$/,"వరుసగా $1 రోజుల డెలివరీలతో మీరు అర్హత పొందారు. స్టాక్ ఉంటే ఈ రోజు లేదా రేపటి తదుపరి డెలివరీని కేటాయించినప్పుడు కానుకను జత చేస్తాం."],
  [/^After (\d+) consecutive verified delivery days, we may add .* Your current streak has not qualified.*$/,"వరుసగా $1 రోజుల డెలివరీల తర్వాత స్టాక్ ఉంటే ఉచిత కానుక లభించవచ్చు. ఇంకా అర్హత రాలేదు లేదా నేటి కానుక ఇప్పటికే కేటాయించారు."],
  [/^Invite a new customer before their first order\. (₹[\d,.]+) for you and (₹[\d,.]+) for them after a verified delivered one-time purchase with at least (₹[\d,.]+).*$/,"మొదటి ఆర్డర్‌కు ముందు కొత్త కస్టమర్‌ను ఆహ్వానించండి. ఒకసారి ఆర్డర్‌లో కనీసం $3 విలువైన అర్హత కలిగిన ఉత్పత్తులు డెలివరీ అయి, యజమాని పరిశీలించిన తర్వాత మీకు $1, వారికి $2 ప్రీపెయిడ్ ప్లాన్ క్రెడిట్ లభిస్తుంది. పరిమితులు వర్తిస్తాయి."],
  [/^(\d+) pending · (\d+) approved$/,"పెండింగ్ $1 · ఆమోదించినవి $2"],
  [/^(\d+) waiting$/,"నిరీక్షణలో $1"],
  [/^Pay (₹[\d,.]+) in cash to the driver at delivery. No online transfer is required\.$/,"డెలివరీ సమయంలో డ్రైవర్‌కు $1 నగదు చెల్లించండి. ఆన్‌లైన్ బదిలీ అవసరం లేదు."],
  [/^(\d+) selected$/,"$1 ఎంచుకున్నారు"],
  [/^(\d+) product size\(s\) selected · up to 100 per registration\.$/,"ఎంచుకున్న ప్యాకుల రకాలు $1 · ఒక్కో నమోదుకు గరిష్ఠంగా 100"],
  [/^Selected products: (₹[\d,.]+)$/,"ఎంచుకున్న ఉత్పత్తులు · $1"],
  [/^If every selected pack is delivered daily for (\d+) days: (₹[\d,.]+) before offers\.$/,"ఎంచుకున్న ప్యాకులు ప్రతిరోజూ $1 రోజుల పాటు అందిస్తే ఆఫర్లకు ముందు మొత్తం $2."],
  [/^(\d+) unread$/,"చదవనివి $1"],
  [/^Order ([a-f0-9]{8})$/i,"ఆర్డర్ $1"],
  [/^Coupon ([A-Z0-9_-]+)$/,"కూపన్ $1"],
  [/^Due after approval · (₹[\d,.]+)$/,"ఆమోదం తర్వాత చెల్లించాలి · $1"],
  [/^Cash due at delivery · (₹[\d,.]+)$/,"డెలివరీ సమయంలో నగదు · $1"]
 ];
 function paint(node,initial){
  const el=node.nodeType===3?node.parentElement:node;
  if(!el||el.closest(ignore))return;
  if(node.nodeType===3){
   const prior=originals.get(node);
   if(!initial&&!prior&&!el.matches(live))return;
   const current=node.data;
   const source=prior?.shown===current?prior.source:current;
   const shown=copy(source);
   if((initial&&Object.hasOwn(words,clean(source)))||shown!==source||prior)originals.set(node,{source,shown});
   if(shown!==current){
    if(el.tagName==="OPTION"&&!el.hasAttribute("value"))el.value=el.value;
    node.data=shown;
   }
   return;
  }
  if(el.hasAttribute("data-india-date")){
   const value=date(el.dataset.indiaDate,el.hasAttribute("data-weekday"));
   if(value&&el.textContent!==value)el.textContent=value;
  }
  if(el.hasAttribute("data-te-label")){
   const value=el.getAttribute(lang==="te"?"data-te-label":"data-en-label");
   if(value&&el.textContent!==value)el.textContent=value;
  }
  if(!initial&&!originals.has(el)&&!el.matches(".zone-picker input,.zone-map,[data-ui]"))return;
  for(const attr of ["placeholder","aria-label","alt","title"]){
   if(!el.hasAttribute(attr))continue;
   const map=originals.get(el)||{},current=el.getAttribute(attr);
   const source=map[attr]?.shown===current?map[attr].source:current,shown=copy(source);
   map[attr]={source,shown};originals.set(el,map);
   if(current!==shown)el.setAttribute(attr,shown);
  }
 }
 function visit(root,initial=false){
  if(root.nodeType===3){paint(root,initial);return;}
  if(root.nodeType!==1||root.closest(ignore))return;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);
  paint(root,initial);
  while(walker.nextNode())paint(walker.currentNode,initial);
 }
 let initialized=false;
 function update(next){
  if(!allowed.includes(next))return;
  lang=next;picker.value=next;document.documentElement.lang=next;
  try{if(localStorage.getItem(key)!==next)localStorage.setItem(key,next);}catch{}
  visit(document.body,!initialized);visit(document.querySelector("title"),!initialized);initialized=true;
 }
 function select(next){
  if(!allowed.includes(next))return;
  picker.value=next;
  if(home)picker.dispatchEvent(new Event("change"));
  else window.dispatchEvent(new CustomEvent("farm:language",{detail:{lang:next}}));
 }
 window.addEventListener("farm:language",e=>update(e.detail?.lang));
 if(!home)picker.addEventListener("change",()=>select(picker.value));
 window.addEventListener("storage",e=>{if(e.key===key&&e.newValue!==lang&&allowed.includes(e.newValue))select(e.newValue);});
 window.addEventListener("pageshow",e=>{
  if(!e.persisted)return;
  try{const saved=localStorage.getItem(key);if(saved!==lang)select(saved);}catch{}
 });
 picker.addEventListener("change",()=>{
  const url=new URL(location.href);
  if(url.searchParams.has("lang")){url.searchParams.set("lang",picker.value);history.replaceState(history.state,"",url);}
 });
 window.farmLanguage=Object.freeze({get current(){return lang;},translate,label,date});
 if(home&&home.value!==lang)select(lang);else update(lang);
 new MutationObserver(records=>{
  for(const r of records){
   if(r.type==="characterData")paint(r.target,false);
   else for(const node of r.addedNodes)if(node.isConnected)visit(node);
  }
 }).observe(document.body,{subtree:true,childList:true,characterData:true});
})();

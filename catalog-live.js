import {groupedSections,visibleCatalog,readLayout,publishedCover} from "./shop-layout.js?v=20261229j";
import {startGroceries,bindGroceryCards,refreshGroceryLanguage} from "./groceries.js?v=20261229i";
import {milkLink} from "./extra-milk.js?v=20261230d";
import {showFamilies} from "./family.js?v=20261230d";
import {mountWhatsApp} from "./whatsapp.js?v=20261228p";
import {loadRatings,bindRatings} from "./product-reviews.js?v=20261228h";
import {comboKey,loadSaleData,readCombos,checkCombo,checkStock,comboCards,watchList,alertBlock,bindAlerts} from "./combo-shop.js?v=20261230d";
let offers=[],comboBasket=[],watches=new Set(),loaded=false;
const catalogTools=document.querySelector("#catalogTools"),comboGrid=document.querySelector("#comboGrid");
const query=new URLSearchParams(location.search);
const localText=(en,te,hi)=>language==="te"?te:language==="hi"?hi:en;
import {deliveryCharge,morningWindow,upcomingSlots,shiftDate,orderExtras} from "./plan-billing.js?v=20261228c";
import {supabase,esc,money,fetchCatalog,readSettings,showMaintenanceNotice,todayIndia,readableDate} from "./farm-core.js";
import {villageArt} from "./farm-art.js";
import {villagePhoto,photoFor,setPackaging} from "./village-photos.js?v=20261230d";
import {getMenuGroups,menuLabel,matchesMenu as oldMatch,matchesSearch} from "./farm-menu.js?v=20261230a";

import {storeIsOpen} from "./store-host.js";
let BASKET_KEY="dko_interest_v1",shopSettings=null;
const saleWords={
  en:{add:"Add to basket",added:"Added to basket",empty:"Your basket is empty. Choose an available pack to begin.",pending:"Unavailable",unavailable:"Unavailable",availability:"Available to order",cart:"Basket",view:"View basket →"},
  te:{add:"బుట్టలో వేయండి",added:"బుట్టలో చేర్చబడింది",empty:"మీ బుట్ట ఖాళీగా ఉంది.",pending:"అందుబాటులో లేదు",unavailable:"అందుబాటులో లేదు",availability:"ఆర్డర్ చేయవచ్చు",cart:"బుట్ట",view:"బుట్ట చూడండి →"},
  hi:{add:"टोकरी में डालें",added:"टोकरी में जोड़ा गया",empty:"आपकी टोकरी खाली है।",pending:"उपलब्ध नहीं",unavailable:"उपलब्ध नहीं",availability:"ऑर्डर के लिए उपलब्ध",cart:"टोकरी",view:"टोकरी देखें →"}
};
const root=document.querySelector("#productGrid");
const catRoot=document.querySelector("#categoryGrid");
const cartRoot=document.querySelector("#cartContents");
const registerLink=document.querySelector("#registerSelected");
let catalog={categories:[],products:[],variants:[],dates:[]},selected=query.get("category")||"all",searchQuery="",basket=[],language="en",orderingOpen=false;
const words={
en:{sizes:"Choose a size",add:"Add to interest list",added:"Added to interest list",pending:"Price coming soon",unavailable:"Pre-launch catalogue",availability:"Subject to confirmation",empty:"Your interest list is empty. Choose a product above to begin.",register:"Continue to registration →",items:"selected size(s)",remove:"Remove"},
te:{sizes:"పరిమాణాన్ని ఎంచుకోండి",add:"ఆసక్తి జాబితాకు జోడించు",added:"ఆసక్తి జాబితాకు జోడించబడింది",pending:"ధర త్వరలో",unavailable:"ప్రారంభానికి ముందు జాబితా",availability:"నిర్ధారణకు లోబడి",empty:"మీ జాబితా ఖాళీగా ఉంది. పైన ఉత్పత్తిని ఎంచుకోండి.",register:"నమోదుకు కొనసాగండి →",items:"ఎంచుకున్న పరిమాణాలు",remove:"తొలగించు"},
hi:{sizes:"आकार चुनें",add:"रुचि सूची में जोड़ें",added:"रुचि सूची में जोड़ा गया",pending:"कीमत जल्द आएगी",unavailable:"लॉन्च से पहले की सूची",availability:"पुष्टि के अधीन",empty:"आपकी रुचि सूची खाली है। ऊपर से कोई उत्पाद चुनें।",register:"पंजीकरण जारी रखें →",items:"चुने हुए आकार",remove:"हटाएं"}
};
function w(k){return (orderingOpen&&saleWords[language]?.[k])||words[language]?.[k]||words.en[k];}
let harvestIds=new Set(),harvestDate="",harvestVersion=0,harvestTimer;
const isHarvest=p=>harvestDate===todayIndia()&&harvestIds.has(String(p.id));
async function syncHarvest(){
 const day=todayIndia(),attempt=++harvestVersion;
 let ids=[];
 try{
  const result=await supabase.from("daily_harvest").select("product_ids,harvest_day,enabled").eq("enabled",true).eq("harvest_day",day).maybeSingle();
  if(!result.error&&result.data?.enabled&&result.data.harvest_day===day)ids=result.data.product_ids||[];
 }catch{/* The catalogue is independent of today's optional selection. */}
 if(attempt!==harvestVersion||day!==todayIndia())return;
 const next=new Set(catalog.products.filter(p=>ids.includes(String(p.id))&&p.active&&p.availability&&
  catalog.variants.some(v=>v.product_id===p.id&&packReady(v,p)&&(v.left??1)>0)).map(p=>String(p.id)));
 const changed=next.size!==harvestIds.size||[...next].some(id=>!harvestIds.has(id));
 harvestIds=next;harvestDate=day;
 clearTimeout(harvestTimer);
 if(next.size)harvestTimer=setTimeout(()=>{
  harvestIds.clear();harvestDate="";if(loaded)redrawCatalogue();
  void syncHarvest();
 },Math.max(100,Date.parse(day+"T00:00:00+05:30")+86400000-Date.now()+50));
 if(loaded&&changed)redrawCatalogue();
}
document.addEventListener("visibilitychange",()=>{if(loaded&&!document.hidden)void syncHarvest();});
window.addEventListener("pageshow",e=>{if(loaded&&e.persisted)void syncHarvest();});
function packReady(v,p) {
  return !!(p?.active && (!orderingOpen || p.availability) && v?.available && Number(v.price)>0 && (!orderingOpen||(v.left??1)>0) &&
    (!p.requires_preferred_date || offeredDates(p).length));
}
function pageMode() {
  if(!shopSettings)return;
  const support=document.querySelector("#supportLink");
  if(support){
   support.classList.toggle("hide",!shopSettings.complaints_enabled&&!shopSettings.feedback_enabled);
   support.textContent=localText("Complaints & feedback","ఫిర్యాదులు, అభిప్రాయాలు","शिकायतें और सुझाव");
  }
  const set=(q,t)=>{const el=document.querySelector(q);if(el)el.textContent=window.farmLanguage?.translate(t)??t;};
  if(language==="en"&&shopSettings.tagline)document.querySelector("[data-lang=hero]").textContent=shopSettings.tagline;
  if(!orderingOpen){
    if(!shopSettings.registration_open){
      document.querySelectorAll('a[href="register.html"],#register').forEach(e=>e.classList.add("hide"));
      set(".wide-cta p","New registrations are paused. You can still browse the catalogue.");
      set("#basketActionTitle","Saved on this device");
      set("#basketActionDescription","Registration and new orders are currently paused.");
      set(".notice","Browse the catalogue. New registrations and orders are paused here.");
    }
    return;
  }
  document.querySelectorAll('[data-lang="cart"]').forEach(e=>e.textContent=w("cart"));
  document.querySelectorAll('a[data-lang="interest"]').forEach(e=>{e.textContent=w("view");e.href="#cart";});
  document.querySelectorAll('a[href="register.html"],#register').forEach(e=>e.classList.add("hide"));
  set("#about .text p","We supply farm products to families in Mancherial, Telangana. Choose your preferred delivery date and slot when requesting an order.");
  set('[data-lang="how"]',localText("How to order","ఆర్డర్ ఎలా చేయాలి?","ऑर्डर कैसे दें"));
  const steps=[["1. Fill your basket","Choose products, pack sizes and quantities."],["2. Request your order","Choose a time for one delivery or get free morning delivery with a prepaid plan. Wait for farm approval."],["3. Pay and track delivery","Pay using the details in My Account. Submit your receipt and follow delivery after verification."]];
  document.querySelectorAll(".steps .step").forEach((step,i)=>{if(steps[i]){step.querySelector("h3").textContent=steps[i][0];step.querySelector("p").textContent=steps[i][1];}});
  set(".wide-cta h2",localText("Ready to request an order?","ఆర్డర్ కోరడానికి సిద్ధంగా ఉన్నారా?","ऑर्डर के लिए तैयार हैं?"));
  set(".wide-cta p","Choose one delivery or a prepaid morning plan.");
  set("#cart .eyebrow","YOUR SELECTIONS");
  set("#cart .panel p","Select available packs from the catalogue. Your basket is saved on this device.");
  set("#account .panel p","Review order requests, payment details, receipts and delivery progress.");
  set("#contact .panel:last-child p",language==="te"?
    "ప్రీపెయిడ్ ప్లాన్‌లో ఉదయం "+morningWindow(shopSettings)+" IST సమయంలో డెలివరీ ఉంటుంది. ఒకసారి ఆర్డర్లకు "+(shopSettings.delivery_slot_minutes||60)+" నిమిషాల స్లాట్లు ఉంటాయి. "+
    (shopSettings.delivery_fee_enabled===false?"సాధారణ డెలివరీ రుసుము తాత్కాలికంగా నిలిపివేశాం.":"సాధారణ డెలివరీ రుసుము "+money(shopSettings.delivery_fee)+".")+" చెకౌట్‌లో తుది రుసుములు సరిచూడండి.":
    "Prepaid plans include morning delivery from "+morningWindow(shopSettings)+" IST. One-time orders have "+(shopSettings.delivery_slot_minutes||60)+"-minute slots. "+(shopSettings.delivery_fee_enabled===false?"Standard delivery fee is paused.":"Standard delivery fee: "+money(shopSettings.delivery_fee)+".")+" Review your final charges at checkout.");
  set(".footergrid>div:last-child p","Photos are illustrative. Organic is the business name. No government organic certification is claimed.");
  set("footer .container:last-child","© 2026 Devi Krupa Organic Farms · Mancherial, Telangana");
  set(".trust span:nth-child(3)","🚚 Scheduled delivery");
  if(!shopSettings.offer_text){document.querySelectorAll('#offers,a[href="#offers"]').forEach(e=>e.classList.add("hide"));}
  else set("#offers .pill","Current offer");
}
const placeholderNotes=new Set(["","Illustrative product picture. Size, price and stock are subject to confirmation at launch.","Product details and availability will be confirmed before launch."]);
function productDescription(p){
 const d=(p.description||"").trim();
 if(!orderingOpen){
  const note=d||"Product details and availability will be confirmed before launch.";
  return window.farmLanguage?.translate(note)??note;
 }
 if(placeholderNotes.has(d))return "";
 if(d==="Live chicken. Choose an owner-published preferred date. This is a pre-launch interest enquiry only.")return window.farmLanguage?.translate("Choose a published delivery date.")??"Choose a published delivery date.";
 return window.farmLanguage?.translate(d)??d;
}
function readBasket(){
 try{
  const rows=JSON.parse(localStorage.getItem(BASKET_KEY)||"[]");
  if(!Array.isArray(rows))return [];
  const map=new Map();
  for(const row of rows){const id=String(row?.variant_id||"");const quantity=Number(row?.quantity);
   if(!/^[0-9a-f-]{36}$/i.test(id)||!Number.isInteger(quantity)||quantity<1||quantity>1000)continue;
   const date=/^\d{4}-\d{2}-\d{2}$/.test(String(row?.preferred_date||""))?row.preferred_date:null;
   const old=map.get(id);
   map.set(id,{variant_id:id,quantity:Math.min(1000,(old?.quantity||0)+quantity),preferred_date:date||old?.preferred_date||null});
  }
  return [...map.values()].slice(0,100);
 }catch(e){return [];}
}
function persist(){try{localStorage.setItem(BASKET_KEY,JSON.stringify(basket));}catch(e){console.warn("Selections could not be saved on this device",e);}}
const originNames={
 organic:["Certified Organic","ధృవీకరించిన సేంద్రీయ ఉత్పత్తి","प्रमाणित जैविक"],
 natural:["Naturally Grown","సహజ పద్ధతుల్లో పండించినది","प्राकृतिक रूप से उगाया गया"],
 fresh:["Farm Fresh","పొలం నుంచి తాజాగా","खेत से ताज़ा"],
 traditional:["Traditional","సంప్రదాయ పద్ధతిలో తయారు చేసినది","पारंपरिक"],
 homemade:["Homemade","ఇంట్లో తయారు చేసినది","घर में बना"],
 regular:["Regular Product","సాధారణ ఉత్పత్తి","सामान्य उत्पाद"]
};
let originLabels=new Map(),originFetch=0;
function paintOrigin(){
 for(const el of root.querySelectorAll("[data-origin]")){
  const item=originLabels.get(el.dataset.origin),key=item?.classification;
  el.textContent="";
  if(!Object.hasOwn(originNames,key))continue;
  const certified=key==="organic";
  if(certified&&(!item.valid_until||item.valid_until<todayIndia()))continue;
  el.textContent=localText(...originNames[key])+(certified?" · "+localText("Valid through ","చెల్లుబాటు తేదీ ","मान्य तिथि ")+item.valid_until:"");
 }
}
async function loadOrigin(){
 const attempt=++originFetch;
 originLabels.clear();paintOrigin();
 try{
  const {data,error}=await supabase.rpc("visible_product_labels");
  if(attempt!==originFetch||error||!Array.isArray(data))return;
  originLabels=new Map(data.map(row=>[String(row.product_id),row]));paintOrigin();
 }catch{/* Never claim certification when the catalogue evidence is unavailable. */}
}
window.addEventListener("pageshow",e=>{if(e.persisted)void loadOrigin();});
document.addEventListener("visibilitychange",()=>{if(loaded&&!document.hidden)void loadOrigin();});
setInterval(()=>{if(!document.hidden&&loaded)void loadOrigin();},300000);
function productName(p){return language==="te"&&p.name_te?p.name_te:p.name_en;}
function catalogueDate(day){return window.farmLanguage?.date(day,true)??readableDate(day);}
function fieldLabel(label,product){
 return esc(language==="te"?productName(product)+" · "+label:label+" for "+productName(product));
}
function offeredDates(p){return (catalog.dates||[]).filter(d=>d.product_id===p.id&&d.available_on>=todayIndia());}
// Each catalogue photo is a standalone WebP, loaded directly by the browser.
// The uploaded owner photo remains the first choice; illustrated artwork is a final fallback.
function imageBlock(p,c){
 const url=String(p.image_url||"");
 const safeUrl=/^https:\/\/[^<>"']+$/i.test(url)?url:null;
 const fallback=villageArt(p.name_en);
 const village=villagePhoto(p.name_en);
 const initial=safeUrl||village||fallback;
 return '<img class="product-photo" loading="lazy" decoding="async" width="414" height="414"'+
  ' src="'+esc(initial)+'" data-photo-product="'+esc(p.name_en)+'"'+
  ' data-owner-photo="'+(safeUrl?"true":"false")+'"'+
  ' alt="'+esc(productName(p))+'" title="'+esc(productName(p))+'">';
}
function packageView(img){
 const article=img.closest(".product");
 if(!article||!img.getAttribute("src")?.startsWith("./assets/packaging/")||typeof HTMLDialogElement==="undefined")return;
 article.classList.add("has-package");
 const open=document.createElement("button");
 open.type="button";
 open.className="package-view";
 open.setAttribute("aria-haspopup","dialog");
 open.setAttribute("aria-label",(language==="te"?"ప్యాక్ పెద్దగా చూడండి · ":"Enlarge packaging · ")+img.alt);
 open.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M7 10h6m-3-3v6"/></svg>';
 img.after(open);
 img.addEventListener("error",()=>{open.remove();article.classList.remove("has-package");},{once:true});
 open.onclick=()=>{
  const te=language==="te";
  const dialog=document.createElement("dialog");
  dialog.className="package-dialog";
  dialog.setAttribute("aria-labelledby","packageTitle");
  dialog.setAttribute("data-no-translate","");
  dialog.innerHTML=`<header><strong id="packageTitle">${esc(img.alt)}</strong>
    <button type="button">${te?"మూసివేయి":"Close"} ×</button></header>
    <img src="${esc(img.src)}" alt="${esc(img.alt)}">
    <p>${te?"చిత్రం నమూనా మాత్రమే. అసలు ప్యాకింగ్, పరిమాణం మారవచ్చు.":"Illustration only. Actual packaging and pack size may vary."}</p>`;
  document.body.append(dialog);
  dialog.querySelector("button").onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();
  dialog.showModal();
 };
}
function hydrateProductPhotos(){
 root?.querySelectorAll('img[data-photo-product]').forEach(img=>{
  packageView(img);
  const name=img.dataset.photoProduct;
  const individual=villagePhoto(name);
  const urls=[...new Set([individual,photoFor(name)])].filter(src=>src&&src!==img.getAttribute("src"));
  const fallback=()=>{
   if(!img.isConnected)return;
   if(urls.length)img.src=urls.shift();
   else{img.removeEventListener("error",fallback);img.src=villageArt(name);}
  };
  img.addEventListener("error",fallback);
  if(img.complete&&!img.naturalWidth)fallback();
 });
}
let toastTimeout;
function flash(text){const el=document.querySelector("#toast");if(!el)return;el.textContent=text;el.classList.remove("hide");clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>el.classList.add("hide"),4400);}
// Device-local wishlist; never creates an order or changes stock.
const wishlistKey="dko_wishlist_v1";
let wishlist=new Set();
try{const saved=JSON.parse(localStorage.getItem(wishlistKey)||"[]");if(Array.isArray(saved))wishlist=new Set(saved.filter(x=>typeof x==="string").slice(0,500));}catch{}
let wishlistOnly=false;
const recentKey="dko_recent_products_v1";
let recent=[];
try{const saved=JSON.parse(localStorage.getItem(recentKey)||"[]");if(Array.isArray(saved))recent=[...new Set(saved.filter(x=>typeof x==="string"))].slice(0,20);}catch{}
let recentOnly=false;
function rememberProduct(id){recent=[id,...recent.filter(x=>x!==id)].slice(0,20);try{localStorage.setItem(recentKey,JSON.stringify(recent));}catch{}updateRecentLabel();}
function updateRecentLabel(){clearRecent.hidden=!recent.length;const b=document.querySelector("#recentToggle");if(b){b.textContent=(language==="te"?(recentOnly?"అన్ని ఉత్పత్తులు":"ఇటీవల చూసినవి"):language==="hi"?(recentOnly?"सभी उत्पाद":"हाल में देखे गए"):(recentOnly?"Show all products":"Recently viewed"))+" ("+recent.length+")";b.setAttribute("aria-pressed",String(recentOnly));}}

const wishWords={en:["Save to wishlist","Remove from wishlist","Show saved products","Show all products"],te:["ఇష్టాల జాబితాలో చేర్చండి","ఇష్టాల జాబితా నుండి తొలగించండి","సేవ్ చేసిన ఉత్పత్తులు","అన్ని ఉత్పత్తులు"],hi:["पसंद की सूची में जोड़ें","पसंद की सूची से हटाएँ","सहेजे गए उत्पाद","सभी उत्पाद"]};
function wishLabels(){return wishWords[language]||wishWords.en;}
function renderTools(){
 if(shopSettings)milkLink(document.getElementById("extraMilkLink"),shopSettings);
 wishlistToggle.textContent=wishLabels()[wishlistOnly?3:2]+" ("+wishlist.size+")";wishlistToggle.setAttribute("aria-pressed",String(wishlistOnly));
 const labels=language==="te"?["క్రమం","సాధారణం","పేరు","తక్కువ ధర నుండి ఎక్కువ ధర","ఎక్కువ ధర నుండి తక్కువ ధర","ఇటీవల చూసినవి","అన్ని ఉత్పత్తులు","చరిత్ర తొలగించండి"]:language==="hi"?["क्रम","सामान्य","नाम","कम से अधिक कीमत","अधिक से कम कीमत","हाल में देखे गए","सभी उत्पाद","इतिहास मिटाएँ"]:["Sort","Default","Name A–Z","Price low to high","Price high to low","Recently viewed","Show all products","Clear browsing history"];
 sortLabel.firstChild.textContent=labels[0]+": ";sortControl.setAttribute("aria-label",labels[0]);Array.from(sortControl.options).forEach((o,i)=>o.textContent=labels[i+1]);clearRecent.textContent=labels[7];
 updateRecentLabel();
}
let layout={},shelves=[];
// Re-read on return to the storefront. A stale open page cannot bypass the database guard.
async function checkLayout(){
 if(!loaded||!layout.revision||document.hidden)return;
 try{
  const current=await readLayout(supabase);
  if(current.revision&&current.revision!==layout.revision)location.reload();
 }catch{/* Existing selections stay available during a temporary interruption. */}
}
window.addEventListener("pageshow",e=>{if(e.persisted)void checkLayout();});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)void checkLayout();});
function matchesMenu(p,key){
 const shelf=shelves.find(s=>s.key===key);
 return shelf?shelf.ids.includes(p.category_id):oldMatch(p,key);
}
function render(){
 renderTools();
 if(!root||!catRoot||!loaded)return;
 reviewPurchases.hidden=!shopSettings.reviews_enabled;
 reviewPurchases.textContent=localText("Review a purchase","మీ కొనుగోలుపై సమీక్ష రాయండి","खरीद की समीक्षा लिखें");
 const legacy=getMenuGroups(catalog.products);
 const groups=(shelves.length||layout.hidden_ids?.length)?[legacy[0],...shelves.map(s=>({id:s.key,label:s.en,te:s.te,hi:s.hi}))]:legacy;
 const alias=shelves.find(s=>s.aliases.includes(selected)||(selected==="milk"&&s.key==="dairy"));
 if(alias)selected=alias.key;
 if(offers.length&&!wishlistOnly&&!recentOnly)groups.splice(1,0,{id:"combos",label:"Combos",te:"కాంబోలు",hi:"कॉम्बो"});
 if(harvestIds.size&&harvestDate===todayIndia()&&!wishlistOnly&&!recentOnly)groups.splice(1,0,{id:"harvest",label:"Today's Fresh Harvest",te:"ఈ రోజు తాజా పంట",hi:"आज की ताज़ा उपज"});
 const wasTab=catRoot.contains(document.activeElement);
 if(!groups.some(g=>g.id===selected))selected="all";
 catRoot.innerHTML=groups.map(g=>{
  const on=selected===g.id;
  return '<button type="button" class="farm-menu-pill '+(on?'selected':'')+'" data-filter="'+esc(g.id)+'" aria-pressed="'+on+'">'+esc(menuLabel(g,language))+'</button>';
 }).join("");
 const activeTab=catRoot.querySelector("[aria-pressed=true]");
 if(activeTab){
  if(wasTab)activeTab.focus({preventScroll:true});
  const rail=catRoot.parentElement,box=rail.getBoundingClientRect(),tab=activeTab.getBoundingClientRect();
  if(tab.left<box.left||tab.right>box.right)rail.scrollLeft+=tab.left-box.left-(box.width-tab.width)/2;
 }
 catRoot.querySelectorAll("[data-filter]").forEach(b=>b.addEventListener("click",()=>{
  selected=b.dataset.filter;
  if(selected==="all"){wishlistOnly=false;recentOnly=false;}
  render();
 }));
 const visible=catalog.products.filter(p=>p.active&&(selected==="harvest"?isHarvest(p):matchesMenu(p,selected))&&matchesSearch(p,searchQuery)&&(!wishlistOnly||wishlist.has(String(p.id)))&&(!recentOnly||recent.includes(String(p.id))));
 const sort=document.querySelector("#catalogSort")?.value||"default";
 const minPrice=p=>Math.min(Infinity,...catalog.variants.filter(v=>v.product_id===p.id&&packReady(v,p)).map(v=>Number(v.price)));
 if(sort==="name")visible.sort((a,b)=>productName(a).localeCompare(productName(b),language));
 if(sort==="priceDesc")visible.sort((a,b)=>{const x=minPrice(a),y=minPrice(b);return x===y?0:x===Infinity?1:y===Infinity?-1:y-x;});
 if(sort==="price")visible.sort((a,b)=>{const x=minPrice(a),y=minPrice(b);return x===y?0:x-y;});
 const readyProducts=new Set(catalog.variants.filter(v=>packReady(v,catalog.products.find(p=>p.id===v.product_id))).map(v=>v.product_id));
 if(!shelves.length&&orderingOpen&&sort==="default"&&!recentOnly)visible.sort((a,b)=>Number(readyProducts.has(b.id))-Number(readyProducts.has(a.id)));
 if(recentOnly&&sort==="default")visible.sort((a,b)=>recent.indexOf(String(a.id))-recent.indexOf(String(b.id)));
 const count=document.querySelector("#productCount");
 const search=searchQuery.trim().toLowerCase();
 const bundles=wishlistOnly||recentOnly||!["all","combos"].includes(selected)?[]:offers.filter(o=>!search||
  [o.label,o.telugu].some(x=>x?.toLowerCase().includes(search))||o.components.some(part=>{
   const prod=catalog.products.find(p=>p.id===catalog.variants.find(v=>v.id===part.variant_id)?.product_id);
   return prod&&matchesSearch(prod,search);
  }));
 comboCards(comboGrid,catalog,bundles,orderingOpen&&shopSettings.one_time_requests_enabled!==false,language,addCombo);
 if(count)count.textContent=visible.length+" "+localText(visible.length===1?"product":"products",visible.length===1?"ఉత్పత్తి":"ఉత్పత్తులు","उत्पाद")+
  (bundles.length?" · "+bundles.length+" "+localText(bundles.length===1?"combo":"combos",bundles.length===1?"కాంబో":"కాంబోలు","कॉम्बो"):"");
 const productCard=p=>{
  const category=catalog.categories.find(c=>c.id===p.category_id);
  const vs=catalog.variants.filter(v=>v.product_id===p.id&&packReady(v,p));
  const priced=vs.filter(v=>v.price!==null&&v.price!==undefined);
  const lowest=priced.length?Math.min(...priced.map(v=>Number(v.price))):null;
  const choices=vs.map(v=>'<option value="'+esc(v.id)+'">'+esc(v.size)+' · '+esc(money(v.price))+'</option>').join("");
  const dates=p.requires_preferred_date?offeredDates(p):[];
  const dateChooser=p.requires_preferred_date?'<label class="field preferred-date-label">Preferred date<select data-preferred-date="'+esc(p.id)+'" aria-label="'+fieldLabel(localText("Preferred date","కోరుకున్న తేదీ","पसंदीदा तारीख"),p)+'" '+(dates.length?'':'disabled')+'><option value="">'+(dates.length?'Choose a date':'Dates will be announced')+'</option>'+dates.map(d=>'<option value="'+esc(d.available_on)+'">'+esc(catalogueDate(d.available_on))+'</option>').join("")+'</select></label><small class="date-note">'+(dates.length?(orderingOpen?'Select your delivery date':'Owner-published dates · interest only'):'The owner has not published dates yet')+'</small>':'';
  const preorderNote=/\b(mutton|fish)\b/i.test(p.name_en||"")?'<small style="display:block;margin:8px 0;line-height:1.45;color:#375d41"><strong>Pre-order only (planned)</strong> · Default delivery days: Wednesday and Sunday, subject to owner confirmation. Scheduling is not yet open.</small>':'';
  const countryNote=/^country chicken$/i.test((p.name_en||"").trim())?'<small style="display:block;margin:8px 0;line-height:1.45;color:#375d41">Weight &amp; pricing: 1 kg live chicken typically yields around 750 g after cleaning. A full 1 kg of cleaned and cut country chicken costs more than 1 kg live chicken. Actual yield may vary. Cleaned-weight pack prices are confirmed separately.</small>':'';
  const sizes=catalog.variants.filter(v=>v.product_id===p.id&&v.available&&v.price>0).map(v=>v.size);
  const planned=sizes.length?'<small class="pack-preview">'+localText("Pack sizes","పరిమాణాలు","पैक के आकार")+'<br>'+esc(sizes.join(" · "))+'</small>':"";
  const possible=p.availability&&vs.some(v=>v.available&&v.price!==null);
  return '<article class="product" data-recent-id="'+esc(p.id)+'"><div class="visual">'+imageBlock(p,category)+'</div><div class="body"><span class="pill">'+(isHarvest(p)?esc(localText("Harvested today","ఈ రోజు పంట","आज की उपज"))+" · ":"")+esc(possible?w("availability"):w("unavailable"))+'</span><h3>'+esc(productName(p))+'</h3><span class="origin-label" data-no-translate data-origin="'+esc(p.id)+'"></span><button type="button" class="button outline small" data-wish="'+esc(p.id)+'" aria-pressed="'+wishlist.has(String(p.id))+'">'+esc(wishLabels()[wishlist.has(String(p.id))?1:0])+'</button><p class="te-name">'+esc(language==="te"?p.name_en:(p.name_te||""))+'</p><p class="summary'+(placeholderNotes.has((p.description||"").trim())?' placeholder-note':'')+'">'+esc(productDescription(p))+'</p>'+countryNote+preorderNote+(vs.length?dateChooser+'<label style="font-size:12px;color:#375d41">'+esc(w("sizes"))+'<select data-size="'+esc(p.id)+'" aria-label="'+fieldLabel(w("sizes"),p)+'" '+(!vs.length?"disabled":"")+'>'+ choices+'</select></label><div class="product-bottom"><span class="price">'+esc(lowest===null?w("pending"):localText("From ","ప్రారంభ ధర ","से ")+money(lowest))+'</span><button type="button" class="button small" data-add="'+esc(p.id)+'" '+(!vs.length||(p.requires_preferred_date&&!dates.length)?"disabled":"")+'>+ '+esc(w("add"))+'</button></div>':planned)+(shopSettings.stock_alerts_enabled?alertBlock(catalog,p,watches,language):"")+'</div></article>';
 };
 const heading=(entry,items)=>{
  const title=esc(menuLabel({label:entry.en,te:entry.te,hi:entry.hi},language));
  return `<section class="menu-shelf" id="shelf-${esc(entry.key)}" aria-labelledby="heading-${esc(entry.key)}">
   <div class="shelf-caption"><h2 data-no-translate id="heading-${esc(entry.key)}">${title}</h2>
   <span>${items.length} ${esc(localText(items.length===1?"item":"items","రకాలు","वस्तुएँ"))}</span>
   <a href="#products" aria-label="${esc(localText("Back to categories","వర్గాలకు తిరిగి","श्रेणियाँ"))}">↑</a></div>
   <div class="grid-products shelf-cards" data-size-group="${Math.min(4,items.length)}">${items.map(productCard).join("")}</div></section>`;
 };
 root.innerHTML=shelves.length?shelves.map(entry=>{
  const items=visible.filter(p=>entry.ids.includes(p.category_id));
  if(!items.length)return "";
  if(sort==="default"&&!recentOnly){
   const rank=new Map(entry.items.map((id,i)=>[id,i]));
   items.sort((a,b)=>rank.get(a.id)-rank.get(b.id));
  }
  return heading(entry,items);
 }).join(""):'<div class="grid-products">'+visible.map(productCard).join("")+'</div>';
 for(const info of root.querySelectorAll(".product .summary")){
  if(!info.textContent.trim()||info.classList.contains("placeholder-note"))continue;
  if(!window.matchMedia("(max-width:760px)").matches||info.textContent.length<36)continue;
  const toggle=document.createElement("button");toggle.type="button";toggle.className="info-toggle";
  const change=expanded=>{
   info.classList.toggle("short",!expanded);toggle.setAttribute("aria-expanded",String(expanded));
   toggle.textContent=expanded?localText("Less","తక్కువ","Less"):localText("More","మరిన్ని","More");
  };
  toggle.onclick=()=>change(info.classList.contains("short"));change(false);info.after(toggle);
 }
 bindGroceryCards(root,catalog,layout);
 paintOrigin();
 if(!visible.length&&!bundles.length){
  const message=wishlistOnly&&!wishlist.size?localText("Your wishlist is empty.","మీ ఇష్టాల జాబితా ఖాళీగా ఉంది.","आपकी पसंद की सूची खाली है।"):
   recentOnly&&!recent.length?localText("No recently viewed products.","ఇటీవల చూసిన ఉత్పత్తులు లేవు.","हाल में कोई उत्पाद नहीं देखा।"):
   localText("No matching products. Try another name or category.","సరిపోలే ఉత్పత్తులు లేవు. మరొక పేరుతో వెతకండి.","कोई उत्पाद नहीं मिला। दूसरा नाम या श्रेणी आज़माएँ।");
  root.innerHTML='<div class="panel no-products"><p>'+esc(message)+'</p><button type="button" class="button small" id="resetSearch">'+esc(wishLabels()[3])+'</button></div>';
  root.querySelector("#resetSearch").onclick=()=>{wishlistOnly=recentOnly=false;selected="all";searchInput.value=searchQuery="";render();searchInput.focus();};
 }
 if(shopSettings.reviews_public)bindRatings(root,language);
 bindAlerts(root,watches,language);
 hydrateProductPhotos();
 root.querySelectorAll("[data-recent-id]").forEach(card=>{card.addEventListener("click",()=>rememberProduct(card.dataset.recentId),true);card.addEventListener("change",()=>rememberProduct(card.dataset.recentId));});
 root.querySelectorAll("[data-wish]").forEach(button=>button.addEventListener("click",()=>{
  const id=button.dataset.wish;
  if(wishlist.has(id))wishlist.delete(id);else if(wishlist.size<500)wishlist.add(id);else{flash("Wishlist is full.");return;}
  try{localStorage.setItem(wishlistKey,JSON.stringify([...wishlist]));}catch{flash("Wishlist could not be saved on this device.");}
  if(wishlistOnly){render();wishlistToggle.focus({preventScroll:true});return;}
  button.setAttribute("aria-pressed",String(wishlist.has(id)));
  button.textContent=wishLabels()[wishlist.has(id)?1:0];
  wishlistToggle.textContent=wishLabels()[2]+" ("+wishlist.size+")";
 }));
 root.querySelectorAll("[data-add]").forEach(button=>button.addEventListener("click",()=>{
  const size=root.querySelector('[data-size="'+button.dataset.add+'"]');const id=size?.value;
  if(!id||!catalog.variants.some(v=>v.id===id))return;
  const product=catalog.products.find(p=>p.id===button.dataset.add);
  if(!packReady(catalog.variants.find(v=>v.id===id&&v.product_id===product?.id),product)){flash("This size is unavailable. Refresh the catalogue.");return;}
  if(basket.length>=100&&!basket.some(row=>row.variant_id===id)){flash("Select up to 100 different sizes.");return;}
  const preferredDate=product?.requires_preferred_date?root.querySelector('[data-preferred-date="'+button.dataset.add+'"]')?.value||null:null;
  if(product?.requires_preferred_date&&!offeredDates(product).some(d=>d.available_on===preferredDate)){
   flash(language==="te"?productName(product)+" కోసం యజమాని ప్రకటించిన తేదీల్లో ఒకటి ఎంచుకోండి.":"Select one of the owner-published preferred dates for "+product.name_en+".");return;
  }
  if(orderingOpen)try{
   saleItems(comboBasket,[...basket,{variant_id:id,quantity:1}]);
  }catch(e){flash(e.message);return;}
  const saved=basket.find(row=>row.variant_id===id);
  if(saved){saved.quantity=Math.min(1000,saved.quantity+1);saved.preferred_date=preferredDate;}
  else basket.push({variant_id:id,quantity:1,preferred_date:preferredDate});
  persist();renderBasket();flash(w("added"));
 }));
}
function addGroceryPacks(lines){
 const next=basket.map(r=>({...r}));
 for(const line of lines){
  const v=catalog.variants.find(x=>x.id===line.variant_id),p=catalog.products.find(x=>x.id===v?.product_id);
  if(!packReady(v,p)||p.requires_preferred_date)throw Error();
  const found=next.find(x=>x.variant_id===line.variant_id);
  if(found)found.quantity=Math.max(found.quantity,line.quantity);
  else next.push({variant_id:line.variant_id,quantity:line.quantity,preferred_date:null});
 }
 if(next.length>100)throw Error();
 if(orderingOpen)saleItems(comboBasket,next);
 localStorage.setItem(BASKET_KEY,JSON.stringify(next));basket=next;renderBasket();
}
function addOneBox(packs){
 if(!orderingOpen||shopSettings.one_time_requests_enabled===false)throw Error("One-time orders are paused.");
 const next=basket.map(r=>({...r}));
 for(const line of packs){
  const v=catalog.variants.find(x=>x.id===line.variant_id),p=catalog.products.find(x=>x.id===v?.product_id);
  if(!packReady(v,p)||p.requires_preferred_date)throw Error("A pack is unavailable. Refresh the catalogue.");
  const existing=next.find(r=>r.variant_id===v.id);
  if(existing){
   if(existing.quantity+line.quantity>1000)throw Error("Check the quantity in your basket.");
   existing.quantity+=line.quantity;
  }else next.push({variant_id:v.id,quantity:line.quantity,preferred_date:null});
 }
 saleItems(comboBasket,next);
 localStorage.setItem(BASKET_KEY,JSON.stringify(next));
 basket=next;renderBasket();
}
function saleItems(list=comboBasket,rows=basket){
 if(list.length+rows.length>100)throw Error("Choose up to 100 different sizes and combos.");
 if(list.length&&shopSettings.one_time_requests_enabled===false)throw Error("One-time orders are paused. Remove combos to choose a plan.");
 const items=list.map(line=>checkCombo(catalog,offers,line));
 checkStock(catalog,[...rows,...items.flatMap(item=>item.packs)]);
 return items;
}
function saveCombos(next){
 if(next.length)localStorage.setItem(comboKey,JSON.stringify(next));else localStorage.removeItem(comboKey);
 comboBasket=next;renderBasket();
}
function addCombo(line){
 const current=comboBasket.find(x=>x.combo_id===line.combo_id);
 if(current&&JSON.stringify(current.picks)!==JSON.stringify(line.picks))throw Error("Remove the existing combo in your basket to change the packs.");
 const next=current?comboBasket.map(x=>x===current?{...x,quantity:x.quantity+1}:x):[...comboBasket,line];
 saleItems(next);saveCombos(next);flash(w("added"));
}
function renderCombos(){
 comboBasket.forEach((line,i)=>{
  const row=document.createElement("div");row.className="item combo-row";
  try{
   const item=checkCombo(catalog,offers,line);
   const name=language==="te"?item.labelTe:item.label,detail=language==="te"?item.detailTe:item.detail;
   row.innerHTML='<span><b>'+esc(name)+'</b><br>'+esc(detail)+'<br>'+esc(money(item.total/100))+(item.saving?localText(" · Save "," · ఆదా "," · बचत ")+esc(money(item.saving/100)):'')+'</span><label>'+localText("Qty","సంఖ్య","मात्रा")+' <input type="number" min="1" step="1" max="'+offers.find(x=>x.id===line.combo_id).order_limit+'" value="'+line.quantity+'" aria-label="'+esc(language==="te"?name+" · సంఖ్య":"Quantity for "+name)+'"></label>';
   row.querySelector("input").onchange=e=>{
    const n=Number(e.target.value),next=comboBasket.map((x,j)=>j===i?{...x,quantity:n}:x);
    try{if(n>=line.quantity)saleItems(next);else checkCombo(catalog,offers,next[i]);saveCombos(next);}
    catch(error){e.target.value=line.quantity;flash(error.message);}
   };
  }catch{row.textContent="Unavailable combo · remove to continue";}
  const remove=document.createElement("button");remove.type="button";remove.className="button outline small";remove.textContent=w("remove");
  remove.onclick=()=>{try{saveCombos(comboBasket.filter((_,j)=>i!==j));}catch{flash("Could not save the change on this device.");}};
  row.append(remove);cartRoot.append(row);
 });
}
function showDeliveryEstimate(items){
 const hint=document.querySelector("#oneTimeOffer");
 if(!hint)return;
 hint.hidden=true;
 if(!orderingOpen||!items||(!basket.length&&!items.length)||shopSettings.delivery_fee==null)return;
 const dates=new Set(basket.map(row=>row.preferred_date).filter(Boolean));
 if(dates.size>1)return;
 const today=todayIndia(),day=[...dates][0]||(upcomingSlots(shopSettings,today).length?today:shiftDate(today,1));
 const subtotal=items.reduce((sum,item)=>sum+item.total,0)+basket.reduce((sum,row)=>sum+row.quantity*Math.round(100*Number(catalog.variants.find(v=>v.id===row.variant_id).price)),0);
 const {fee,remaining}=deliveryCharge("once",subtotal,Math.round(shopSettings.delivery_fee*100),shopSettings,day);
 const extras=orderExtras("once",shopSettings,day);
 if(language==="te"){
  const parts=["ఒకసారి ఆర్డర్ · "+catalogueDate(day),"ఉత్పత్తులు "+money(subtotal/100),fee?"డెలివరీ "+money(fee/100):"ఉచిత డెలివరీ"];
  if(extras.handling)parts.push("నిర్వహణ రుసుము "+money(extras.handling/100));
  if(extras.surge)parts.push("అధిక డిమాండ్ రుసుము "+money(extras.surge/100));
  if(shopSettings.donation_enabled)parts.push("చెకౌట్‌లో మీ ఇష్టానుసారం విరాళం ఇవ్వవచ్చు.");
  if(remaining)parts.push("ఉచిత డెలివరీకి మరో "+money(remaining/100)+" విలువైన ఉత్పత్తులను జోడించండి.");
  if(!dates.size&&!items.length)parts.push("ప్రీపెయిడ్ ప్లాన్‌లకు ఉదయం ఉచిత డెలివరీ ఉంటుంది.");
  hint.textContent=parts.join(" · ");
 }else hint.textContent="One-time order for "+readableDate(day)+" · Products "+money(subtotal/100)+" · "+(fee?"Delivery "+money(fee/100):"Free delivery")+
   (extras.handling?" · Handling "+money(extras.handling/100):"")+(extras.surge?" · High-demand surcharge "+money(extras.surge/100):"")+(shopSettings.donation_enabled?" · Optional contribution at checkout.":"")+
   (remaining?". Add "+money(remaining/100)+" more for free delivery.":"")+
   (dates.size||items.length?"":" Prepaid plans include free morning delivery.");
 hint.hidden=false;
}
function renderBasket(){
 if(!cartRoot)return;
 {
   const before=basket.length;
   basket=basket.filter(row=>{
     const v=catalog.variants.find(v=>v.id===row.variant_id);
     const p=catalog.products.find(p=>p.id===v?.product_id);
     return packReady(v,p)&&(!p.requires_preferred_date||offeredDates(p).some(d=>d.available_on===row.preferred_date));
   });
   if(before!==basket.length){persist();flash("Unavailable packs or dates were removed. Review the basket before submitting.");}
 }
 const count=basket.length+comboBasket.length;
 cartRoot.innerHTML=count?basket.map(row=>{
  const variant=catalog.variants.find(v=>v.id===row.variant_id);
  const product=catalog.products.find(p=>p.id===variant.product_id);
  return '<div class="item"><span><b>'+esc(productName(product||{name_en:"Product"}))+'</b><br>'+esc(variant.size)+' · '+esc(money(variant.price))+(row.preferred_date?localText(" · Preferred "," · కోరుకున్న తేదీ "," · पसंदीदा तारीख ")+esc(catalogueDate(row.preferred_date)):'')+'</span><label style="font-size:12px">'+localText("Qty","సంఖ్య","मात्रा")+' <input style="width:70px;margin-left:5px" type="number" min="1" max="1000" step="1" value="'+row.quantity+'" data-quantity="'+esc(row.variant_id)+'" aria-label="'+fieldLabel(localText("Quantity","సంఖ్య","मात्रा"),product)+'"></label><button type="button" class="button outline small" data-remove="'+esc(row.variant_id)+'">'+esc(w("remove"))+'</button></div>';
 }).join(""):'<p>'+esc(w("empty"))+'</p>';
 renderCombos();
 cartRoot.querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{basket=basket.filter(row=>row.variant_id!==b.dataset.remove);persist();renderBasket();}));
 cartRoot.querySelectorAll("[data-quantity]").forEach(input=>input.addEventListener("change",()=>{
  const n=Number(input.value);if(!Number.isInteger(n)||n<1||n>1000){input.value=String(basket.find(x=>x.variant_id===input.dataset.quantity)?.quantity||1);flash("Enter a whole quantity between 1 and 1000.");return;}
  const row=basket.find(x=>x.variant_id===input.dataset.quantity);if(!row)return;
  if(orderingOpen&&n>row.quantity)try{saleItems(comboBasket,basket.map(x=>x===row?{...x,quantity:n}:x));}
  catch(e){input.value=row.quantity;flash(e.message);return;}
  row.quantity=n;persist();renderBasket();
 }));
 let items=null;
 try{items=saleItems();}catch(e){
  const note=document.createElement("p");note.setAttribute("role","alert");note.textContent=e.message;cartRoot.append(note);
 }
 showDeliveryEstimate(items);
 const hint=document.querySelector("#basketHint");if(hint)hint.textContent=count?count+" "+(comboBasket.length?localText(count===1?"selection":"selections","ఎంపికలు","चयन"):w("items"))+(orderingOpen?localText(". Review your selections to request an order.",". ఆర్డర్ పంపే ముందు మీ ఎంపికలు సరిచూడండి.",". ऑर्डर भेजने से पहले अपनी पसंद जाँचें।"):localText(". No order or payment will be created.",". ఆర్డర్ లేదా చెల్లింపు జరగదు.",". ऑर्डर या भुगतान नहीं होगा।")):w("empty");
 if(registerLink){registerLink.textContent=w("register");registerLink.classList.toggle("hide",orderingOpen||shopSettings?.registration_open===false);}
 const checkout=document.querySelector("#checkoutSelected");const requestsPaused=shopSettings?.one_time_requests_enabled===false&&shopSettings?.subscription_requests_enabled===false;
 if(checkout)checkout.classList.toggle("hide",!orderingOpen||!count||!items||requestsPaused);
 if(orderingOpen){const mode=document.querySelector("#basketMode"),title=document.querySelector("#basketActionTitle"),desc=document.querySelector("#basketActionDescription"),advice=document.querySelector("#catalogueAdvice");if(mode)mode.textContent=requestsPaused?"New requests paused":"Order requests open · owner approval required";if(title)title.textContent=requestsPaused?"Selections saved":"Request an order";if(desc)desc.textContent=requestsPaused?"New one-time and subscription requests are temporarily paused. Your selections remain on this device.":"Review selected products, delivery details and the total. Wait for owner approval before making any payment.";if(advice)advice.textContent="Product photos are illustrative. Adding a product selects it for your order request; no payment is taken here.";}
}
const sortLabel=document.createElement("label");
sortLabel.textContent="Sort: ";
const sortControl=document.createElement("select");
sortControl.id="catalogSort";
sortControl.setAttribute("aria-label","Sort products");
for(const [value,label] of [["default","Default"],["name","Name A–Z"],["price","Price low to high"],["priceDesc","Price high to low"]]){const option=document.createElement("option");option.value=value;option.textContent=label;sortControl.append(option);}
sortLabel.append(sortControl);
document.querySelector(".farm-menu-meta")?.append(sortLabel);
sortControl.addEventListener("change",()=>{if(catalog.products.length)render();});
const wishlistToggle=document.createElement("button");
wishlistToggle.type="button";wishlistToggle.id="wishlistToggle";wishlistToggle.className="button outline small";
wishlistToggle.textContent=wishLabels()[2];wishlistToggle.setAttribute("aria-pressed","false");
catalogTools.append(wishlistToggle);
wishlistToggle.addEventListener("click",()=>{wishlistOnly=!wishlistOnly;recentOnly=false;if(wishlistOnly){selected="all";searchQuery="";const input=document.querySelector("#productSearch");if(input)input.value="";}render();});
const recentToggle=document.createElement("button");
recentToggle.type="button";recentToggle.id="recentToggle";recentToggle.className="button outline small";
catalogTools.append(recentToggle);
recentToggle.addEventListener("click",()=>{recentOnly=!recentOnly;wishlistOnly=false;if(recentOnly){selected="all";searchQuery="";const input=document.querySelector("#productSearch");if(input)input.value="";}render();});
const clearRecent=document.createElement("button");clearRecent.type="button";clearRecent.className="button outline small";clearRecent.textContent="Clear browsing history";
clearRecent.className="clear-recent";catalogTools.append(clearRecent);
clearRecent.addEventListener("click",()=>{recent=[];recentOnly=false;recentToggle.focus();try{localStorage.removeItem(recentKey);}catch{}render();});
const reviewPurchases=document.createElement("a");
reviewPurchases.className="button small outline";reviewPurchases.href="account.html#reviews";reviewPurchases.hidden=true;
catalogTools.append(reviewPurchases);
const searchInput=document.querySelector("#productSearch");
if(searchInput)searchInput.addEventListener("input",event=>{
 searchQuery=event.target.value||"";
 if(catalog.products.length)render();
});
async function init(){
 language=["en","te","hi"].includes(document.querySelector("#language")?.value)?document.querySelector("#language").value:"en";
 renderTools();

 try{
  const [products,settings,preferences]=await Promise.all([fetchCatalog(),readSettings().then(s=>{
   mountWhatsApp(document.querySelector("#farmChat"),s,readSettings);
   return s;
  }),readLayout(supabase).catch(()=>({}))]);
  layout=preferences;
  catalog=visibleCatalog(products,layout);
  shelves=groupedSections(catalog,layout).filter(s=>!s.hidden&&s.items.length);
  const hero=document.getElementById("home");
  const image=publishedCover(supabase,layout.cover);
  if(!image)hero.classList.add("cover-off");
  else if(layout.cover&&layout.cover!=="default"){
   const probe=new Image();
   probe.onload=()=>hero.style.setProperty("--farm-cover","url("+JSON.stringify(image)+")");
   probe.src=image;
  }
  if(layout.hidden_ids?.some(id=>id===1||id===2)&&!catalog.products.some(p=>[1,2].includes(p.category_id)))settings.extra_milk_enabled=false;
  shopSettings=settings;setPackaging(settings);showMaintenanceNotice(settings);orderingOpen=storeIsOpen(settings);
  [offers,watches]=await Promise.all([loadSaleData(catalog,settings),
    settings.stock_alerts_enabled?watchList().catch(()=>new Set()):new Set()]);
  if(layout.hidden_ids?.length)offers=offers.filter(o=>o.components.every(c=>catalog.variants.some(v=>v.id===c.variant_id)));
  if(orderingOpen)try{comboBasket=readCombos();}catch{flash("Saved combos could not be read. Clear damaged selections in the basket.");comboBasket=[{invalid:true}];}
  const pack=catalog.variants.find(v=>v.id===query.get("pack"));
  const target=catalog.products.find(p=>p.active&&p.id===pack?.product_id);
  if(target){searchInput.value=searchQuery=target.name_en;selected="all";}
  loaded=true;
  BASKET_KEY=orderingOpen?"dko_order_basket_v1":"dko_interest_v1";basket=readBasket();
  render();renderBasket();
  void startGroceries(catalog,layout,orderingOpen,addGroceryPacks);
  void loadOrigin();void syncHarvest();
  void showFamilies(catalog,settings,orderingOpen,addOneBox).catch(()=>{});
  // The rating summary must never delay shopping or reset a selected pack.
  if(settings.reviews_public)void loadRatings().then(()=>bindRatings(root,language)).catch(()=>{});
  if(target){const sel=root.querySelector('[data-size="'+target.id+'"]');if(sel&&[...sel.options].some(x=>x.value===pack.id))sel.value=pack.id;}
  const offer=document.querySelector("#offers .panel p");if(offer&&settings.offer_text)offer.textContent=settings.offer_text;
  const contact=document.querySelector("#contact .panel p:nth-of-type(2)");if(contact&&(settings.phone||settings.email))contact.textContent=[settings.phone,settings.email].filter(Boolean).join(" · ");
  const notice=document.querySelector(".notice");if(notice)notice.innerHTML=orderingOpen?"<strong>ORDER REQUESTS OPEN:</strong> Request an order and wait for owner approval before paying.":"<strong>PRE-LAUNCH:</strong> Browse products and register your interest. Online orders and payment are not yet available.";
  pageMode();
 }catch(e){
  console.error("Live catalogue unavailable",e);
  if(root){
   root.innerHTML='<div class="panel no-products" role="alert">Live product catalogue is temporarily unavailable. <button type="button" class="button small">Try again</button></div>';
   root.querySelector("button").onclick=()=>location.reload();
  }
  if(catRoot)catRoot.innerHTML='<p>Categories are temporarily unavailable.</p>';
  if(cartRoot)cartRoot.innerHTML='<p>Interest list unavailable until catalogue loads.</p>';
 }
}
window.addEventListener("farm:language",event=>{
  language=["en","te","hi"].includes(event.detail?.lang)?event.detail.lang:"en";
  if(!loaded){renderTools();return;}
  redrawCatalogue();refreshGroceryLanguage();
});
function redrawCatalogue(){
  const controls=()=>root.querySelectorAll("[data-size],[data-preferred-date],.stock-watch select");
  const controlKey=s=>s.dataset.size?"size:"+s.dataset.size:s.dataset.preferredDate?"date:"+s.dataset.preferredDate:"alert:"+s.closest("[data-recent-id]")?.dataset.recentId;
  const saved=new Map([...controls()].map(s=>[controlKey(s),s.value]));
  const picked=new Map([...comboGrid.querySelectorAll("[data-offer]")].map(card=>[card.dataset.offer,new Set([...card.querySelectorAll("input:checked")].map(i=>i.value))]));
  render();renderBasket();pageMode();
  for(const s of controls()){
   const value=saved.get(controlKey(s));
   if([...s.options].some(o=>o.value===value&&!o.disabled)){
    s.value=value;if(s.closest(".stock-watch"))s.onchange?.();
   }
  }
  for(const card of comboGrid.querySelectorAll("[data-offer]")){
   const selected=picked.get(card.dataset.offer);if(!selected)continue;
   for(const input of card.querySelectorAll('input[type="checkbox"]'))input.checked=!input.disabled&&selected.has(input.value);
   card.dispatchEvent(new Event("change"));
  }
}
init();

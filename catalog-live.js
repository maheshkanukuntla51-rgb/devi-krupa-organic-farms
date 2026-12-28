import {deliveryCharge,morningWindow,upcomingSlots,shiftDate,orderExtras} from "./plan-billing.js?v=20261228c";
import {esc,money,fetchCatalog,readSettings,showMaintenanceNotice,todayIndia,readableDate} from "./farm-core.js";
import {villageArt} from "./farm-art.js";
import {villagePhoto} from "./village-photos.js";
import {getMenuGroups,menuLabel,matchesMenu,matchesSearch} from "./farm-menu.js";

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
let catalog={categories:[],products:[],variants:[],dates:[]},selected="all",searchQuery="",basket=[],language="en",orderingOpen=false;
const words={
en:{sizes:"Choose a size",add:"Add to interest list",added:"Added to interest list",pending:"Price coming soon",unavailable:"Pre-launch catalogue",availability:"Subject to confirmation",empty:"Your interest list is empty. Choose a product above to begin.",register:"Continue to registration →",items:"selected size(s)",remove:"Remove"},
te:{sizes:"పరిమాణాన్ని ఎంచుకోండి",add:"ఆసక్తి జాబితాకు జోడించు",added:"ఆసక్తి జాబితాకు జోడించబడింది",pending:"ధర త్వరలో",unavailable:"ప్రారంభానికి ముందు జాబితా",availability:"నిర్ధారణకు లోబడి",empty:"మీ జాబితా ఖాళీగా ఉంది. పైన ఉత్పత్తిని ఎంచుకోండి.",register:"నమోదుకు కొనసాగండి →",items:"ఎంచుకున్న పరిమాణాలు",remove:"తొలగించు"},
hi:{sizes:"आकार चुनें",add:"रुचि सूची में जोड़ें",added:"रुचि सूची में जोड़ा गया",pending:"कीमत जल्द आएगी",unavailable:"लॉन्च से पहले की सूची",availability:"पुष्टि के अधीन",empty:"आपकी रुचि सूची खाली है। ऊपर से कोई उत्पाद चुनें।",register:"पंजीकरण जारी रखें →",items:"चुने हुए आकार",remove:"हटाएं"}
};
function w(k){return (orderingOpen&&saleWords[language]?.[k])||words[language]?.[k]||words.en[k];}
function packReady(v,p) {
  return !!(p?.active && (!orderingOpen || p.availability) && v?.available && Number(v.price)>0 &&
    (!p.requires_preferred_date || offeredDates(p).length));
}
function pageMode() {
  if(!shopSettings)return;
  const set=(q,t)=>{const el=document.querySelector(q);if(el)el.textContent=t;};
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
  set('[data-lang="how"]',"How to order");
  const steps=[["1. Fill your basket","Choose products, pack sizes and quantities."],["2. Request your order","Choose a time for one delivery or get free morning delivery with a prepaid plan. Wait for farm approval."],["3. Pay and track delivery","Pay using the details in My Account. Submit your receipt and follow delivery after verification."]];
  document.querySelectorAll(".steps .step").forEach((step,i)=>{if(steps[i]){step.querySelector("h3").textContent=steps[i][0];step.querySelector("p").textContent=steps[i][1];}});
  set(".wide-cta h2","Ready to request an order?");
  set(".wide-cta p","Choose one delivery or a prepaid morning plan.");
  set("#cart .eyebrow","YOUR SELECTIONS");
  set("#cart .panel p","Select available packs from the catalogue. Your basket is saved on this device.");
  set("#account .panel p","Review order requests, payment details, receipts and delivery progress.");
  set("#contact .panel:last-child p","Prepaid plans include morning delivery from "+morningWindow(shopSettings)+" IST. One-time orders have "+(shopSettings.delivery_slot_minutes||60)+"-minute slots. "+(shopSettings.delivery_fee_enabled===false?"Standard delivery fee is paused.":"Standard delivery fee: "+money(shopSettings.delivery_fee)+".")+" Review your final charges at checkout.");
  set(".footergrid>div:last-child p","Photos are illustrative. Organic is the business name. No government organic certification is claimed.");
  set("footer .container:last-child","© 2026 Devi Krupa Organic Farms · Mancherial, Telangana");
  set(".trust span:nth-child(3)","🚚 Scheduled delivery");
  if(!shopSettings.offer_text){document.querySelectorAll('#offers,a[href="#offers"]').forEach(e=>e.classList.add("hide"));}
  else set("#offers .pill","Current offer");
}
function productDescription(p){
 const d=(p.description||"").trim();
 if(!orderingOpen)return d||"Product details and availability will be confirmed before launch.";
 if(d==="Illustrative product picture. Size, price and stock are subject to confirmation at launch."||d==="Product details and availability will be confirmed before launch.")return "";
 if(d==="Live chicken. Choose an owner-published preferred date. This is a pre-launch interest enquiry only.")return "Choose a published delivery date.";
 return d;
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
function productName(p){return language==="te"&&p.name_te?p.name_te:p.name_en;}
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
  ' alt="'+esc(p.name_en)+'" title="'+esc(p.name_en)+'">';
}
function hydrateProductPhotos(){
 root?.querySelectorAll('img[data-photo-product]').forEach(img=>{
  const name=img.dataset.photoProduct;
  const individual=villagePhoto(name);
  let triedIndividual=img.dataset.ownerPhoto!=="true";
  const fallback=()=>{
   if(!img.isConnected)return;
   if(!triedIndividual&&individual){triedIndividual=true;img.src=individual;}
   else{img.removeEventListener("error",fallback);img.src=villageArt(name);}
  };
  img.addEventListener("error",fallback);
  if(img.complete&&!img.naturalWidth)fallback();
 });
}
function flash(text){const el=document.querySelector("#toast");if(!el)return;el.textContent=text;el.classList.remove("hide");setTimeout(()=>el.classList.add("hide"),3200);}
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
function updateRecentLabel(){const b=document.querySelector("#recentToggle");if(b){b.textContent=(language==="te"?(recentOnly?"అన్ని ఉత్పత్తులు":"ఇటీవల చూసినవి"):language==="hi"?(recentOnly?"सभी उत्पाद":"हाल में देखे गए"):(recentOnly?"Show all products":"Recently viewed"))+" ("+recent.length+")";b.setAttribute("aria-pressed",String(recentOnly));}}

const wishWords={en:["Save to wishlist","Remove from wishlist","Show saved products","Show all products"],te:["ఇష్టాల జాబితాలో చేర్చండి","ఇష్టాల జాబితా నుండి తొలగించండి","సేవ్ చేసిన ఉత్పత్తులు","అన్ని ఉత్పత్తులు"],hi:["पसंद की सूची में जोड़ें","पसंद की सूची से हटाएँ","सहेजे गए उत्पाद","सभी उत्पाद"]};
function wishLabels(){return wishWords[language]||wishWords.en;}
function render(){
 if(!root||!catRoot)return;
 const groups=getMenuGroups(catalog.products);
 if(!groups.some(g=>g.id===selected))selected="all";
 catRoot.innerHTML=groups.map(g=>{
  const on=selected===g.id;
  return '<button type="button" class="farm-menu-pill '+(on?'selected':'')+'" data-filter="'+esc(g.id)+'" aria-pressed="'+on+'">'+esc(menuLabel(g,language))+'</button>';
 }).join("");
 catRoot.querySelectorAll("[data-filter]").forEach(b=>b.addEventListener("click",()=>{
  selected=b.dataset.filter;
  render();
 }));
 const visible=catalog.products.filter(p=>p.active&&matchesMenu(p,selected)&&matchesSearch(p,searchQuery)&&(!wishlistOnly||wishlist.has(String(p.id)))&&(!recentOnly||recent.includes(String(p.id))));
 const wishToggle=document.querySelector("#wishlistToggle");
 if(wishToggle){wishToggle.textContent=wishLabels()[wishlistOnly?3:2]+" ("+wishlist.size+")";wishToggle.setAttribute("aria-pressed",String(wishlistOnly));}
 const labels=language==="te"?["క్రమం","సాధారణం","పేరు","తక్కువ ధర నుండి ఎక్కువ ధర","ఎక్కువ ధర నుండి తక్కువ ధర","ఇటీవల చూసినవి","అన్ని ఉత్పత్తులు","చరిత్ర తొలగించండి"]:language==="hi"?["क्रम","सामान्य","नाम","कम से अधिक कीमत","अधिक से कम कीमत","हाल में देखे गए","सभी उत्पाद","इतिहास मिटाएँ"]:["Sort","Default","Name A–Z","Price low to high","Price high to low","Recently viewed","Show all products","Clear browsing history"];
 sortLabel.firstChild.textContent=labels[0]+": ";sortControl.setAttribute("aria-label",labels[0]);Array.from(sortControl.options).forEach((o,i)=>o.textContent=labels[i+1]);clearRecent.textContent=labels[7];
 const sort=document.querySelector("#catalogSort")?.value||"default";
 const minPrice=p=>Math.min(Infinity,...catalog.variants.filter(v=>v.product_id===p.id&&packReady(v,p)).map(v=>Number(v.price)));
 if(sort==="name")visible.sort((a,b)=>productName(a).localeCompare(productName(b),language));
 if(sort==="priceDesc")visible.sort((a,b)=>{const x=minPrice(a),y=minPrice(b);return x===y?0:x===Infinity?1:y===Infinity?-1:y-x;});
 if(sort==="price")visible.sort((a,b)=>{const x=minPrice(a),y=minPrice(b);return x===y?0:x-y;});
 const readyProducts=new Set(catalog.variants.filter(v=>packReady(v,catalog.products.find(p=>p.id===v.product_id))).map(v=>v.product_id));
 if(orderingOpen&&sort==="default"&&!recentOnly)visible.sort((a,b)=>Number(readyProducts.has(b.id))-Number(readyProducts.has(a.id)));
 if(recentOnly&&sort==="default")visible.sort((a,b)=>recent.indexOf(String(a.id))-recent.indexOf(String(b.id)));
 updateRecentLabel();
 const count=document.querySelector("#productCount");
 if(count)count.textContent=visible.length+" "+(visible.length===1?"product":"products")+(searchQuery.trim()?" found":"");
 root.innerHTML=visible.map(p=>{
  const category=catalog.categories.find(c=>c.id===p.category_id);
  const vs=catalog.variants.filter(v=>v.product_id===p.id&&packReady(v,p));
  const priced=vs.filter(v=>v.price!==null&&v.price!==undefined);
  const lowest=priced.length?Math.min(...priced.map(v=>Number(v.price))):null;
  const choices=vs.map(v=>'<option value="'+esc(v.id)+'">'+esc(v.size)+' · '+esc(money(v.price))+'</option>').join("");
  const dates=p.requires_preferred_date?offeredDates(p):[];
  const dateChooser=p.requires_preferred_date?'<label class="field preferred-date-label">Preferred date<select data-preferred-date="'+esc(p.id)+'" aria-label="Preferred date for '+esc(productName(p))+'" '+(dates.length?'':'disabled')+'><option value="">'+(dates.length?'Choose a date':'Dates will be announced')+'</option>'+dates.map(d=>'<option value="'+esc(d.available_on)+'">'+esc(readableDate(d.available_on))+'</option>').join("")+'</select></label><small class="date-note">'+(dates.length?(orderingOpen?'Select your delivery date':'Owner-published dates · interest only'):'The owner has not published dates yet')+'</small>':'';
  const preorderNote=/\b(mutton|fish)\b/i.test(p.name_en||"")?'<small style="display:block;margin:8px 0;line-height:1.45;color:#375d41"><strong>Pre-order only (planned)</strong> · Default delivery days: Wednesday and Sunday, subject to owner confirmation. Scheduling is not yet open.</small>':'';
  const countryNote=/^country chicken$/i.test((p.name_en||"").trim())?'<small style="display:block;margin:8px 0;line-height:1.45;color:#375d41">Weight &amp; pricing: 1 kg live chicken typically yields around 750 g after cleaning. A full 1 kg of cleaned and cut country chicken costs more than 1 kg live chicken. Actual yield may vary. Cleaned-weight pack prices are confirmed separately.</small>':'';
  const possible=p.availability&&vs.some(v=>v.available&&v.price!==null);
  return '<article class="product" data-recent-id="'+esc(p.id)+'"><div class="visual">'+imageBlock(p,category)+'</div><div class="body"><span class="pill">'+esc(possible?w("availability"):w("unavailable"))+'</span><h3>'+esc(productName(p))+'</h3><button type="button" class="button outline small" data-wish="'+esc(p.id)+'" aria-pressed="'+wishlist.has(String(p.id))+'">'+esc(wishLabels()[wishlist.has(String(p.id))?1:0])+'</button><p class="te-name">'+esc(language==="te"?p.name_en:(p.name_te||""))+'</p><p class="summary">'+esc(productDescription(p))+'</p>'+countryNote+preorderNote+(vs.length?dateChooser+'<label style="font-size:12px;color:#375d41">'+esc(w("sizes"))+'<select data-size="'+esc(p.id)+'" aria-label="'+esc(w("sizes"))+' for '+esc(productName(p))+'" '+(!vs.length?"disabled":"")+'>'+ choices+'</select></label><div class="product-bottom"><span class="price">'+esc(lowest===null?w("pending"):"From "+money(lowest))+'</span><button type="button" class="button small" data-add="'+esc(p.id)+'" '+(!vs.length||(p.requires_preferred_date&&!dates.length)?"disabled":"")+'>+ '+esc(w("add"))+'</button></div>':'')+'</div></article>';
 }).join("")||'<div class="panel" role="status">No products match this filter. Choose another category or clear your search.</div>';
 hydrateProductPhotos();
 root.querySelectorAll("[data-recent-id]").forEach(card=>{card.addEventListener("click",()=>rememberProduct(card.dataset.recentId),true);card.addEventListener("change",()=>rememberProduct(card.dataset.recentId));});
 root.querySelectorAll("[data-wish]").forEach(button=>button.addEventListener("click",()=>{
  const id=button.dataset.wish;
  if(wishlist.has(id))wishlist.delete(id);else if(wishlist.size<500)wishlist.add(id);else{flash("Wishlist is full.");return;}
  try{localStorage.setItem(wishlistKey,JSON.stringify([...wishlist]));}catch{flash("Wishlist could not be saved on this device.");}
  render();
  [...root.querySelectorAll("[data-wish]")].find(b=>b.dataset.wish===id)?.focus();
 }));
 root.querySelectorAll("[data-add]").forEach(button=>button.addEventListener("click",()=>{
  const size=root.querySelector('[data-size="'+button.dataset.add+'"]');const id=size?.value;
  if(!id||!catalog.variants.some(v=>v.id===id))return;
  const product=catalog.products.find(p=>p.id===button.dataset.add);
  if(!packReady(catalog.variants.find(v=>v.id===id&&v.product_id===product?.id),product)){flash("This size is unavailable. Refresh the catalogue.");return;}
  if(basket.length>=100&&!basket.some(row=>row.variant_id===id)){flash("Select up to 100 different sizes.");return;}
  const preferredDate=product?.requires_preferred_date?root.querySelector('[data-preferred-date="'+button.dataset.add+'"]')?.value||null:null;
  if(product?.requires_preferred_date&&!offeredDates(product).some(d=>d.available_on===preferredDate)){
   flash("Select one of the owner-published preferred dates for "+product.name_en+".");return;
  }
  const saved=basket.find(row=>row.variant_id===id);
  if(saved){saved.quantity=Math.min(1000,saved.quantity+1);saved.preferred_date=preferredDate;}
  else basket.push({variant_id:id,quantity:1,preferred_date:preferredDate});
  persist();renderBasket();flash(w("added"));
 }));
}
function showDeliveryEstimate(){
 const hint=document.querySelector("#oneTimeOffer");
 if(!hint)return;
 hint.hidden=true;
 if(!orderingOpen||!basket.length||shopSettings.delivery_fee==null)return;
 const dates=new Set(basket.map(row=>row.preferred_date).filter(Boolean));
 if(dates.size>1)return;
 const today=todayIndia(),day=[...dates][0]||(upcomingSlots(shopSettings,today).length?today:shiftDate(today,1));
 const subtotal=basket.reduce((sum,row)=>sum+row.quantity*Math.round(100*Number(catalog.variants.find(v=>v.id===row.variant_id).price)),0);
 const {fee,remaining}=deliveryCharge("once",subtotal,Math.round(shopSettings.delivery_fee*100),shopSettings,day);
 const extras=orderExtras("once",shopSettings,day);
 hint.textContent="One-time order for "+readableDate(day)+" · Products "+money(subtotal/100)+" · "+(fee?"Delivery "+money(fee/100):"Free delivery")+
   (extras.handling?" · Handling "+money(extras.handling/100):"")+(extras.surge?" · High-demand surcharge "+money(extras.surge/100):"")+(shopSettings.donation_enabled?" · Optional contribution at checkout.":"")+
   (remaining?". Add "+money(remaining/100)+" more for free delivery.":"")+
   (dates.size?"":" Prepaid plans include free morning delivery.");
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
 cartRoot.innerHTML=basket.length?basket.map(row=>{
  const variant=catalog.variants.find(v=>v.id===row.variant_id);
  const product=catalog.products.find(p=>p.id===variant.product_id);
  return '<div class="item"><span><b>'+esc(productName(product||{name_en:"Product"}))+'</b><br>'+esc(variant.size)+' · '+esc(money(variant.price))+(row.preferred_date?' · Preferred '+esc(readableDate(row.preferred_date)):'')+'</span><label style="font-size:12px">Qty <input style="width:70px;margin-left:5px" type="number" min="1" max="1000" step="1" value="'+row.quantity+'" data-quantity="'+esc(row.variant_id)+'" aria-label="Quantity for '+esc(productName(product||{name_en:"Product"}))+'"></label><button type="button" class="button outline small" data-remove="'+esc(row.variant_id)+'">'+esc(w("remove"))+'</button></div>';
 }).join(""):'<p>'+esc(w("empty"))+'</p>';
 cartRoot.querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{basket=basket.filter(row=>row.variant_id!==b.dataset.remove);persist();renderBasket();}));
 cartRoot.querySelectorAll("[data-quantity]").forEach(input=>input.addEventListener("change",()=>{
  const n=Number(input.value);if(!Number.isInteger(n)||n<1||n>1000){input.value=String(basket.find(x=>x.variant_id===input.dataset.quantity)?.quantity||1);flash("Enter a whole quantity between 1 and 1000.");return;}
  const row=basket.find(x=>x.variant_id===input.dataset.quantity);if(row)row.quantity=n;persist();showDeliveryEstimate();
 }));
 showDeliveryEstimate();
 const hint=document.querySelector("#basketHint");if(hint)hint.textContent=basket.length?basket.length+" "+w("items")+(orderingOpen?". Review your selections to request an order.":". No order or payment will be created."):w("empty");
 if(registerLink){registerLink.textContent=w("register");registerLink.classList.toggle("hide",orderingOpen||shopSettings?.registration_open===false);}
 const checkout=document.querySelector("#checkoutSelected");const requestsPaused=shopSettings?.one_time_requests_enabled===false&&shopSettings?.subscription_requests_enabled===false;
 if(checkout)checkout.classList.toggle("hide",!orderingOpen||!basket.length||requestsPaused);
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
(root?.parentElement)?.insertBefore(wishlistToggle,root);
wishlistToggle.addEventListener("click",()=>{wishlistOnly=!wishlistOnly;recentOnly=false;if(wishlistOnly){selected="all";searchQuery="";const input=document.querySelector("#productSearch");if(input)input.value="";}render();});
const recentToggle=document.createElement("button");
recentToggle.type="button";recentToggle.id="recentToggle";recentToggle.className="button outline small";
(root?.parentElement)?.insertBefore(recentToggle,root);
recentToggle.addEventListener("click",()=>{recentOnly=!recentOnly;wishlistOnly=false;if(recentOnly){selected="all";searchQuery="";const input=document.querySelector("#productSearch");if(input)input.value="";}render();});
const clearRecent=document.createElement("button");clearRecent.type="button";clearRecent.className="button outline small";clearRecent.textContent="Clear browsing history";
(root?.parentElement)?.insertBefore(clearRecent,root);
clearRecent.addEventListener("click",()=>{recent=[];try{localStorage.removeItem(recentKey);}catch{}render();});
updateRecentLabel();
const searchInput=document.querySelector("#productSearch");
if(searchInput)searchInput.addEventListener("input",event=>{
 searchQuery=event.target.value||"";
 if(catalog.products.length)render();
});
async function init(){
 language=["en","te","hi"].includes(document.querySelector("#language")?.value)?document.querySelector("#language").value:"en";

 try{
  catalog=await fetchCatalog();
  const settings=await readSettings();shopSettings=settings;showMaintenanceNotice(settings);orderingOpen=storeIsOpen(settings);
  BASKET_KEY=orderingOpen?"dko_order_basket_v1":"dko_interest_v1";basket=readBasket();
  render();renderBasket();
  const offer=document.querySelector("#offers .panel p");if(offer&&settings.offer_text)offer.textContent=settings.offer_text;
  const hero=document.querySelector("[data-lang=hero]");if(hero&&settings.tagline&&language==="en")hero.textContent=settings.tagline;
  const contact=document.querySelector("#contact .panel p:nth-of-type(2)");if(contact&&(settings.phone||settings.email))contact.textContent=[settings.phone,settings.email].filter(Boolean).join(" · ");
  const notice=document.querySelector(".notice");if(notice)notice.innerHTML=orderingOpen?"<strong>ORDER REQUESTS OPEN:</strong> Request an order and wait for owner approval before paying.":"<strong>PRE-LAUNCH:</strong> Browse products and register your interest. Online orders and payment are not yet available.";
  pageMode();
 }catch(e){
  console.error("Live catalogue unavailable",e);
  if(root)root.innerHTML='<div class="panel" role="alert">Live product catalogue is temporarily unavailable. Please try again later.</div>';
  if(catRoot)catRoot.innerHTML='<p>Categories are temporarily unavailable.</p>';
  if(cartRoot)cartRoot.innerHTML='<p>Interest list unavailable until catalogue loads.</p>';
 }
 window.addEventListener("farm:language",event=>{language=["en","te","hi"].includes(event.detail?.lang)?event.detail.lang:"en";if(catalog.products.length){render();renderBasket();pageMode();}});
}
init();

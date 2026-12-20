import {esc,money,fetchCatalog,readSettings,todayIndia,readableDate} from "./farm-core.js";
import {villageArt} from "./farm-art.js";
import {villagePhoto} from "./village-photos.js";
import {getMenuGroups,menuLabel,matchesMenu,matchesSearch} from "./farm-menu.js";

const BASKET_KEY="dko_interest_v1";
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
function w(k){return (words[language]||words.en)[k]||words.en[k];}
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
 const visible=catalog.products.filter(p=>p.active&&matchesMenu(p,selected)&&matchesSearch(p,searchQuery));
 const count=document.querySelector("#productCount");
 if(count)count.textContent=visible.length+" "+(visible.length===1?"product":"products")+(searchQuery.trim()?" found":"");
 root.innerHTML=visible.map(p=>{
  const category=catalog.categories.find(c=>c.id===p.category_id);
  const vs=catalog.variants.filter(v=>v.product_id===p.id);
  const priced=vs.filter(v=>v.price!==null&&v.price!==undefined);
  const lowest=priced.length?Math.min(...priced.map(v=>Number(v.price))):null;
  const choices=vs.map(v=>'<option value="'+esc(v.id)+'">'+esc(v.size)+' · '+esc(money(v.price))+'</option>').join("");
  const dates=p.requires_preferred_date?offeredDates(p):[];
  const dateChooser=p.requires_preferred_date?'<label class="field preferred-date-label">Preferred date<select data-preferred-date="'+esc(p.id)+'" aria-label="Preferred date for '+esc(productName(p))+'" '+(dates.length?'':'disabled')+'><option value="">'+(dates.length?'Choose a date':'Dates will be announced')+'</option>'+dates.map(d=>'<option value="'+esc(d.available_on)+'">'+esc(readableDate(d.available_on))+'</option>').join("")+'</select></label><small class="date-note">'+(dates.length?'Owner-published dates · interest only':'The owner has not published dates yet')+'</small>':'';
  const possible=p.availability&&vs.some(v=>v.available&&v.price!==null);
  return '<article class="product"><div class="visual">'+imageBlock(p,category)+'</div><div class="body"><span class="pill">'+esc(possible?w("availability"):w("unavailable"))+'</span><h3>'+esc(productName(p))+'</h3><p class="te-name">'+esc(language==="te"?p.name_en:(p.name_te||""))+'</p><p class="summary">'+esc(p.description||"Product details and availability will be confirmed before launch.")+'</p>'+dateChooser+'<label style="font-size:12px;color:#375d41">'+esc(w("sizes"))+'<select data-size="'+esc(p.id)+'" aria-label="'+esc(w("sizes"))+' for '+esc(productName(p))+'" '+(!vs.length?"disabled":"")+'>'+ (choices||'<option>Sizes coming soon</option>')+'</select></label><div class="product-bottom"><span class="price">'+esc(lowest===null?w("pending"):"From "+money(lowest))+'</span><button type="button" class="button small" data-add="'+esc(p.id)+'" '+(!vs.length||(p.requires_preferred_date&&!dates.length)?"disabled":"")+'>+ '+esc(w("add"))+'</button></div></div></article>';
 }).join("")||'<div class="panel" role="status">No products match this filter. Choose another category or clear your search.</div>';
 hydrateProductPhotos();
 root.querySelectorAll("[data-add]").forEach(button=>button.addEventListener("click",()=>{
  const size=root.querySelector('[data-size="'+button.dataset.add+'"]');const id=size?.value;
  if(!id||!catalog.variants.some(v=>v.id===id))return;
  const product=catalog.products.find(p=>p.id===button.dataset.add);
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
function renderBasket(){
 if(!cartRoot)return;
 basket=basket.filter(row=>catalog.variants.some(v=>v.id===row.variant_id));
 cartRoot.innerHTML=basket.length?basket.map(row=>{
  const variant=catalog.variants.find(v=>v.id===row.variant_id);
  const product=catalog.products.find(p=>p.id===variant.product_id);
  return '<div class="item"><span><b>'+esc(productName(product||{name_en:"Product"}))+'</b><br>'+esc(variant.size)+' · '+esc(money(variant.price))+(row.preferred_date?' · Preferred '+esc(readableDate(row.preferred_date)):'')+'</span><label style="font-size:12px">Qty <input style="width:70px;margin-left:5px" type="number" min="1" max="1000" step="1" value="'+row.quantity+'" data-quantity="'+esc(row.variant_id)+'" aria-label="Quantity for '+esc(productName(product||{name_en:"Product"}))+'"></label><button type="button" class="button outline small" data-remove="'+esc(row.variant_id)+'">'+esc(w("remove"))+'</button></div>';
 }).join(""):'<p>'+esc(w("empty"))+'</p>';
 cartRoot.querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{basket=basket.filter(row=>row.variant_id!==b.dataset.remove);persist();renderBasket();}));
 cartRoot.querySelectorAll("[data-quantity]").forEach(input=>input.addEventListener("change",()=>{
  const n=Number(input.value);if(!Number.isInteger(n)||n<1||n>1000){input.value=String(basket.find(x=>x.variant_id===input.dataset.quantity)?.quantity||1);flash("Enter a whole quantity between 1 and 1000.");return;}
  const row=basket.find(x=>x.variant_id===input.dataset.quantity);if(row)row.quantity=n;persist();
 }));
 const hint=document.querySelector("#basketHint");if(hint)hint.textContent=basket.length?basket.length+" "+w("items")+(orderingOpen?". Review your selections to request an order.":". No order or payment will be created."):w("empty");
 if(registerLink){registerLink.textContent=w("register");registerLink.classList.toggle("hide",orderingOpen);}
 const checkout=document.querySelector("#checkoutSelected");if(checkout)checkout.classList.toggle("hide",!orderingOpen||!basket.length);
 if(orderingOpen){const mode=document.querySelector("#basketMode"),title=document.querySelector("#basketActionTitle"),desc=document.querySelector("#basketActionDescription"),advice=document.querySelector("#catalogueAdvice");if(mode)mode.textContent="Order requests open · owner approval required";if(title)title.textContent="Request an order";if(desc)desc.textContent="Review selected products, delivery details and the total. Wait for owner approval before making any payment.";if(advice)advice.textContent="Product photos are illustrative. Adding a product selects it for your order request; no payment is taken here.";}
}
const searchInput=document.querySelector("#productSearch");
if(searchInput)searchInput.addEventListener("input",event=>{
 searchQuery=event.target.value||"";
 if(catalog.products.length)render();
});
async function init(){
 language=["en","te","hi"].includes(document.querySelector("#language")?.value)?document.querySelector("#language").value:"en";
 basket=readBasket();
 try{
  catalog=await fetchCatalog();
  const settings=await readSettings();orderingOpen=!!settings.ordering_open;
  render();renderBasket();
  const offer=document.querySelector("#offers .panel p");if(offer&&settings.offer_text)offer.textContent=settings.offer_text;
  const hero=document.querySelector("[data-lang=hero]");if(hero&&settings.tagline&&language==="en")hero.textContent=settings.tagline;
  const contact=document.querySelector("#contact .panel p:nth-of-type(2)");if(contact&&(settings.phone||settings.email))contact.textContent=[settings.phone,settings.email].filter(Boolean).join(" · ");
  const notice=document.querySelector(".notice");if(notice)notice.innerHTML=orderingOpen?"<strong>ORDER REQUESTS OPEN:</strong> Request an order and wait for owner approval before paying.":"<strong>PRE-LAUNCH:</strong> Browse products and register your interest. Online orders and payment are not yet available.";
 }catch(e){
  console.error("Live catalogue unavailable",e);
  if(root)root.innerHTML='<div class="panel" role="alert">Live product catalogue is temporarily unavailable. Please try again later.</div>';
  if(catRoot)catRoot.innerHTML='<p>Categories are temporarily unavailable.</p>';
  if(cartRoot)cartRoot.innerHTML='<p>Interest list unavailable until catalogue loads.</p>';
 }
 window.addEventListener("farm:language",event=>{language=["en","te","hi"].includes(event.detail?.lang)?event.detail.lang:"en";if(catalog.products.length){render();renderBasket();}});
}
init();

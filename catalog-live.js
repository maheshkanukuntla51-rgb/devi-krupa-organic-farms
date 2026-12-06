import {esc,money,fetchCatalog,readSettings} from "./farm-core.js";
import {villageArt} from "./farm-art.js";
import {referencePhoto} from "./reference-photos.js";
import {hdPhoto} from "./hd-photos.js";
import {getMenuGroups,menuLabel,matchesMenu,matchesSearch} from "./farm-menu.js";

const BASKET_KEY="dko_interest_v1";
const root=document.querySelector("#productGrid");
const catRoot=document.querySelector("#categoryGrid");
const cartRoot=document.querySelector("#cartContents");
const registerLink=document.querySelector("#registerSelected");
let catalog={categories:[],products:[],variants:[]},selected="all",searchQuery="",basket=[],language="en";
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
   map.set(id,Math.min(1000,(map.get(id)||0)+quantity));
  }
  return [...map].map(([variant_id,quantity])=>({variant_id,quantity})).slice(0,100);
 }catch(e){return [];}
}
function persist(){try{localStorage.setItem(BASKET_KEY,JSON.stringify(basket));}catch(e){console.warn("Selections could not be saved on this device",e);}}
function productName(p){return language==="te"&&p.name_te?p.name_te:p.name_en;}
function imageBlock(p,c){
 const url=String(p.image_url||"");
 const safeUrl=/^https:\/\/[^<>"']+$/i.test(url)?url:null;
 const hd=hdPhoto(p.name_en);
 const ref=referencePhoto(p.name_en);
 const icon=esc(c?.icon||"🌾");
 const illustration=villageArt(p.name_en);
 let backup;
 if(hd){
  // These 9 portraits are new illustrated sample photographs, not farm inventory photography.
  backup='<span class="hd-photo" role="img" aria-label="Illustrative HD picture of '+esc(p.name_en)+'" style="background-image:url('+esc(hd.src)+');background-position:'+hd.x+'% '+hd.y+'%;"></span>';
 }else if(ref){
  // Reference images are cropped from the owner's five provided screenshots.
  backup='<span class="reference-photo" role="img" aria-label="Reference picture of '+esc(p.name_en)+'" style="background-image:url('+esc(ref.src)+');background-position:'+ref.x+'% '+ref.y+'%;"></span>';
 }else{
  backup='<img loading="lazy" decoding="async" src="'+esc(illustration)+'" alt="Illustrative village artwork: '+esc(p.name_en)+'">';
 }
 if(!safeUrl)return backup;
 // Owner-provided original photography always overrides screenshot thumbnails.
 return '<img loading="lazy" decoding="async" src="'+esc(safeUrl)+'" alt="'+esc(p.name_en)+'" onerror="this.onerror=null;this.style.display=\'none\';this.nextElementSibling.style.display=\'block\'">'+
  backup.replace('class="hd-photo"','class="hd-photo photo-backup"').replace('class="reference-photo"','class="reference-photo photo-backup"').replace('<img loading','<img class="photo-backup" loading')+
  '<span class="fallback" style="display:none">'+icon+'</span>';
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
  const possible=p.availability&&vs.some(v=>v.available&&v.price!==null);
  return '<article class="product"><div class="visual">'+imageBlock(p,category)+'</div><div class="body"><span class="pill">'+esc(possible?w("availability"):w("unavailable"))+'</span><h3>'+esc(productName(p))+'</h3><p class="te-name">'+esc(language==="te"?p.name_en:(p.name_te||""))+'</p><p class="summary">'+esc(p.description||"Product details and availability will be confirmed before launch.")+'</p><label style="font-size:12px;color:#375d41">'+esc(w("sizes"))+'<select data-size="'+esc(p.id)+'" aria-label="'+esc(w("sizes"))+' for '+esc(productName(p))+'" '+(!vs.length?"disabled":"")+'>'+ (choices||'<option>Sizes coming soon</option>')+'</select></label><div class="product-bottom"><span class="price">'+esc(lowest===null?w("pending"):"From "+money(lowest))+'</span><button type="button" class="button small" data-add="'+esc(p.id)+'" '+(!vs.length?"disabled":"")+'>+ '+esc(w("add"))+'</button></div></div></article>';
 }).join("")||'<div class="panel" role="status">No products match this filter. Choose another category or clear your search.</div>';
 root.querySelectorAll("[data-add]").forEach(button=>button.addEventListener("click",()=>{
  const size=root.querySelector('[data-size="'+button.dataset.add+'"]');const id=size?.value;
  if(!id||!catalog.variants.some(v=>v.id===id))return;
  const saved=basket.find(row=>row.variant_id===id);
  if(saved)saved.quantity=Math.min(1000,saved.quantity+1);else basket.push({variant_id:id,quantity:1});
  persist();renderBasket();flash(w("added"));
 }));
}
function renderBasket(){
 if(!cartRoot)return;
 basket=basket.filter(row=>catalog.variants.some(v=>v.id===row.variant_id));
 cartRoot.innerHTML=basket.length?basket.map(row=>{
  const variant=catalog.variants.find(v=>v.id===row.variant_id);
  const product=catalog.products.find(p=>p.id===variant.product_id);
  return '<div class="item"><span><b>'+esc(productName(product||{name_en:"Product"}))+'</b><br>'+esc(variant.size)+' · '+esc(money(variant.price))+'</span><label style="font-size:12px">Qty <input style="width:70px;margin-left:5px" type="number" min="1" max="1000" step="1" value="'+row.quantity+'" data-quantity="'+esc(row.variant_id)+'" aria-label="Quantity for '+esc(productName(product||{name_en:"Product"}))+'"></label><button type="button" class="button outline small" data-remove="'+esc(row.variant_id)+'">'+esc(w("remove"))+'</button></div>';
 }).join(""):'<p>'+esc(w("empty"))+'</p>';
 cartRoot.querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{basket=basket.filter(row=>row.variant_id!==b.dataset.remove);persist();renderBasket();}));
 cartRoot.querySelectorAll("[data-quantity]").forEach(input=>input.addEventListener("change",()=>{
  const n=Number(input.value);if(!Number.isInteger(n)||n<1||n>1000){input.value=String(basket.find(x=>x.variant_id===input.dataset.quantity)?.quantity||1);flash("Enter a whole quantity between 1 and 1000.");return;}
  const row=basket.find(x=>x.variant_id===input.dataset.quantity);if(row)row.quantity=n;persist();
 }));
 const hint=document.querySelector("#basketHint");if(hint)hint.textContent=basket.length?basket.length+" "+w("items")+". No order or payment will be created.":w("empty");
 if(registerLink)registerLink.textContent=w("register");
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
  const settings=await readSettings();
  render();renderBasket();
  const offer=document.querySelector("#offers .panel p");if(offer&&settings.offer_text)offer.textContent=settings.offer_text;
  const hero=document.querySelector("[data-lang=hero]");if(hero&&settings.tagline&&language==="en")hero.textContent=settings.tagline;
  const contact=document.querySelector("#contact .panel p:nth-of-type(2)");if(contact&&(settings.phone||settings.email))contact.textContent=[settings.phone,settings.email].filter(Boolean).join(" · ");
  const notice=document.querySelector(".notice");if(notice)notice.innerHTML="<strong>PRE-LAUNCH:</strong> Browse products and register your interest. Online orders and payment are not yet available.";
 }catch(e){
  console.error("Live catalogue unavailable",e);
  if(root)root.innerHTML='<div class="panel" role="alert">Live product catalogue is temporarily unavailable. Please try again later.</div>';
  if(catRoot)catRoot.innerHTML='<p>Categories are temporarily unavailable.</p>';
  if(cartRoot)cartRoot.innerHTML='<p>Interest list unavailable until catalogue loads.</p>';
 }
 window.addEventListener("farm:language",event=>{language=["en","te","hi"].includes(event.detail?.lang)?event.detail.lang:"en";if(catalog.products.length){render();renderBasket();}});
}
init();

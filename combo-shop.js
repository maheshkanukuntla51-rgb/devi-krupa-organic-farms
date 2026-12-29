import {supabase,esc,money,todayIndia,session,err} from "./farm-core.js";
import {villagePhoto} from "./village-photos.js?v=20261230a";
export const comboKey="dko_order_combos_v1";
const paise=v=>Math.round(Number(v)*100), day=todayIndia;
export const packFor=(catalog,id)=>catalog.variants.find(v=>v.id===id);
export function packInfo(catalog,id){
 const v=packFor(catalog,id),p=catalog.products.find(p=>p.id===v?.product_id);
 return {v,p,title:p?p.name_en+" · "+v.size:"Unavailable pack",available:!!(p?.active&&p.availability&&v.available&&paise(v.price)>0&&(v.left??1)>0)};
}
export async function loadSaleData(catalog,settings){
 if(!settings.catalogue_revision)return [];
 const inv=await supabase.rpc("catalogue_stock");
 if(inv.error||!inv.data||Array.isArray(inv.data))throw inv.error||Error("Stock could not be checked.");
 for(const v of catalog.variants)v.left=inv.data[v.id]??null;
 if(!settings.combos_enabled)return [];
 const r=await supabase.from("combo_offers").select("*").eq("enabled",true).order("label");
 if(r.error)throw r.error;
 return r.data.filter(o=>(!o.starts_on||o.starts_on<=day())&&(!o.ends_on||o.ends_on>=day()));
}
export function readCombos(){
 const list=JSON.parse(localStorage.getItem(comboKey)||"[]");
 if(!Array.isArray(list)||list.length>100||list.some(l=>!l||typeof l.combo_id!=="string")||new Set(list.map(l=>l.combo_id)).size!==list.length)throw Error("Review your combo selections.");
 return list;
}
export function selection(catalog,o,picks,n){
 if(!o||!Array.isArray(picks)||picks.length!==o.pick_count||new Set(picks).size!==picks.length||!Number.isInteger(n)||n<1||n>o.order_limit)throw Error("Check the choice and quantity of combo packs.");
 let base=0;const labels=[],labelsTe=[],packs=[];
 for(const id of picks){
  const part=o.components.find(x=>x.variant_id===id),x=packInfo(catalog,id);
  if(!part||!x.available||x.p.requires_preferred_date||(x.v.left??Infinity)<part.quantity*n)throw Error("One or more combo packs are unavailable.");
  base+=part.quantity*paise(x.v.price);packs.push({variant_id:id,quantity:n*part.quantity});labels.push(part.quantity+" × "+x.title);
  labelsTe.push(part.quantity+" × "+(x.p.name_te||x.p.name_en)+" · "+x.v.size);
 }
 if(paise(o.price)<=0||base<paise(o.price))throw Error("Combo pricing has changed. Review the selection.");
 return {label:o.label,detail:labels.join(", "),labelTe:o.telugu||o.label,detailTe:labelsTe.join(", "),packs,total:n*paise(o.price),saving:n*(base-paise(o.price)),coupon:o.coupon_ok,
  line:{combo_id:o.id,revision:o.revision,expected_price:Number(o.price),expected_base:base/100,picks,quantity:n}};
}
export function checkCombo(catalog,offers,line){
 const o=offers.find(x=>x.id===line.combo_id);
 if(!o||o.revision!==line.revision)throw Error("A combo was changed or paused. Remove it and choose again.");
 const current=selection(catalog,o,line.picks,line.quantity);
 if(current.line.expected_price!==line.expected_price||current.line.expected_base!==line.expected_base)throw Error("Prices changed. Remove the combo and review the new price.");
 return current;
}
export function checkStock(catalog,lines,times=1){
 const count=new Map();
 for(const row of lines)count.set(row.variant_id,(count.get(row.variant_id)||0)+row.quantity*times);
 for(const [id,n] of count){
  const {v,title}=packInfo(catalog,id);
  if(!v||n>(v.left??Infinity))throw Error(title+" · insufficient stock for this selection. Review quantities, including combos and all plan visits.");
 }
}
export function comboCards(root,catalog,offers,open,lang,onAdd){
 const te=lang==="te";
 root.hidden=!offers.length;
 root.innerHTML=offers.map(o=>{
  const fixed=o.pick_count===o.components.length;
  const items=o.components.map(x=>({...x,...packInfo(catalog,x.variant_id)}));
  const pics=items.map(x=>x.p?.image_url?.startsWith('https://')?x.p.image_url:villagePhoto(x.p?.name_en)).filter(Boolean).slice(0,3);
  return '<article class="combo-card" data-offer="'+o.id+'"><div class="combo-pics">'+pics.map(src=>'<img loading="lazy" src="'+esc(src)+'" alt="">').join("")+'</div><div class="combo-info"><h3>'+esc(te&&o.telugu?o.telugu:o.label)+'</h3><p>'+(fixed?(te?"అన్నీ కలిపి":"All packs included"):(te?o.pick_count+" ఎంచుకోండి":"Choose "+o.pick_count+" different packs"))+' · '+(te?"ఒకసారి డెలివరీ":"One delivery")+'</p>'+
   items.map(x=>{const available=x.available&&!x.p.requires_preferred_date&&(x.v.left??Infinity)>=x.quantity;
    return '<label class="combo-option">'+(fixed?'<input type="hidden" value="'+x.variant_id+'">':'<input type="checkbox" value="'+x.variant_id+'" '+(available?'':'disabled')+'>')+'<span>'+x.quantity+' × '+esc(te&&x.p?.name_te?x.p.name_te+" · "+x.v.size:x.title)+(available?"":" · "+(te?"అందుబాటులో లేదు":"Out of stock"))+'</span></label>';}).join("")+
   '<p class="combo-money"><strong>'+esc(money(o.price))+'</strong> <span data-saving></span></p><small>'+(o.ends_on?(te?'చివరి తేదీ ':'Through ')+esc(o.ends_on)+' · ':'')+(te?'ఒక్కో ఆర్డర్‌కు గరిష్ఠంగా '+o.order_limit+' · '+(o.coupon_ok?"కూపన్ వాడవచ్చు":"అదనపు కూపన్ వర్తించదు"):'Max '+o.order_limit+' per order · '+(o.coupon_ok?"Coupon allowed":"No extra coupon"))+'</small><p data-combo-note role="status"></p>'+(open?'<button type="button" class="button small" data-buy-combo>'+(te?"కాంబో బుట్టలో వేయండి":"Add combo to basket")+'</button>':'<p>'+(te?"ప్రస్తుతం ఆర్డర్లు తీసుకోవడం లేదు":"Ordering is currently closed.")+'</p>')+'</div></article>';
 }).join("");
 for(const card of root.querySelectorAll("[data-offer]")){
  const o=offers.find(x=>x.id===card.dataset.offer),buy=card.querySelector("[data-buy-combo]"),info=card.querySelector("[data-combo-note]"),saving=card.querySelector("[data-saving]");
  function update(){
   const picks=[...card.querySelectorAll('input[type=hidden],input:checked')].map(x=>x.value);
   if(buy)buy.disabled=true;saving.textContent="";
   if(picks.length!==o.pick_count){info.textContent=picks.length+" / "+o.pick_count+(te?" ఎంపిక":" selected");return;}
   try{const item=selection(catalog,o,picks,1);info.textContent="";saving.textContent=item.saving?(te?"ఆదా ":"Save ")+money(item.saving/100):"";if(buy)buy.disabled=false;return item.line;}
   catch(e){info.textContent=err(e);}
  }
  card.onchange=update;update();
  if(buy)buy.onclick=()=>{const line=update();if(line)try{onAdd(line);info.textContent=te?"బుట్టలో చేర్చారు":"Added to basket.";}catch(e){info.textContent=err(e);}};
 }
}
export function alertBlock(catalog,p,watches,lang){
 if(p.requires_preferred_date)return "";
 const options=catalog.variants.filter(v=>v.product_id===p.id&&!packInfo(catalog,v.id).available);
 if(!options.length)return "";
 const te=lang==="te";
 return '<div class="stock-watch"><label>'+(te?"స్టాక్ అలర్ట్":lang==="hi"?"स्टॉक में आने पर सूचना":"Back-in-stock alert")+'<select aria-label="'+esc(te?(p.name_te||p.name_en)+" · అలర్ట్ కోసం ప్యాక్":"Pack for "+p.name_en+" alert")+'">'+options.map(v=>'<option value="'+v.id+'">'+esc(v.size)+(watches.has(v.id)?" ✓":"")+'</option>').join("")+'</select></label><button type="button" class="button small outline" data-watch></button><small role="status"></small></div>';
}
export async function watchList(){
 const user=await session();if(!user)return new Set();
 const r=await supabase.from("stock_watches").select("variant_id").eq("user_id",user.id);
 if(r.error)throw r.error;return new Set(r.data.map(x=>x.variant_id));
}
export function bindAlerts(root,watches,lang){
 for(const btn of root.querySelectorAll("[data-watch]")){
  const sel=btn.parentNode.querySelector("select"),msg=btn.nextElementSibling;
  const sync=()=>btn.textContent=watches.has(sel.value)?(lang==="te"?"రద్దు చేయండి":lang==="hi"?"सूचना रद्द करें":"Cancel alert"):(lang==="te"?"నాకు తెలియజేయండి":lang==="hi"?"मुझे सूचित करें":"Notify me");
  sync();sel.onchange=()=>{msg.textContent="";sync();};
  btn.onclick=async()=>{
   const id=sel.value,on=!watches.has(id);btn.disabled=sel.disabled=true;
   try{
    if(!await session()){msg.innerHTML='<a href="account.html">'+(lang==="te"?"అలర్ట్ కోసం సైన్ ఇన్ చేయండి":lang==="hi"?"सूचना के लिए साइन इन करें":"Sign in to receive a My Account alert.")+'</a>';return;}
    const r=await supabase.rpc("set_stock_watch",{p_variant:id,p_watch:on});if(r.error)throw r.error;
    if(on)watches.add(id);else watches.delete(id);
    sel.selectedOptions[0].textContent=sel.selectedOptions[0].textContent.replace(/ ✓$/,"")+(on?" ✓":"");
    msg.textContent=lang==="te"?(on?"అందుబాటులోకి వచ్చినప్పుడు నా ఖాతాలో ఒకసారి తెలియజేస్తాము.":"అలర్ట్ రద్దయింది."):lang==="hi"?(on?"स्टॉक में आने पर मेरे खाते में एक बार सूचना मिलेगी।":"सूचना रद्द हो गई।"):on?"One alert will appear in My Account when this pack returns.":"Alert cancelled.";sync();
   }catch(e){msg.textContent=err(e);}finally{btn.disabled=sel.disabled=false;}
  };
 }
}

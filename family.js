import {supabase,esc,money} from "./farm-core.js";
import {quote,shiftDate} from "./plan-billing.js?v=20261228q";
import {villagePhoto} from "./village-photos.js?v=20261228g";

export const terms=["monthly30","quarterly90"];
export const text=(en,te,hi=en)=>document.documentElement.lang==="te"?te:document.documentElement.lang==="hi"?hi:en;
export const familyName=box=>text(box.label,box.telugu||box.label);
const valid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export function familyPath(box,term){
 if(!valid.test(box.id)||!valid.test(box.revision)||!terms.includes(term))throw Error("Review your family plan.");
 return "checkout.html?family="+box.id+"&rev="+box.revision+"&term="+term;
}
export function inspectBox(catalog,box){
 const items=box.packs.map(line=>{
  const v=catalog.variants.find(v=>v.id===line.variant_id),p=catalog.products.find(p=>p.id===v?.product_id);
  const price=Math.round(Number(v?.price)*100),qty=line.quantity;
  const active=p?.active&&p.availability&&v.available&&!p.requires_preferred_date&&price>0;
  return {v,p,qty,price,active,capacity:active?Math.floor((v.left??Infinity)/qty):0};
 });
 const priced=items.length>=2&&items.every(t=>t.price>0);
 const subtotal=priced?items.reduce((sum,t)=>sum+t.qty*t.price,0):0;
 return {items,subtotal,capacity:priced?Math.min(...items.map(t=>t.capacity)):0};
}
export function weeklyQuote(term,subtotal,prefs){
 if(!terms.includes(term))throw Error("Choose a 30-day or 90-day term.");
 return quote(term,7,subtotal,0,prefs);
}
export function deliveryCalendar(start,count){
 const dates=Array.from({length:count},(_,i)=>shiftDate(start,7*i));
 return '<ol class="family-calendar">'+dates.map(d=>'<li><time datetime="'+esc(d)+'">'+esc(window.farmLanguage?.date(d,true)||d)+'</time></li>').join("")+'</ol>';
}
export async function getFamily(id,revision=null){
 if(!valid.test(id))throw Error("Choose a family box from the catalogue.");
 const {data,error}=await supabase.from("family_bundles").select("*").eq("id",id).eq("enabled",true).maybeSingle();
 if(error||!data||(revision!==null&&data.revision!==revision))throw Error(text("This family box changed or was paused. Choose it again in the catalogue.","కుటుంబ బుట్ట మారింది లేదా నిలిపివేశారు. జాబితాలో మళ్లీ ఎంచుకోండి."));
 return data;
}
function packLabel(t){
 return t.p?text(t.p.name_en,t.p.name_te||t.p.name_en)+" · "+t.v.size:text("Unavailable pack","అందుబాటులో లేని ప్యాక్","अनुपलब्ध पैक");
}
export function boxPhotos(items){
 const images=items.map(t=>t.p&&(/^https:\/\//i.test(t.p.image_url||"")?t.p.image_url:villagePhoto(t.p.name_en))).filter(Boolean).slice(0,3);
 return images.length?'<div class="family-pics">'+images.map(url=>'<img alt="" loading="lazy" src="'+esc(url)+'">').join("")+'</div>':"";
}
function customerCard(box,info,term,prefs,open){
 const {items,subtotal,capacity}=info;
 const rows=items.map(t=>'<li><span>'+esc(packLabel(t))+'</span><b>× '+t.qty+'</b></li>').join("");
 const q=subtotal?weeklyQuote(term,subtotal,prefs):null;
 const subscribe=open&&prefs.subscription_requests_enabled!==false&&q&&capacity>=q.count;
 const one=open&&prefs.one_time_requests_enabled!==false&&capacity>=1;
 const state=!open?text("Preview only. Ordering is closed.","ప్రస్తుతానికి ఆర్డర్లు తీసుకోవడం లేదు.","अभी ऑर्डर बंद हैं।"):
  prefs.subscription_requests_enabled===false?text("New plans are paused.","కొత్త ప్లాన్‌లు నిలిపివేశారు.","नई योजनाएं रुकी हैं।"):
  !q||capacity<q.count?text("Not enough stock for the full term.","పూర్తి కాలానికి సరిపడా స్టాక్ లేదు.","पूरे समय के लिए पर्याप्त स्टॉक नहीं है।"):"";
 return '<article class="family-card" data-family-id="'+esc(box.id)+'">'+boxPhotos(items)+
  '<div class="family-info"><span class="family-size">'+text(box.members===1?"For 1 person":"For "+box.members+" people",box.members+" మందికి",box.members+" लोगों के लिए")+'</span>'+
  '<h3>'+esc(familyName(box))+'</h3><ul class="family-packs">'+rows+'</ul>'+
  (q?'<div class="family-cost"><span>'+money(subtotal/100)+' × '+q.count+' '+text("weekly deliveries","వారపు డెలివరీలు","साप्ताहिक डिलीवरी")+'</span><strong>'+money(q.total/100)+'</strong></div>'+
   (q.discount?'<p class="family-saving">'+text("You save ","మీ ఆదా ","बचत ")+money(q.discount/100)+' ('+q.pct+'%)</p>':""):'<p>'+text("Price pending","ధర త్వరలో","कीमत जल्द")+'</p>')+
  (state?'<p class="family-note">'+state+'</p>':'')+
  (subscribe?'<a class="button" data-family-plan href="'+esc(familyPath(box,term))+'">'+text("Review weekly plan →","వారపు ప్లాన్ చూడండి →","साप्ताहिक योजना देखें →")+'</a>':'')+
  (one?'<button type="button" class="button outline" data-single-box>'+text("Add one box to basket","ఒక బుట్టను జోడించండి","एक बॉक्स टोकरी में डालें")+' · '+money(subtotal/100)+'</button>':'')+
  '<p class="family-result" role="status"></p></div></article>';
}
export async function showFamilies(catalog,prefs,open,addOnce){
 const root=document.getElementById("family"),jump=document.getElementById("familyJump");
 if(!root||!prefs.family_essentials_enabled)return;
 const r=await supabase.from("family_bundles").select("*").eq("enabled",true).order("members").order("label");
 if(r.error||!r.data?.length)return;
 let term=terms[0];
 function draw(){
  const title=text("Family Essentials","కుటుంబ అవసరాలు","परिवार की ज़रूरतें");
  jump.textContent=title+" ↓";
  root.innerHTML='<div class="container"><div class="family-heading"><div><div class="eyebrow">'+text("ONCE A WEEK","వారానికి ఒకసారి","हर हफ़्ते")+'</div><h2>'+title+'</h2></div>'+
   '<div class="family-tabs">'+terms.map((t,i)=>'<button type="button" data-term="'+t+'" aria-pressed="'+(term===t)+'">'+(i?90:30)+' '+text("days","రోజులు","दिन")+'</button>').join("")+'</div></div>'+
   '<p class="family-intro">'+text("One box every seven days with free morning delivery. Prices include the plan discount, before any account credit. No automatic renewal.",
    "ప్రతి ఏడు రోజులకు ఒక బుట్ట. ఉదయం ఉచిత డెలివరీ. ప్లాన్ రాయితీ తర్వాత, ఖాతా క్రెడిట్‌కు ముందున్న ధరలు. ఆటోమేటిక్ రెన్యూవల్ లేదు.",
    "हर सात दिन में एक बॉक्स। सुबह मुफ़्त डिलीवरी। छूट के बाद, खाते के क्रेडिट से पहले की कीमतें। अपने आप नवीनीकरण नहीं होगा।")+'</p>'+
   '<div class="family-grid">'+r.data.map(o=>customerCard(o,inspectBox(catalog,o),term,prefs,open)).join("")+'</div></div>';
 }
 root.onclick=e=>{
  const b=e.target.closest("button");if(!b)return;
  if(b.dataset.term){term=b.dataset.term;draw();root.querySelector("[aria-pressed=true]").focus({preventScroll:true});return;}
  if(!b.hasAttribute("data-single-box"))return;
  const card=b.closest("[data-family-id]"),box=r.data.find(t=>t.id===card.dataset.familyId);
  const result=card.querySelector(".family-result");
  try{
   addOnce(box.packs);
   result.textContent=text("Packs added at regular prices. Review delivery charges at checkout.","ప్యాకులు సాధారణ ధరలకు జోడించాం. చెకౌట్‌లో డెలివరీ రుసుము చూడండి.","पैक सामान्य मूल्य पर जोड़े गए। डिलीवरी शुल्क चेकआउट पर देखें।");
   const a=document.createElement("a");a.href="#cart";a.textContent=text("View basket →","బుట్ట చూడండి →","टोकरी देखें →");result.append(" ",a);
  }catch(error){result.textContent=error.message;}
 };
 draw();root.hidden=false;jump.hidden=false;
 window.addEventListener("farm:language",draw);
 if(location.hash==="#family")root.scrollIntoView({block:"start"});
}

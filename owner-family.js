import {supabase,readSettings,fetchCatalog,money,esc,err} from "./farm-core.js";
import {inspectBox,terms,weeklyQuote,boxPhotos} from "./family.js?v=20261228q";
import {matchesSearch} from "./farm-menu.js?v=20261228n";

const get=id=>document.getElementById(id),form=()=>get("familyEditor");
let prefs,catalog,saved=[],selected=null,parts=[],busy=false;
const starters=[
 ["Breakfast box","అల్పాహార బుట్ట",2,[["Cow Milk","1000 ml",2],["Curd","500 g",1],["Eggs","6 pcs",1]]],
 ["Vegetable box","కూరగాయల బుట్ట",4,[["Tomato","500 g",2],["Carrot","500 g",1],["Spinach","1 bunch",2]]],
 ["Pantry essentials","వంటింటి సరుకులు",4,[["Toor Dal","500 g",1],["Moong Dal","250 g",1],["Groundnut Oil","500 ml",1]]]
];
function notice(msg,problem=false){
 const node=get("familyStatus");node.className=problem?"error":"notice";node.textContent=msg;
 if(problem&&node.getClientRects().length)node.scrollIntoView({block:"nearest"});
}
function lock(on){
 busy=on;get("familyReload").disabled=on;
 get("familyFields").disabled=on||!prefs;
 get("familyMaster").disabled=on||!prefs;get("familySaved").inert=on||!prefs;
}
const find=id=>catalog.variants.find(x=>x.id===id);
const product=v=>catalog.products.find(p=>p.id===v?.product_id);
function choices(){
 const q=get("familySearch").value.trim(),select=get("familyPack"),prior=select.value;
 const options=catalog.variants.flatMap(v=>{
  const p=product(v);
  if(!p||p.requires_preferred_date||parts.some(t=>t.variant_id===v.id)||
    (q&&!matchesSearch(p,q)&&!v.size.toLowerCase().includes(q.toLowerCase())))return [];
  return [new Option(p.name_en+" · "+v.size+" · "+money(v.price),v.id)];
 });
 select.replaceChildren(...(options.length?options:[new Option("No matching packs","")]));
 if(options.some(o=>o.value===prior))select.value=prior;
 get("familyAdd").disabled=!options.length||parts.length>=12;
}
function prices(){
 const box=inspectBox(catalog,{packs:parts});
 const target=get("familyPrices");
 if(parts.length<2||!box.subtotal){
  target.textContent=parts.length<2?"Choose at least two different packs.":"Set a price for every pack to see the plan totals.";return;
 }
 target.innerHTML='<b>'+money(box.subtotal/100)+' per box</b>'+terms.map(t=>{
  const q=weeklyQuote(t,box.subtotal,prefs);
  return '<div class="item"><span>'+q.days+' days · '+q.count+' boxes · '+q.pct+'% off</span><b>'+money(q.total/100)+'</b></div>';
 }).join("")+'<p class="muted sm">'+(box.capacity===Infinity?"Stock quantities are untracked.":"Stock covers "+box.capacity+" complete boxes.")+' Check the quantities before publishing.</p>';
}
function lines(){
 const info=inspectBox(catalog,{packs:parts});
 get("familyPhotos").innerHTML=boxPhotos(info.items);
 get("familyRows").innerHTML=info.items.map((t,i)=>{
  const title=t.p?t.p.name_en+" · "+t.v.size:"Missing pack";
  return '<div class="family-row"><div><b>'+esc(title)+'</b><p class="muted sm">'+esc(money(t.v?.price))+(t.active?"":" · Unavailable")+(t.v?.left!=null?" · "+t.v.left+" left":"")+'</p></div>'+
   '<label>Qty<input aria-label="'+esc(title)+' quantity" data-units="'+i+'" type="number" min="1" max="20" required step="1" value="'+t.qty+'"></label>'+
   '<button type="button" data-drop="'+i+'" aria-label="Remove '+esc(title)+'">Remove</button></div>';
 }).join("");
 choices();prices();
}
function edit(box=null){
 selected=box?.id?box:null;form().reset();parts=(box?.packs||[]).map(x=>({...x}));
 get("familyTitle").textContent=selected?"Edit weekly box":"New weekly box";
 get("familyLabel").value=box?.label||"";get("familyTelugu").value=box?.telugu||"";
 get("familySize").value=box?.members||2;get("familyEnabled").checked=!!box?.enabled;
 lines();
}
function list(){
 get("familyMaster").textContent=prefs.family_essentials_enabled?"Hide Family Essentials":"Show Family Essentials";
 get("familyState").textContent=prefs.family_essentials_enabled?"Section enabled":"Section hidden";
 get("familySaved").innerHTML=saved.map(b=>{
  const {capacity,subtotal}=inspectBox(catalog,b);
  const state=!b.enabled?"Draft / paused":!prefs.family_essentials_enabled?"Section hidden":capacity<5?"Short of stock":capacity<13?"30-day stock only":"Published";
  return '<div class="family-saved"><div><b>'+esc(b.label)+'</b><p class="muted">'+state+' · '+b.packs.length+' pack types · '+(subtotal?money(subtotal/100):"Price pending")+'</p></div>'+
   '<div class="actions"><button type="button" class="button secondary" data-family-edit="'+b.id+'">Edit</button>'+
   (b.enabled?'<button type="button" class="button secondary" data-family-pause="'+b.id+'">Pause</button>':"")+'</div></div>';
 }).join("")||'<p class="muted">No weekly boxes saved. Start with a template or choose your own packs.</p>';
}
async function load(){
 const [s,c,stock,r]=await Promise.all([readSettings(),fetchCatalog(),supabase.rpc("catalogue_stock"),supabase.from("family_bundles").select("*").order("label")]);
 if(typeof s.family_essentials_enabled!=="boolean"||stock.error||r.error)throw Error("Could not load family settings and inventory. Try refreshing.");
 for(const v of c.variants)v.left=stock.data?.[v.id]??null;
 prefs=s;catalog=c;saved=r.data||[];
 list();edit();
}
async function action(run,success,reveal=true){
 if(busy)return;lock(true);
 try{
  const result=await run();
  if(result?.error)throw result.error;
  if(result&&!result.data)throw Error("Settings changed elsewhere or access was lost. Refresh before saving.");
  prefs=null;await load();notice(success);
  if(reveal)get("familyStatus").scrollIntoView({block:"nearest"});
 }catch(e){notice(err(e),true);}
 finally{lock(false);}
}
export function refreshFamily(){return action(async()=>{},"Current products, prices and stock loaded.",false);}
export function initFamily(){
 get("familyReload").onclick=refreshFamily;
 get("familyMaster").onclick=()=>{
  const was=prefs.family_essentials_enabled;
  if(!confirm(was?"Hide weekly boxes and pause new weekly plans? Existing requests and deliveries continue.":"Show published boxes to customers? The store launch and subscription switches stay unchanged."))return;
  void action(()=>supabase.from("settings").update({family_essentials_enabled:!was}).eq("id",1).eq("family_essentials_enabled",was).select("id").maybeSingle(),"Family Essentials visibility saved.");
 };
 get("familyNew").onclick=()=>edit();
 get("familySearch").oninput=choices;
 get("familyAdd").onclick=()=>{
  const id=get("familyPack").value;
  if(!id||parts.some(p=>p.variant_id===id)||parts.length>=12)return;
  parts.push({variant_id:id,quantity:1});get("familySearch").value="";lines();
 };
 get("familyRows").oninput=e=>{
  const input=e.target;if(!input.hasAttribute("data-units"))return;
  parts[+input.dataset.units].quantity=input.valueAsNumber;prices();
 };
 get("familyRows").onclick=e=>{
  if(!e.target.hasAttribute("data-drop"))return;
  parts.splice(+e.target.dataset.drop,1);lines();
 };
 for(const button of document.querySelectorAll("[data-family-starter]"))button.onclick=()=>{
  const [label,telugu,members,recipe]=starters[Number(button.dataset.familyStarter)];
  const packs=recipe.flatMap(([name,size,quantity])=>{
   const v=catalog.variants.find(v=>product(v)?.name_en===name&&v.size===size&&!product(v).requires_preferred_date);
   return v?[{variant_id:v.id,quantity}]:[];
  });
  edit({label,telugu,members,packs});
  notice("Unsaved example. "+(packs.length===recipe.length?"Review quantities and prices.":"Some packs were missing. Choose replacements before saving."));
 };
 get("familySaved").onclick=e=>{
  const id=e.target.dataset.familyEdit||e.target.dataset.familyPause;
  const box=saved.find(x=>x.id===id);if(!box)return;
  if(e.target.dataset.familyEdit){edit(box);form().scrollIntoView({block:"start"});return;}
  if(confirm("Pause this box for new requests? Existing schedules continue."))void action(()=>update(box,{enabled:false}),"Box paused.");
 };
 form().onsubmit=e=>{
  e.preventDefault();if(busy||!prefs)return;
  const patch={label:get("familyLabel").value.trim(),telugu:get("familyTelugu").value.trim(),members:get("familySize").valueAsNumber,
   packs:parts,enabled:get("familyEnabled").checked};
  const info=inspectBox(catalog,patch);
  if(patch.label.length<2||parts.length<2||parts.some(x=>!Number.isInteger(x.quantity)||x.quantity<1||x.quantity>20)){
   notice("Enter a name, choose 2 to 12 different packs and check quantities.",true);return;
  }
  if(patch.enabled&&(!info.subtotal||info.items.some(t=>!t.active))){
   notice("Check prices and availability for all packs, or turn off publication and save a draft.",true);return;
  }
  if(patch.enabled&&!confirm("Save this box for customers? Display follows the Family Essentials switch. Existing plans keep their original items."))return;
  void action(()=>selected?update(selected,patch):supabase.from("family_bundles").insert(patch).select("id").single(),
   patch.enabled?"Box saved. Check section visibility above.":"Draft saved. Customers cannot see this box.");
 };
 function update(box,patch){return supabase.from("family_bundles").update(patch).eq("id",box.id).eq("revision",box.revision).select("id").maybeSingle();}
}

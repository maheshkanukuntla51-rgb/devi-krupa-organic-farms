import {supabase,esc,err,money,fetchCatalog,readSettings,todayIndia} from "./farm-core.js";
import {matchesSearch} from "./farm-menu.js?v=20261228g";
const el=id=>document.getElementById(id),val=id=>el(id).value.trim(),checked=id=>el(id).checked;
let settings=null,cache=[],stock=new Map(),offers=[],parts=[],editing=null,busy=false;
const say=(s,error=false)=>{el("bundleStatus").className=error?"error":"notice";el("bundleStatus").textContent=s;};
function lock(on){
 busy=on;
 for(const id of ["inventoryFields","catalogueFlags","bundleFields"])el(id).disabled=on||!settings;
 el("savedBundles").inert=on||!settings;el("reloadBundles").disabled=on;
}
const pack=id=>cache.find(x=>x.id===id);
const ready=x=>x?.p.active&&x.p.availability&&x.available&&Number(x.price)>0&&(stock.get(x.id)?.remaining??1)>0;
function choices(source,target){
 const text=val(source).toLowerCase(),combo=source==="componentSearch",sel=el(target),prev=sel.value;
 const options=cache.filter(x=>(!combo||(!x.p.requires_preferred_date&&!parts.some(v=>v.variant_id===x.id)))&&
  (matchesSearch(x.p,text)||x.title.toLowerCase().includes(text))).map(x=>new Option(x.title,x.id));
 sel.replaceChildren(...(options.length?options:[new Option("No matching packs","")]));
 if(options.some(x=>x.value===prev))sel.value=prev;
 if(!combo)showStock();
}
function showStock(){
 const id=val("stockVariant"),x=pack(id),item=stock.get(id);
 el("trackStock").checked=item?.remaining!=null;el("unitsLeft").value=item?.remaining??"";
 el("unitsLeft").disabled=!checked("trackStock");el("stockBatch").value=item?.batch||"";el("stockSource").value=item?.source_note||"";
 el("inventoryHint").textContent=x?(ready(x)?"In stock":"Unavailable")+" · "+money(x.price)+" · "+(item?.remaining==null?"Quantity untracked":item.remaining+" packs free"):"Choose a pack.";
}
function guide(){
 const all=val("bundleMode")==="all",pick=el("pickCount");
 pick.disabled=all;if(all)pick.value=parts.length;pick.max=all?12:Math.max(2,parts.length-1);
 const n=Number(pick.value),prices=parts.map(r=>Math.round(Number(pack(r.variant_id)?.price)*100)*r.quantity).sort((a,b)=>a-b);
 const lowest=prices.slice(0,n).reduce((a,b)=>a+b,0),price=Math.round(Number(val("bundlePrice"))*100);
 el("bundlePrice").required=checked("bundleEnabled");
 el("priceGuide").textContent=parts.length<2?"Choose at least two packs.":prices.some(x=>!x)?"Set missing pack prices before enabling.":!all&&parts.length<=n?"Add more choices or use fixed contents.":
 (all?"Regular total ":"Cheapest selection ")+money(lowest/100)+(price?(price<=lowest?" · "+(all?"Saving ":"Minimum saving ")+money((lowest-price)/100):" · Price too high"):"");
}
function rows(){
 el("bundleRows").innerHTML=parts.map((r,i)=>{
  const x=pack(r.variant_id);
  return '<div class="item pack-row"><div><b>'+esc(x?.title||"Missing pack")+'</b><p class="muted sm">'+esc(money(x?.price))+(ready(x)?"":" · Unavailable")+'</p></div><label class="field">Qty<input type="number" min="1" max="20" step="1" value="'+r.quantity+'" data-part="'+i+'" required></label><button type="button" class="button secondary" data-drop="'+i+'">Remove</button></div>';
 }).join("");choices("componentSearch","componentChoice");guide();
}
function edit(o=null){
 editing=o;el("comboEditor").reset();parts=(o?.components||[]).map(p=>({...p}));
 el("comboTitle").textContent=o?"Edit combo":"New combo";
 for(const [id,value] of Object.entries({comboLabel:o?.label,comboTelugu:o?.telugu,bundlePrice:o?.price,bundleLimit:o?.order_limit??5,bundleStart:o?.starts_on,bundleEnd:o?.ends_on,pickCount:o?.pick_count??2,bundleMode:o&&o.pick_count<parts.length?"pick":"all"}))el(id).value=value??"";
 el("bundleCoupon").checked=!!o?.coupon_ok;el("bundleEnabled").checked=!!o?.enabled;rows();
}
function list(){
 const day=todayIndia();
 el("savedBundles").innerHTML=offers.map(o=>{
  const state=!o.enabled?"Draft / paused":!settings.combos_enabled?"Catalogue switch off":o.starts_on&&day<o.starts_on?"Scheduled":o.ends_on&&day>o.ends_on?"Ended":
   o.components.filter(x=>ready(pack(x.variant_id))&&(stock.get(x.variant_id)?.remaining??Infinity)>=x.quantity).length<o.pick_count?"Short of stock":"Enabled";
  return '<article class="reward-admin-card"><b>'+esc(o.label)+'</b><p>'+esc(state)+' · '+esc(money(o.price))+' · '+(o.pick_count===o.components.length?"Fixed":"Choose "+o.pick_count+" of "+o.components.length)+'</p><div class="actions"><button type="button" class="button secondary" data-edit-combo="'+o.id+'">Edit</button>'+(o.enabled?'<button type="button" class="button secondary" data-pause-combo="'+o.id+'">Pause</button>':"")+'</div></article>';
 }).join("")||"No saved combos.";
}
async function fetchAll(table,key){
 const rows=[];for(let i=0;;i+=200){const r=await supabase.from(table).select("*").order(key).range(i,i+199);if(r.error)throw r.error;rows.push(...r.data);if(r.data.length<200)return rows;}
}
async function refreshReport(){
 const root=el("stockReport");
 try{
  const {data,error}=await supabase.rpc("owner_stock_report");if(error)throw error;
  const title=id=>esc(pack(id)?.title||"Removed pack");
  const waiting=data.waiting.map(x=>'<li>'+title(x.variant_id)+' · '+x.requests+' waiting</li>').join("");
  const recent=data.history.map(x=>'<li>'+title(x.variant_id)+' · '+x.alerts+' sent · '+x.opened+' read<br><small>'+esc(new Date(x.sent_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}))+' IST</small></li>').join("");
  root.innerHTML='<p>'+data.waiting.reduce((n,x)=>n+Number(x.requests),0)+' pending requests</p><ul>'+waiting+'</ul><details><summary>Recent inbox alerts (last 30 batches)</summary>'+(recent?'<ul>'+recent+'</ul>':'<p>No alerts sent yet.</p>')+'</details>';
 }catch{root.textContent="Alert totals unavailable. Refresh to retry.";}
}
export async function refreshCombos(focusPack){
 if(busy){if(typeof focusPack==="string")say("Stock update in progress. Select the pack again after it finishes.",true);return}
 const target=typeof focusPack==="string"?focusPack:null;
 lock(true);say("Checking stock and offers…");
 try{
  const [s,cat,items,combos]=await Promise.all([readSettings(),fetchCatalog(),fetchAll("pack_inventory","variant_id"),fetchAll("combo_offers","label")]);
  if(!s.catalogue_revision)throw Error("Catalogue upgrade is unavailable.");
  settings=s;stock=new Map(items.map(x=>[x.variant_id,x]));offers=combos;
  cache=cat.variants.map(x=>({...x,p:cat.products.find(p=>p.id===x.product_id)})).filter(x=>x.p).map(x=>({...x,title:x.p.name_en+" · "+x.size})).sort((a,b)=>a.title.localeCompare(b.title,"en",{numeric:true}));
  el("comboMaster").checked=s.combos_enabled;el("alertsMaster").checked=s.stock_alerts_enabled;
  if(target)el("stockSearch").value="";
  choices("stockSearch","stockVariant");edit();list();
  if(target){
   if(!pack(target)||!stock.has(target))throw Error("The selected pack is no longer in the inventory.");
   el("stockVariant").value=target;showStock();
  }
  await refreshReport();say("Stock and combo settings loaded.");
 }catch(e){settings=null;say(err(e)+" Refresh to retry.",true);}
 finally{
  lock(false);
  if(target&&settings&&!el("tab-combos").classList.contains("hide")){
   const field=el(el("trackStock").checked?"unitsLeft":"trackStock");
   field.focus();field.scrollIntoView({block:"center"});
  }
 }
}
async function save(rpc,args,notice){
 if(!settings||busy)return;lock(true);say("Saving…");
 try{
  const r=await supabase.rpc(rpc,args);if(r.error)throw r.error;
  if(rpc==="owner_pack_stock"){
   const updated=await supabase.from("pack_inventory").select("*").eq("variant_id",args.p_variant).single();if(updated.error)throw updated.error;
   stock.set(args.p_variant,updated.data);showStock();rows();
  }else if(rpc==="owner_catalogue_switches"){
   settings=await readSettings();el("comboMaster").checked=settings.combos_enabled;el("alertsMaster").checked=settings.stock_alerts_enabled;
  }else{offers=await fetchAll("combo_offers","label");if(!args.p_offer.pause_only||args.p_id===editing?.id)edit();}
  list();await refreshReport();say(notice);
 }catch(e){say(err(e)+" Refresh to confirm saved data.",true);}
 finally{lock(false);el("bundleStatus").scrollIntoView({block:"nearest"});}
}
export function initCombos(){
 el("reloadBundles").onclick=refreshCombos;
 el("priceDesk").onclick=()=>document.querySelector('[data-tab="products"]').click();
 el("bundleSwitches").onsubmit=e=>{e.preventDefault();if(confirm("Save public combo and inbox alert switches? Resuming alerts can notify waiting customers."))save("owner_catalogue_switches",{p_revision:settings.catalogue_revision,p_combos:checked("comboMaster"),p_alerts:checked("alertsMaster")},"Catalogue switches saved.");};
 el("stockSearch").oninput=()=>choices("stockSearch","stockVariant");el("stockVariant").onchange=showStock;
 el("trackStock").onchange=()=>el("unitsLeft").disabled=!checked("trackStock");
 el("inventoryForm").onsubmit=e=>{e.preventDefault();const id=val("stockVariant"),item=stock.get(id);if(!item)return;
  const n=checked("trackStock")?Number(val("unitsLeft")):null;
  if(confirm(pack(id).title+" · "+(n==null?"Turn off quantity limits?":"Save "+n+" available packs?")))save("owner_pack_stock",{p_variant:id,p_revision:item.revision,p_remaining:n,p_batch:val("stockBatch"),p_source:val("stockSource")},"Pack stock saved.");};
 el("componentSearch").oninput=()=>choices("componentSearch","componentChoice");
 el("componentAdd").onclick=()=>{const id=val("componentChoice");if(id&&parts.length<12){parts.push({variant_id:id,quantity:1});rows();}else el("priceGuide").textContent="Choose a new pack. Maximum 12 choices.";};
 el("bundleRows").onclick=e=>{if(e.target.dataset.drop!=null){parts.splice(Number(e.target.dataset.drop),1);rows();}};
 el("bundleRows").oninput=e=>{if(e.target.dataset.part!=null){parts[Number(e.target.dataset.part)].quantity=Number(e.target.value);guide();}};
 el("bundleMode").onchange=()=>{el("pickCount").value=2;guide();};
 for(const id of ["pickCount","bundlePrice","bundleEnabled"])el(id).oninput=guide;
 el("savedBundles").onclick=e=>{const id=e.target.dataset.editCombo||e.target.dataset.pauseCombo,o=offers.find(x=>x.id===id);if(!o)return;
  if(e.target.dataset.editCombo){edit(o);el("comboTitle").scrollIntoView();}else if(confirm("Pause "+o.label+" for new orders?"))save("owner_save_combo",{p_id:id,p_revision:o.revision,p_offer:{enabled:false,pause_only:true}},"Combo paused.");};
 el("clearCombo").onclick=()=>edit();
 el("comboEditor").onsubmit=e=>{e.preventDefault();
  if(parts.length<2){el("priceGuide").textContent="Add at least two packs.";return;}
  const p_offer={label:val("comboLabel"),telugu:val("comboTelugu"),price:val("bundlePrice")?Number(val("bundlePrice")):null,components:parts,pick_count:Number(val("pickCount")),order_limit:Number(val("bundleLimit")),coupon_ok:checked("bundleCoupon"),enabled:checked("bundleEnabled"),starts_on:val("bundleStart")||null,ends_on:val("bundleEnd")||null};
  if(confirm("Save "+p_offer.label+(p_offer.enabled?" as an enabled offer?":" as a draft?")))save("owner_save_combo",{p_id:editing?.id||crypto.randomUUID(),p_revision:editing?.revision||null,p_offer},"Combo saved.");};
}

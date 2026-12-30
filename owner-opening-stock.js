import {supabase,money,esc} from "./farm-core.js";

const stored=row=>row.remaining===null?"No limit":String(row.remaining);
const label=row=>row.name+" · "+row.size;
const validRow=r=>r&&typeof r.pack==="string"&&r.pack&&typeof r.revision==="string"&&r.revision&&
 typeof r.product==="string"&&r.product&&typeof r.size==="string"&&typeof r.name==="string"&&
 Number.isFinite(r.price)&&r.price>0&&(r.remaining===null||Number.isSafeInteger(r.remaining)&&r.remaining>=0);

export function initOpeningStock(afterSave){
 const el=id=>document.getElementById(id);
 const panel=el("openingStock"),list=el("countRows"),fields=el("countFields"),preview=el("countPreview");
 const reload=el("countReload"),review=el("countReview"),save=el("countSave"),back=el("countBack");
 const status=el("countStatus"),diff=el("countDiff"),summary=el("countSummary");
 let rows=[],draft=[],version=0,busy=false,loaded=false,dirty=false,active=true,blocked=false;
 function say(text,bad=false){
  status.className=bad?"error":"muted";status.textContent=text;
 }
 function clear(){
  version++;rows=[];draft=[];loaded=dirty=busy=false;
  fields.hidden=preview.hidden=true;reload.disabled=back.disabled=false;
  review.disabled=save.disabled=true;
  list.replaceChildren();diff.replaceChildren();summary.textContent="";say("");
 }
 function display(data,note=""){
  if(data?.open===true){blocked=true;closed();return;}
  if(data?.open!==false||!Array.isArray(data.rows)||!data.rows.every(validRow)||
    new Set(data.rows.map(r=>r.pack)).size!==data.rows.length)throw Error("Missing stock data");
  clear();rows=data.rows;loaded=true;
  const untracked=rows.filter(r=>r.remaining===null).length;
  say(note+(rows.length?rows.length+" eligible sizes · "+untracked+" without a quantity limit.":"No eligible sizes. Check pack prices, listing and product status."));
  list.innerHTML=rows.map(r=>'<label><span><b>'+esc(label(r))+'</b><small>'+esc(money(r.price))+' each · Saved '+esc(stored(r))+'</small></span>'+
    '<input type="text" inputmode="numeric" autocomplete="off" aria-label="'+esc("Available packs of "+label(r))+'" placeholder="—"></label>').join("");
  fields.hidden=!rows.length;update();
 }
 function update(){
  draft=[];dirty=false;let invalid=false;
  list.querySelectorAll("input").forEach((input,i)=>{
   const raw=input.value.trim(),row=rows[i];
   const ok=!raw||(/^\d{1,9}$/.test(raw)&&Number(raw)<=100000000);
   invalid||=!ok;dirty||=!!raw;
   const changed=ok&&!!raw&&Number(raw)!==row.remaining;
   input.setAttribute("aria-invalid",String(!ok));input.dataset.changed=String(changed);
   if(changed)draft.push({...row,units:Number(raw)});
  });
  review.disabled=invalid||busy||!draft.length;
  summary.textContent=invalid?"Use whole numbers from 0 to 100,000,000.":draft.length?
   draft.length+" changed · "+draft.reduce((n,x)=>n+x.units,0).toLocaleString("en-IN")+" packs across changed sizes":"No changes";
 }
 function closed(){
  clear();reload.disabled=true;say("Opening counts are closed while ordering is open. Use Inventory for ongoing stock changes.");
 }
 async function load(){
  if(!active||busy||blocked||!panel.open)return;
  clear();const token=version;busy=true;reload.disabled=true;say("Loading saved counts…");
  try{
   const {data,error}=await supabase.rpc("owner_opening_stock",{p_counts:null});
   if(token!==version||!active)return;
   if(error)throw error;
   display(data);
  }catch{
   if(!active||token!==version)return;
   clear();say("Could not load opening stock. Reload counts to try again.",true);
  }
 }
 list.oninput=update;
 panel.ontoggle=()=>{
  if(panel.open&&!loaded)void load();
  if(!panel.open&&!dirty&&!busy)clear();
 };
 reload.onclick=()=>{if(!dirty||confirm("Discard these entries and reload the saved counts?"))void load()};
 review.onclick=()=>{
  if(!active||busy||blocked||review.disabled)return;
  update();if(review.disabled)return;
  diff.innerHTML=draft.map(r=>'<li><span>'+esc(label(r))+' · '+esc(money(r.price))+'</span><b>'+esc(stored(r))+' → '+r.units+'</b></li>').join("");
  fields.hidden=true;preview.hidden=false;save.disabled=false;
  preview.scrollIntoView({block:"nearest"});back.focus({preventScroll:true});
 };
 back.onclick=()=>{
  if(!active||busy||blocked)return;
  preview.hidden=true;save.disabled=true;fields.hidden=false;update();
  list.querySelector('[data-changed=true]')?.focus();
 };
 save.onclick=async()=>{
  if(!active||busy||blocked||!draft.length||preview.hidden||save.disabled)return;
  const token=version,changes=draft;
  busy=true;reload.disabled=back.disabled=save.disabled=true;say("Saving counts…");
  try{
   const {data,error}=await supabase.rpc("owner_opening_stock",{p_counts:changes});
   if(!active||token!==version)return;
   if(error||data?.saved!==changes.length||!changes.every(r=>data.rows?.some(x=>x.pack===r.pack&&x.remaining===r.units&&x.revision!==r.revision)))throw Error();
   display(data,"Saved "+data.saved+(data.saved===1?" stock count. ":" stock counts. ")+"Products remain off sale. ");
   status.focus();
  }catch{
   if(!active||token!==version)return;
   // No automatic replay after a conflict or an uncertain network response.
   clear();say("Counts could not be confirmed. Reload and compare the saved quantities before entering changes again.",true);
   status.focus();return;
  }
  // Refresh the read-only reports without replacing the success receipt.
  busy=true;
  try{await afterSave()}finally{busy=false;if(active&&!blocked){reload.disabled=false;update()}}
 };
 supabase.auth.onAuthStateChange(event=>{
  if(event==="SIGNED_OUT"){active=false;clear();panel.open=false;}
 });
 return {refresh(open){
  if(!active)return;
  blocked=open!==false;
  if(blocked){closed();return;}
  if(busy)return;
  reload.disabled=false;
  if(dirty){say("Your unsaved changes are still here. Saving will recheck prices and stock.");return;}
  if(panel.open)void load();else clear();
 }};
}

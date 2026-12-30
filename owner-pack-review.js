import {supabase,esc,money,fetchCatalog} from "./farm-core.js";
import {workbook} from "./workbook.js?v=20261228c";
import {saveFile} from "./service-ui.js?v=20261230g";

const issues={
 category:"Category hidden",product:"Product hidden",size:"No pack size",price:"Price missing or invalid",
 listing:"Size hidden",stock:"Product marked out of stock",record:"Inventory record missing",
 empty:"Zero packs left",date:"No upcoming delivery date"
};
const limit=r=>!r.pack?"—":r.stock==="unlimited"?"No quantity limit":r.stock==="missing"?"Missing inventory":r.remaining+" packs left";
const reason=r=>r.issues.map(k=>issues[k]||"Review required").join(" · ")||"Pack ready";
const matches=(r,key)=>{
 switch(key){
  case "priced":return r.priced;
  case "blocked":return r.priced&&r.issues.length>0;
  case "ready":return !r.issues.length;
  case "unlimited":return r.priced&&r.stock==="unlimited";
  case "hidden":return r.issues.some(k=>["product","category","listing"].includes(k));
  case "inventory":return r.issues.some(k=>["stock","empty","record"].includes(k));
  case "price":return r.issues.includes("size")||r.issues.includes("price");
  case "date":return r.issues.includes("date");
  default:return true;
 }
};
const pageSize=8;
function download(rows,report){
 const head=["Category","Product","Telugu","Pack size","Saved price INR","Priced for launch","Pack readiness","Quantity tracking","Packs left","Next date IST","Checked IST"];
 const stamp=new Date(report.checked_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"});
 const lines=rows.map(r=>[r.category,r.name,r.telugu,r.size||"No pack",r.price??"",r.priced?"Yes":"No",
  reason(r),r.pack?r.stock:"",r.remaining??"",r.next_day||"",stamp]);
 saveFile(workbook([["Pack review",[head,...lines]]]),"Devi-Krupa-Pack-Review-"+report.day+".xlsx");
}
export function initPackReview(onPrice){
 const el=id=>document.getElementById(id);
 const panel=el("packReview"),list=el("packRows"),status=el("packStatus");
 const filter=el("packFilter"),query=el("packQuery"),category=el("packCategory"),tools=el("packTools");
 let report=null,sequence=0,page=0,visible=[],pending=false,active=true;
 function reset(){
  sequence++;report=null;visible=[];page=0;pending=false;
  list.replaceChildren();tools.hidden=true;el("packFigures").replaceChildren();
  el("packReload").disabled=false;el("packPage").hidden=true;
  status.textContent="";
 }
 function render(){
  if(!report)return;
  const words=query.value.trim().toLowerCase().split(/\s+/);
  visible=report.rows.filter(r=>{
   const text=[r.name,r.telugu,r.size,r.category].join(" ").toLowerCase();
   return matches(r,filter.value)&&(!category.value||category.value===r.category)&&words.every(w=>text.includes(w));
  });
  const start=page*pageSize,until=Math.min(start+pageSize,visible.length);
  status.textContent=visible.length?`Showing ${start+1}–${until} of ${visible.length} · Checked ${new Date(report.checked_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})} IST`:"No matches. Try All packs or clear the search.";
  el("packExport").disabled=!visible.length;
  el("packPage").hidden=visible.length<=pageSize;
  el("packPrev").disabled=!page;el("packNext").disabled=until===visible.length;
  el("packPosition").textContent=`${page+1} / ${Math.ceil(visible.length/pageSize)}`;
  list.innerHTML=visible.slice(start,until).map((r,index)=>{
   const button=(action,label)=>`<button class="button secondary" type="button" data-pack-action="${action}" data-row="${start+index}">${label}</button>`;
   const ok=!r.issues.length;
   return `<article>
    <div class="pr-title"><div><small>${esc(r.category)}</small><h4>${esc(r.name)} · ${esc(r.size||"No size")}</h4></div>
    <b>${r.price==null?"No price":esc(money(r.price))}</b></div>
    <div class="pr-quantity">${esc(limit(r))}${r.next_day?" · Next date "+esc(r.next_day):""}</div>
    <p class="${ok?"pr-pass":"pr-needed"}">${esc(reason(r))}</p>
    <div class="actions">${button("price",r.pack?"Price &amp; availability":"Add pack")}
    ${r.pack&&r.stock!=="missing"?button("quantity","Quantity"):""}
    ${r.issues.includes("category")?button("category","Homepage"):""}
    ${r.issues.includes("date")?button("date","Preferred Dates"):""}</div>
    </article>`;
  }).join("");
 }
 function filterRows(){page=0;render()}
 async function load(){
  if(!active||!panel.open||pending)return;
  reset();const token=sequence;pending=true;
  el("packReload").disabled=true;status.textContent="Checking prices and quantities…";
  try{
   const {data,error}=await supabase.rpc("owner_pack_review");
   if(token!==sequence)return;
   if(error||!Array.isArray(data?.rows)||!data.checked_at)throw Error();
   report=data;
   const rows=data.rows;
   const count=key=>rows.filter(r=>matches(r,key)).length;
   el("packFigures").innerHTML=[["Priced",count("priced")],["Pack ready",count("ready")],["Priced but blocked",count("blocked")],["Priced, no limit",count("unlimited")]]
    .map(([label,n])=>`<div><b>${n}</b><span>${label}</span></div>`).join("");
   const previous=category.value;
   const names=[...new Set(rows.map(r=>r.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
   category.replaceChildren(new Option("All categories",""),...names.map(n=>new Option(n,n)));
   if(names.includes(previous))category.value=previous;
   tools.hidden=false;render();
  }catch{
   if(token===sequence){reset();status.textContent="Pack review unavailable. Reload to try again. Your settings have not changed."}
  }finally{if(token===sequence){pending=false;el("packReload").disabled=false}}
 }
 panel.ontoggle=()=>{if(panel.open){if(!report)void load()}else reset()};
 el("packReload").onclick=load;
 query.oninput=filterRows;category.onchange=filter.onchange=filterRows;
 el("packClear").onclick=()=>{query.value="";filter.value="all";category.value="";filterRows()};
 el("packExport").onclick=()=>{if(report&&visible.length)download(visible,report)};
 function move(step){page+=step;render();status.focus()}
 el("packPrev").onclick=()=>move(-1);
 el("packNext").onclick=()=>move(1);
 list.onclick=async e=>{
  const b=e.target.closest("[data-pack-action]");if(!b||!active||!report)return;
  const row=visible[Number(b.dataset.row)],act=b.dataset.packAction;
  const tab=k=>document.querySelector('#tabs [data-tab="'+k+'"]');
  if(act==="quantity"){
   const t=tab("combos");t.dataset.stockPack=row.pack;t.click();delete t.dataset.stockPack;
  }else if(act==="price"){
   const token=sequence;b.disabled=true;
   try{
    const snapshot=await fetchCatalog();
    if(token!==sequence||!b.isConnected||!panel.open||el("tab-launch").classList.contains("hide"))return;
    if(!snapshot.products.some(p=>p.id===row.product)||row.pack&&!snapshot.variants.some(v=>v.id===row.pack&&v.product_id===row.product))throw Error();
    tab("products").click();onPrice(row.product,snapshot);
    const line=Array.from(document.querySelectorAll("#variantEditor [data-variant-id]")).find(x=>x.dataset.variantId===row.pack);
    (line?.querySelector("[data-price]")||el("newSize"))?.focus();
   }catch{if(token===sequence)status.textContent="Could not confirm the selected pack. Reload and try again."}
   finally{b.disabled=false}
  }else tab(act==="category"?"homepage":"dates").click();
 };
 supabase.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT"){active=false;reset();panel.open=false;category.replaceChildren();query.value=""}});
 return {refresh(){reset();if(panel.open)void load()}};
}

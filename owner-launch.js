import {supabase, $, esc, money, err, message, readSettings, fetchCatalog, todayIndia} from "./farm-core.js";
import {isStoreHost, storeOrigin} from "./store-host.js";

export function readinessRows(r) {
  const slots=Array.isArray(r.slots) ? r.slots : [];
  const payments=[r.payments?.upi && "UPI",r.payments?.bank && "Bank transfer"].filter(Boolean);
  return [
    [r.packs > 0,"Products & Prices",r.packs > 0 ? r.packs+" available "+(r.packs===1?"pack":"packs")+" across "+r.products+" "+(r.products===1?"product":"products") : "Price at least one pack and mark both the product and pack available.","products"],
    [r.fee!=null && Number(r.fee)>=0,"Delivery fee",r.fee==null ? "Enter the fee in rupees, or 0 for free delivery." : money(r.fee)+" per delivery","settings"],
    [slots.length>0 && slots.every(s=>typeof s==="string" && !!s.trim()),"Delivery slots",slots.join(" · ") || "Add at least one delivery slot.","settings"],
    [payments.length>0,"Payment Settings",payments.join(" · ") || "Save a payee name and enable UPI or bank transfer. You can do this before opening orders.","payments"],
    [r.drivers>0,"Delivery staff",r.drivers ? r.drivers+" delivery "+(r.drivers===1?"account":"accounts") : "Assign a delivery role to a registered staff account.","staff"],
    [r.vehicles>0,"Vehicles",r.vehicles ? r.vehicles+" active "+(r.vehicles===1?"vehicle":"vehicles") : "Register an active vehicle for dispatch.","staff"]
  ];
}
export function pendingStock({products,variants}) {
  const enabled=new Map();
  for(const v of variants) {
    const paise=Number(v.price)*100;
    if(v.available && paise>0 && Math.abs(paise-Math.round(paise))<0.00001)
      enabled.set(v.product_id,(enabled.get(v.product_id)||0)+1);
  }
  return products.filter(p=>p.active && !p.availability && enabled.has(p.id))
    .map(p=>({id:p.id,name:p.name_en,packs:enabled.get(p.id)}));
}
let state=null, busy=false, editStock;
const showStockReview = async () => {
  const area=$("#stockReview"),links=$("#stockLinks");
  area.classList.add("hide");
  links.replaceChildren();
  try {
    const snapshot=await fetchCatalog();
    const rows=pendingStock(snapshot);
    for(const p of rows){
      const line=document.createElement("div"),label=document.createElement("span"),button=document.createElement("button");
      line.className="item";
      label.textContent=p.name+" · "+p.packs+(p.packs===1?" priced pack":" priced packs");
      button.type="button";button.className="button secondary";button.textContent="Review stock";
      button.setAttribute("aria-label","Review stock for "+p.name);
      button.addEventListener("click",()=>{selectTab("products");editStock(p.id,snapshot);});
      line.append(label,button);links.append(line);
    }
    area.classList.toggle("hide",!rows.length);
  }catch{
    links.textContent="The stock list could not load. Refresh checks or open Products & Prices.";
    area.classList.remove("hide");
  }
};
const selectTab = key => document.querySelector('#tabs [data-tab="'+key+'"]')?.click();
export function updateStoreStatus(open) {
  $("#prelaunchStatus").textContent=open ?
    "Ordering is open on the production store. Use Launch to pause new requests." :
    "New orders are closed. Use Launch to review the saved settings.";
}
function updateAction() {
  const btn=$("#storeAction");
  btn.textContent=state?.open ? "Pause new orders" : "Open ordering";
  btn.disabled=busy || !state || !isStoreHost() || (!state.open &&
    (!readinessRows(state).every(row=>row[0]) || !$("#launchConfirm").checked));
  $("#refreshLaunch").disabled=busy;
}
function show(r) {
  state=r;
  const rows=readinessRows(r);
  const ready=rows.filter(x=>x[0]).length;
  updateStoreStatus(r.open);
  $("#launchSummary").textContent=(r.open ? "Open" : "Closed")+" · "+ready+" of "+rows.length+" checks ready";
  $("#launchChecks").innerHTML=rows.map(([ok,title,details,tab])=>
    '<div class="launch-line"><strong class="'+(ok?'done':'todo')+'">'+(ok?"Ready":"Set up")+'</strong><div><b>'+esc(title)+'</b><p>'+esc(details)+'</p></div><button type="button" class="button secondary" data-setup="'+tab+'" aria-label="Edit '+esc(title)+'">Edit</button></div>'
  ).join("");
  $("#launchDates").classList.toggle("hide",!r.waiting_dates);
  $("#launchDatesText").textContent=r.waiting_dates+" "+(r.waiting_dates===1?"priced product needs":"priced products need")+" a delivery date before customers can order.";
  $("#launchHost").textContent=isStoreHost() ? "Production store · "+storeOrigin :
    "Preview only. Open the Launch tab on your published Netlify site to start taking orders.";
  $("#launchAuth").textContent=isStoreHost() ? "Use "+storeOrigin+"/account.html as the allowed email redirect in Supabase. Test signup and password recovery on this address." : "";
  $("#launchConfirm").checked=false;
  $("#confirmRow").classList.toggle("hide",r.open || !isStoreHost());
  $("#pauseHint").classList.toggle("hide",!r.open);
}
export async function refreshLaunch() {
  if(busy)return;
  busy=true;state=null;updateAction();
  $("#launchSummary").textContent="Checking saved settings…";
  $("#launchChecks").replaceChildren();
  $("#stockReview").classList.add("hide");
  try {
    const {data,error}=await supabase.rpc("owner_store_readiness");
    if(error)throw error;
    if(typeof data?.open!=="boolean")throw Error("Missing store status.");
    show(data);
    const [settings]=await Promise.all([readSettings(),showStockReview()]);
    $("#plannedLaunchDate").value=settings.planned_launch_date||"";
    $("#saveLaunchPlan").disabled=false;
    $("#launchPlanStatus").textContent=settings.planned_launch_date?"Saved planned date: "+settings.planned_launch_date:"No launch date selected.";
  } catch(e) {
    $("#launchSummary").textContent="Could not check the store. Refresh to retry.";
    message(err(e),"error");
  } finally {busy=false;updateAction();}
}
async function changeOrdering() {
  if(!state || busy || !isStoreHost() || $("#storeAction").disabled)return;
  const open=!state.open;
  if(open && (!isStoreHost() || !$("#launchConfirm").checked || !readinessRows(state).every(row=>row[0])))return;
  if(!confirm(open ? "Open order requests on "+storeOrigin+" for the available packs? Customers must wait for your approval before paying." :
    "Pause new orders and approvals? Existing accepted orders, receipts and deliveries will remain available."))return;
  busy=true;updateAction();
  try {
    const {data,error}=await supabase.rpc("change_store_ordering",{p_open:open,p_expected_open:state.open});
    if(error)throw error;
    if(data!==open)throw Error("Store status could not be confirmed. Refresh before trying again.");
    updateStoreStatus(open);
    message(open?"Order requests are open on the production store.":"New orders and approvals are paused.");
  } catch(e) {message(err(e),"error");}
  finally {busy=false;await refreshLaunch();}
}
export function initLaunch(onEditStock) {
  editStock=onEditStock;
  $("#launchPlanForm").addEventListener("submit",async e=>{e.preventDefault();const b=$("#saveLaunchPlan");const date=$("#plannedLaunchDate").value||null;if(date&&date<todayIndia()){message("Choose today or a future launch date.","error");return;}b.disabled=true;try{const {data,error}=await supabase.from("settings").update({planned_launch_date:date}).eq("id",1).select("planned_launch_date").single();if(error)throw error;$("#launchPlanStatus").textContent=data.planned_launch_date?"Saved planned date: "+data.planned_launch_date:"Launch date cleared.";message("Launch plan saved. Ordering and payment status unchanged.");}catch(e){message(err(e),"error");}finally{b.disabled=false;}});
  $("#refreshLaunch").addEventListener("click",refreshLaunch);
  $("#storeAction").addEventListener("click",changeOrdering);
  $("#launchConfirm").addEventListener("change",updateAction);
  $("#tab-launch").addEventListener("click",e=>{
    const button=e.target.closest("[data-setup]");
    if(button)selectTab(button.dataset.setup);
  });
}

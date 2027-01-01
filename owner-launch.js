import {supabase, $, esc, money, err, message, readSettings, fetchCatalog, todayIndia} from "./farm-core.js";
import {initPlanReview} from "./owner-plan-review.js?v=20261231a";
import {initOpeningStock} from "./owner-opening-stock.js?v=20261230j";
import {initDeliveryReview} from "./owner-delivery-review.js?v=20270102a";
import {deliverySlots,morningWindow} from "./plan-billing.js?v=20261229e";
import {initPackReview} from "./owner-pack-review.js?v=20261230h";
import {isStoreHost, storeOrigin} from "./store-host.js";

export function readinessRows(r) {
  const slots=Array.isArray(r.slots) ? r.slots : [];
  const review=r.review;
  const hasLicence=r.fssai===true && review?.fssai===true;
  const gst=review?.gst;
  const confirmed=review?.ready===true && review.confirmed===true && review.unresolved===0;
  const payments=[r.payments?.upi && "UPI",r.payments?.bank && "Bank transfer"].filter(Boolean);
  return [
    [r.packs > 0,"Products & Prices",r.packs > 0 ? r.packs+" available "+(r.packs===1?"pack":"packs")+" across "+r.products+" "+(r.products===1?"product":"products") : "Price at least one pack and mark both the product and pack available.","products"],
    [r.fee!=null && Number(r.fee)>=0,"Delivery fee",r.fee==null ? "Enter the fee in rupees, or 0 for free delivery." : money(r.fee)+" base fee. Review the charge switch and offers above.","delivery"],
    [r.scheduleValid!==false && slots.length>0 && slots.every(s=>typeof s==="string" && !!s.trim()),"Delivery slots",r.scheduleValid===false?"Check the one-time slots and prepaid morning window.":slots.join(" · ") || "Add a one-time delivery window.","delivery"],
    [r.area_ready===true,"Delivery area",r.area_ready?"Mancherial boundary and postal PIN codes approved.":"Mark and approve the route and the PIN codes it covers.","area"],
    [hasLicence,"FSSAI record",hasLicence?"A dated certificate is on file. Verify its details with the issuing authority.":"Add a current FSSAI certificate with issue and expiry dates.","documents"],
    [gst==="documented","GST applicability",gst==="documented"?"Non-GST basis recorded. GST collection remains off.":gst==="required"?"GST is marked required. Taxable checkout is unavailable. Keep sales closed.":"Review GST with your adviser and record the decision and its basis. GST collection stays off.","compliance"],
    [confirmed,"Compliance review",confirmed?"The owner confirmed the current records. This does not verify the licences.":review?.unresolved>0?review.unresolved+" other registration checks need attention. Resolve them and confirm the updated register.":!review?"Review unavailable. Refresh before enabling collection.":"Check all applicable registrations and confirm the latest review. The FSSAI and GST checks must pass.","compliance"],
    [payments.length>0,"Payment Settings",payments.join(" · ") || "After compliance review, verify receiving details and approve UPI or bank transfer separately.","payments"],
    [r.drivers>0,"Delivery staff",r.drivers ? r.drivers+" delivery "+(r.drivers===1?"account":"accounts") : "Check the employee’s confirmed email and grant delivery access.","staff","staffEmail"],
    [r.vehicles>0,"Vehicles",r.vehicles ? r.vehicles+" active "+(r.vehicles===1?"vehicle":"vehicles") : "Register an active vehicle for dispatch.","staff","plate"]
  ];
}
export function stockRows({products,variants,inventory=[]}) {
  const counts=new Map(inventory.map(i=>[i.variant_id,i.remaining]));
  const enabled=new Map();
  for(const v of variants) {
    const paise=Number(v.price)*100;
    if(!v.available || !Number.isFinite(paise) || paise<=0 || Math.abs(paise-Math.round(paise))>=0.00001)continue;
    if(!enabled.has(v.product_id))enabled.set(v.product_id,[]);
    enabled.get(v.product_id).push({id:v.id,size:v.size,price:Number(v.price),remaining:counts.get(v.id)});
  }
  return products.filter(p=>p.active && enabled.has(p.id))
    .map(p=>({id:p.id,name:p.name_en,available:p.availability,dated:!!p.requires_preferred_date,
      packs:enabled.get(p.id).sort((a,b)=>a.price-b.price || String(a.id).localeCompare(String(b.id)))}));
}
export function parseFee(input) {
  const value=String(input).trim();
  if(!/^\d+(\.\d{1,2})?$/.test(value) || !Number.isSafeInteger(Math.round(Number(value)*100)))
    throw Error("Enter a non-negative fee with up to two decimal places. Enter 0 for free delivery.");
  return Number(value);
}
let state=null, busy=false, editStock, stockSaved, feeSaved, packReview, deliveryReview, openingStock, planReview;
function setupResult(text,failed=false) {
  const box=$("#setupResult");
  box.className=failed?"error":"success";
  box.textContent=text;
  if(text && !busy)box.scrollIntoView({block:"nearest"});
}
async function saveSetup(prompt,write) {
  if(busy || !state || state.open || !confirm(prompt))return;
  busy=true;
  $("#launchConfirm").checked=false;
  updateAction();
  setupResult("Saving…");
  try {
    const result=await write();
    busy=false;
    await refreshLaunch();
    setupResult(result);
  } catch(e) {
    busy=false;
    setupResult(err(e),true);
  } finally {busy=false;updateAction();}
}
async function stockSnapshot() {
  const [snapshot,inventory]=await Promise.all([fetchCatalog(),supabase.from("pack_inventory").select("variant_id,remaining")]);
  if(inventory.error)throw inventory.error;
  return {...snapshot,inventory:inventory.data};
}
function countLabel(v){
  return v.remaining===null?"No quantity limit":Number.isSafeInteger(v.remaining)&&v.remaining>=0?
    (v.remaining===0?"Sold out":v.remaining+" left"):"Count unavailable";
}
function changeStock(p) {
  const available=!p.available;
  const packs=p.packs.map(v=>v.size+" · "+money(v.price)+" · "+countLabel(v)).join("\n");
  const warning=available&&p.packs.some(v=>v.remaining===null)?"\nSizes without a limit can be ordered without a stock cap. Cancel to count them first.":"";
  return saveSetup("Mark "+p.name+(available?" in stock":" out of stock")+" for these packs?\n"+packs+warning+"\nEnabled restock alerts may be sent. This will not open checkout.",async()=>{
    const [settings,snapshot]=await Promise.all([readSettings(),stockSnapshot()]);
    const latest=stockRows(snapshot).find(row=>row.id===p.id);
    if(settings.ordering_open!==false || JSON.stringify(latest)!==JSON.stringify(p))
      throw Error("The store, product or stock count changed. Refresh checks and review the packs again.");
    const {data,error}=await supabase.from("products").update({availability:available})
      .eq("id",p.id).eq("active",true).eq("availability",p.available).select("id,availability").maybeSingle();
    if(error)throw error;
    if(!data || data.availability!==available)throw Error("Stock could not be confirmed. Refresh checks before trying again.");
    stockSaved(p.id,available);
    return p.name+(available?" is now in stock.":" is now out of stock.");
  });
}
async function saveFee(e) {
  e.preventDefault();
  if(busy || !state || state.open)return;
  const previous=state.fee;
  let amount;
  try {amount=parseFee($("#launchFee").value);}
  catch(error){setupResult(err(error),true);return;}
  if(previous!=null && Number(previous)===amount){setupResult("This fee is already saved.");return;}
  const label=amount===0?"free delivery":money(amount)+" per one-time order";
  await saveSetup("Set "+label+" for new one-time orders? Prepaid delivery stays free.",async()=>{
    let query=supabase.from("settings").update({delivery_fee:amount}).eq("id",1).eq("ordering_open",false);
    query=previous==null?query.is("delivery_fee",null):query.eq("delivery_fee",previous);
    const {data,error}=await query.select("delivery_fee").maybeSingle();
    if(error)throw error;
    if(data?.delivery_fee==null || Number(data.delivery_fee)!==amount)
      throw Error("The delivery fee or store status changed. Refresh checks before trying again.");
    feeSaved(amount);
    return amount===0?"Free delivery saved.":"Saved "+label+".";
  });
}
async function showStockReview() {
  const area=$("#stockReview"),links=$("#stockLinks");
  try {
    const snapshot=await stockSnapshot();
    const rows=stockRows(snapshot).filter(p=>!state.open || !p.available);
    links.replaceChildren();
    for(const p of rows){
      const card=document.createElement("article");
      card.className="launch-stock";
      card.innerHTML='<header><b>'+esc(p.name)+'</b><span class="tag'+(p.available?'':' pending')+'">'+
        (p.available?'In stock':'Out of stock')+'</span></header><div>'+
        p.packs.map(v=>'<div class="launch-pack"><span>'+esc(v.size)+' · '+esc(countLabel(v))+'</span><b>'+esc(money(v.price))+'</b></div>').join("")+
        (p.dated?'<p>Requires a published delivery date.</p>':'')+'</div>';
      const actions=document.createElement("div");
      actions.className="actions";
      function addButton(title,secondary,handler){
        const b=document.createElement("button");
        b.type="button";b.className=secondary?"button secondary":"button";b.textContent=title;
        b.setAttribute("aria-label",title+" for "+p.name);
        b.addEventListener("click",handler);
        actions.append(b);
      }
      if(!state.open)addButton(p.available?"Mark out of stock":"Mark in stock",p.available,()=>changeStock(p));
      addButton("Edit packs",true,()=>{selectTab("products");editStock(p.id,snapshot);});
      card.append(actions);
      links.append(card);
    }
    $("#stockTitle").textContent=state.open?"Priced packs awaiting availability":"Stock and pack prices";
    area.classList.toggle("hide",!rows.length);
  }catch{
    links.textContent="The stock list could not load. Refresh checks or open Products & Prices.";
    area.classList.remove("hide");
  }
}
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
  $("#saveLaunchFee").disabled=$("#launchFee").disabled=busy || !state || state.open;
  for(const b of document.querySelectorAll("#stockLinks button"))b.disabled=busy || !state;
}
function show(r) {
  state=r;
  const input=$("#launchFee"),saved=String(r.fee??"");
  if(input.dataset.saved!==saved || r.open)input.value=saved;
  input.dataset.saved=saved;
  $("#quickFeeForm").classList.toggle("hide",r.open);
  const rows=readinessRows(r);
  const ready=rows.filter(x=>x[0]).length;
  updateStoreStatus(r.open);
  $("#launchSummary").textContent=(r.open ? "Open" : "Closed")+" · "+ready+" of "+rows.length+" checks ready";
  $("#launchReview").hidden=false;
  $("#launchStock").textContent=Number.isInteger(r.priced)
    ? r.priced+" priced packs · "+r.packs+" orderable · "+r.unavailable+" hidden or unavailable. Check category visibility, product status and remaining stock."
    : "Check stock, category visibility and delivery dates.";
  $("#launchLicence").textContent=r.fssai?"FSSAI document on file and within its dates. Verify the licence and business details.":"No current dated FSSAI document on file. Verify the licence and add the document before launch.";
  $("#launchChecks").innerHTML=rows.map(([ok,title,details,tab,field])=>
    '<div class="launch-line"><strong class="'+(ok?'done':'todo')+'">'+(ok?"Ready":"Set up")+'</strong><div><b>'+esc(title)+'</b><p>'+esc(details)+'</p></div><button type="button" class="button secondary" data-setup="'+tab+'" data-field="'+(field||"")+'" aria-label="Edit '+esc(title)+'">Edit</button></div>'
  ).join("");
  $("#launchDates").classList.toggle("hide",!r.waiting_dates);
  $("#launchDatesText").textContent=r.waiting_dates+" "+(r.waiting_dates===1?"priced product needs":"priced products need")+" a delivery date before customers can order.";
  $("#launchHost").textContent=isStoreHost() ? "Production store · "+storeOrigin :
    "Preview only. Open the Launch tab on your published Netlify site to start taking orders.";
  $("#launchAuth").textContent=isStoreHost() ? "In Supabase Auth URL Configuration, set the Site URL and allowed redirect to "+storeOrigin+"/account.html. Test verification and password reset with fresh emails." : "";
  $("#launchConfirm").checked=false;
  $("#confirmRow").classList.toggle("hide",r.open || !isStoreHost());
  $("#pauseHint").classList.toggle("hide",!r.open);
}
export async function refreshLaunch() {
  if(busy)return;
  busy=true;state=null;updateAction();
  packReview?.refresh();
  deliveryReview?.reset();
  planReview?.reset();
  $("#launchSummary").textContent="Checking saved settings…";
  $("#launchChecks").replaceChildren();$("#launchReview").hidden=true;
  $("#stockReview").classList.add("hide");
  $("#quickFeeForm").classList.add("hide");
  setupResult("");
  try {
    const {data,error}=await supabase.rpc("owner_store_readiness");
    if(error)throw error;
    if(typeof data?.open!=="boolean")throw Error("Missing store status.");
    const settings=await readSettings();
    if(JSON.stringify(settings.delivery_slots)!==JSON.stringify(data.slots)||
      (Object.hasOwn(settings,"delivery_fee")&&settings.delivery_fee!==data.fee)||
      settings.ordering_open!==data.open)throw Error("Delivery or store settings changed. Refresh checks.");
    try{deliverySlots(settings);morningWindow(settings);data.scheduleValid=true;}
    catch{data.scheduleValid=false;}
    show(data);
    deliveryReview?.load(data,settings);
    planReview?.load(data,settings);
    openingStock?.refresh(data.open);
    await showStockReview();
    const date=$("#plannedLaunchDate"),saved=settings.planned_launch_date||"";
    if(date.dataset.saved!==saved)date.value=saved;
    date.dataset.saved=saved;
    $("#saveLaunchPlan").disabled=false;
    $("#launchPlanStatus").textContent=settings.planned_launch_date?"Saved planned date: "+settings.planned_launch_date:"No launch date selected.";
  } catch(e) {
    state=null;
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
export function initLaunch(onEditStock,onStockSaved,onFeeSaved) {
  editStock=onEditStock;
  packReview=initPackReview(onEditStock);
  deliveryReview=initDeliveryReview();
  openingStock=initOpeningStock(refreshLaunch);
  planReview=initPlanReview(refreshLaunch);
  stockSaved=onStockSaved;
  feeSaved=onFeeSaved;
  $("#quickFeeForm").addEventListener("submit",saveFee);
  $("#launchPlanForm").addEventListener("submit",async e=>{e.preventDefault();const b=$("#saveLaunchPlan");const date=$("#plannedLaunchDate").value||null;if(date&&date<todayIndia()){message("Choose today or a future launch date.","error");return;}b.disabled=true;try{const {data,error}=await supabase.from("settings").update({planned_launch_date:date}).eq("id",1).select("planned_launch_date").single();if(error)throw error;$("#launchPlanStatus").textContent=data.planned_launch_date?"Saved planned date: "+data.planned_launch_date:"Launch date cleared.";message("Launch plan saved. Ordering and payment status unchanged.");}catch(e){message(err(e),"error");}finally{b.disabled=false;}});
  $("#refreshLaunch").addEventListener("click",refreshLaunch);
  $("#storeAction").addEventListener("click",changeOrdering);
  $("#launchConfirm").addEventListener("change",updateAction);
  $("#tab-launch").addEventListener("click",e=>{
    const button=e.target.closest("[data-setup]");
    if(button){
      if(button.dataset.setup==="compliance"){
        const services=document.querySelector('#tabs [data-tab="services"]');
        services.dataset.focus="compliance";services.click();delete services.dataset.focus;
        return;
      }
      selectTab(button.dataset.setup);
      if(button.dataset.field)document.getElementById(button.dataset.field)?.focus();
    }
  });
}

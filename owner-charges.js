import {supabase,$,esc,err,readSettings,setBusy,money,todayIndia} from "./farm-core.js";
import {paise,rupees,numberOf} from "./billing.js";
import {deliveryCharge,orderExtras} from "./plan-billing.js?v=20261228c";
let state=null,busy=false,ledgerBusy=false,ledger=null,afterSave=()=>{};
const el=id=>document.getElementById(id);
const fields=[["chargeDeliveryEnabled","delivery_fee_enabled"],["chargeHandlingEnabled","handling_enabled"],["chargeSurgeEnabled","surge_enabled"],["chargeDonationEnabled","donation_enabled"]];
const amounts=[["chargeDeliveryFee","delivery_fee"],["chargeHandlingFee","handling_fee"],["chargeSurgeFee","surge_fee"],["chargeDonationAmount","donation_amount"]];
function status(id,text,failed=false){const x=el(id);x.textContent=text;x.className=failed?"error":"muted";}
function amount(id){
 const f=el(id),v=f.value.trim();
 if(!/^\d+(\.\d{1,2})?$/.test(v)||!f.validity.valid||Number(v)>99999999.99)throw Error("Enter valid rupee amounts with up to two decimal places.");
 return Number(v);
}
function formValues(){
 const o={};for(const [id,key] of fields)o[key]=el(id).checked;for(const [id,key] of amounts)o[key]=amount(id);
 o.surge_from=el("chargeSurgeFrom").value||null;o.surge_until=el("chargeSurgeUntil").value||null;
 if(o.handling_enabled&&!o.handling_fee||o.donation_enabled&&!o.donation_amount||o.surge_enabled&&(!o.surge_fee||!o.surge_from||!o.surge_until)||o.surge_from&&o.surge_until&&o.surge_from>o.surge_until)
 throw Error("Enabled extras need a positive amount. Select a valid inclusive date window for surge.");
 return o;
}
function preview(){
 const box=el("chargePreview");
 try{
  const p={...state,...formValues()},subtotal=Math.round(amount("chargeTestSubtotal")*100),day=el("chargeTestDay").value;
  if(!day)throw Error("Choose a delivery date.");
  const d=deliveryCharge("once",subtotal,paise(p.delivery_fee),p,day),x=orderExtras("once",p,day,el("chargeTestOptIn").checked);
  box.innerHTML=[["Products",subtotal],["Delivery",d.fee],["Handling",x.handling],["High-demand surge",x.surge],["Optional contribution",x.donation],["Total before coupon",subtotal+d.fee+x.handling+x.surge+x.donation]].map(([k,v])=>'<div class="item"><span>'+esc(k)+'</span><b>'+esc(rupees(v))+'</b></div>').join("");
 }catch(e){box.textContent=err(e);}
}
function fill(s){
 if(!s?.charge_revision)throw Error("Business charge database upgrade not yet available.");
 state=s;for(const [id,key] of fields)el(id).checked=s[key]===true;
 for(const [id,key] of amounts)el(id).value=s[key]??"";
 el("chargeSurgeFrom").value=s.surge_from||"";el("chargeSurgeUntil").value=s.surge_until||"";
 el("chargeFields").disabled=false;preview();
}
async function all(query){const rows=[];for(let n=0;;n+=200){const {data,error}=await query().range(n,n+199);if(error)throw error;rows.push(...data);if(data.length<200)return rows;}}
function donationMode(){const refund=el("donationKind").value==="donation_refund";el("donationInvoiceRow").classList.toggle("hide",!refund);el("donationInvoice").required=refund;}
async function refreshLedger(){
 if(ledgerBusy)return;ledgerBusy=true;ledger=null;el("donationFields").disabled=true;el("donationRefresh").disabled=true;status("donationLedgerStatus","Checking verified contributions and journal…");
 try{
  const [bills,entries]=await Promise.all([
   all(()=>supabase.from("billing_documents").select("order_id,serial_no,settled_at,donation_amount,donation_refunded").eq("kind","invoice").gt("donation_amount",0).order("serial_no",{ascending:false})),
   all(()=>supabase.from("donation_entries").select("id,kind,booked_on,amount,note,invoice_order").order("booked_on",{ascending:false}).order("id"))]);
  const paid=bills.filter(x=>x.settled_at),received=paid.reduce((n,x)=>n+paise(x.donation_amount),0),distributed=entries.filter(x=>x.kind==="distribution").reduce((n,x)=>n+paise(x.amount),0),refunded=entries.filter(x=>x.kind==="donation_refund").reduce((n,x)=>n+paise(x.amount),0);
  ledger={bills:paid,available:received-distributed-refunded};
  el("donationStats").innerHTML=[["Verified contributions",received],["Recorded distribution",distributed],["Contribution refunds",refunded],["Funds held",ledger.available]].map(([k,v])=>'<div class="stat"><span>'+esc(k)+'</span><b>'+esc(rupees(v))+'</b></div>').join("");
  el("donationInvoice").replaceChildren(new Option("Select a verified contribution",""),...paid.filter(b=>paise(b.donation_amount)>paise(b.donation_refunded)).map(b=>new Option(numberOf({...b,kind:"invoice"})+" · "+rupees(paise(b.donation_amount)-paise(b.donation_refunded))+" unrefunded",b.order_id)));
  el("donationJournal").innerHTML=entries.slice(0,30).map(x=>'<div class="item"><span><b>'+esc(x.kind==="distribution"?"Distribution":"Contribution refund")+'</b><br>'+esc(x.booked_on)+' · '+esc(x.note)+'</span><strong>'+esc(money(x.amount))+'</strong></div>').join("")||'<p class="muted">No donation entries yet.</p>';
  status("donationLedgerStatus","Only verified receipts fund this ledger. Cash held by delivery staff is excluded until handover is verified.");el("donationFields").disabled=false;donationMode();
 }catch(e){status("donationLedgerStatus","Donation ledger unavailable. "+err(e),true);}
 finally{ledgerBusy=false;el("donationRefresh").disabled=false;}
}
export async function refreshCharges(){
 if(busy)return;busy=true;state=null;el("chargeFields").disabled=true;el("chargeRefresh").disabled=true;status("chargeStatus","Loading saved charges…");
 try{fill(await readSettings());status("chargeStatus","Saved charge settings loaded.");}
 catch(e){status("chargeStatus",err(e)+" No settings were changed.",true);}
 finally{busy=false;el("chargeRefresh").disabled=false;}
 await refreshLedger();
}
async function save(e){
 e.preventDefault();if(busy||!state)return;
 let v;try{v=formValues();}catch(e){status("chargeStatus",err(e),true);return;}
 if(!confirm("Save these charges for future one-time orders? Existing bills and prepaid plan terms will not change. Donations are voluntary and unselected at checkout."))return;
 busy=true;setBusy(el("chargeSave"),true);el("chargeFields").disabled=true;status("chargeStatus","Saving…");
 try{
  const args={p_delivery_enabled:v.delivery_fee_enabled,p_delivery_fee:v.delivery_fee,p_handling_enabled:v.handling_enabled,p_handling_fee:v.handling_fee,p_surge_enabled:v.surge_enabled,p_surge_fee:v.surge_fee,p_surge_from:v.surge_from,p_surge_until:v.surge_until,p_donation_enabled:v.donation_enabled,p_donation_amount:v.donation_amount,p_revision:state.charge_revision};
  const {data,error}=await supabase.rpc("owner_set_charges",args);if(error)throw error;fill(data);afterSave(data);status("chargeStatus","Saved and confirmed. Existing orders remain unchanged.");
 }catch(e){state=null;status("chargeStatus",err(e)+" Refresh before retrying.",true);}
 finally{busy=false;setBusy(el("chargeSave"),false);el("chargeFields").disabled=!state;}
}
async function record(e){
 e.preventDefault();if(ledgerBusy||!ledger)return;
 let n;try{n=amount("donationEntryAmount");}catch(e){status("donationLedgerStatus",err(e),true);return;}
 const kind=el("donationKind").value,note=el("donationEntryNote").value.trim(),invoice=kind==="donation_refund"?el("donationInvoice").value:null;
 const bill=ledger.bills.find(b=>b.order_id===invoice);
 if(n<=0||paise(n)>ledger.available||!note||kind==="donation_refund"&&(!bill||paise(n)>paise(bill.donation_amount)-paise(bill.donation_refunded))){status("donationLedgerStatus","Check the verified balance, amount, invoice and description.",true);return;}
 if(!confirm("Record "+money(n)+" already "+(kind==="distribution"?"distributed for community support":"returned to the donor")+"? This only records an actual completed transaction. It does not send money."))return;
 const args={p_kind:kind,p_amount:n,p_note:note,p_invoice:invoice},fingerprint=JSON.stringify(args);
 let id=crypto.randomUUID();try{const prior=JSON.parse(sessionStorage.getItem("dko_donation_entry")||"null");if(prior?.fingerprint===fingerprint)id=prior.id;sessionStorage.setItem("dko_donation_entry",JSON.stringify({fingerprint,id}));}catch{}
 ledgerBusy=true;el("donationFields").disabled=true;status("donationLedgerStatus","Recording…");
 try{const {error}=await supabase.rpc("record_donation_entry",{p_id:id,...args});if(error)throw error;try{sessionStorage.removeItem("dko_donation_entry");}catch{}el("donationForm").reset();}
 catch(e){ledger=null;status("donationLedgerStatus",err(e)+" Refresh and check the history before retrying. No automatic transfer occurred.",true);return;}
 finally{ledgerBusy=false;}
 await refreshLedger();
}
export function initCharges(callback=()=>{}){
 afterSave=callback;el("chargeTestDay").value=todayIndia();el("chargeRefresh").onclick=refreshCharges;el("chargeForm").onsubmit=save;el("chargeForm").addEventListener("input",preview);
 el("chargeTestSubtotal").addEventListener("input",preview);el("chargeTestDay").addEventListener("change",preview);el("chargeTestOptIn").addEventListener("change",preview);
 el("donationRefresh").onclick=refreshLedger;el("donationKind").onchange=donationMode;el("donationForm").onsubmit=record;
}

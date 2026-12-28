import {supabase,$,esc,session,role} from "./farm-core.js";
import {plans} from "./plan-billing.js";
import {paise,rupees,numberOf,displayDate,paymentLabel,methodLabel,billLink} from "./billing.js?v=20261228c";

const row=(label,n,strong=false)=>'<div class="bill-total'+(strong?' principal':'')+'"><span>'+esc(label)+'</span><b>'+esc(rupees(n))+'</b></div>';
const billDate=value=>'<time data-india-date="'+esc(value)+'">'+esc(displayDate(value))+'</time>';
function markup(d,parent){
 const receipt=d.kind==="receipt",count=receipt?1:d.visits;
 const lines=d.lines.map(item=>{
  const qty=item.quantity*count;
  return '<tr><td>'+esc(item.product)+'<small>'+esc(item.size)+'</small></td><td>'+qty+(count>1?'<small>'+item.quantity+' × '+count+'</small>':'')+'</td><td>'+rupees(paise(item.price))+'</td><td>'+rupees(paise(item.price)*qty)+'</td></tr>';
 }).join("");
 const term=d.plan?(plans[d.plan]||"Subscription")+(receipt?" · Visit "+d.visit+" of "+d.visits:" · "+d.visits+" deliveries"):"One-time order";
 const planTe=window.farmTelugu?.[plans[d.plan]]||"చందా";
 const termTe=d.plan?planTe+(receipt?" · "+d.visits+" డెలివరీల్లో "+d.visit+"వది":" · "+d.visits+" డెలివరీలు"):"ఒకసారి ఆర్డర్";
 const charged=new Set();let comboSaving=0;
 for(const item of d.lines)if(item.combo_id){
  comboSaving+=paise(item.price)*item.quantity;
  if(!charged.has(item.combo_id)){charged.add(item.combo_id);comboSaving-=paise(item.combo_price)*item.combo_units;}
 }
 const remainingDiscount=paise(d.discount)-comboSaving;
 const reduction=d.coupon?"Coupon "+d.coupon:receipt?"Offer and loyalty savings":"Plan discount";
 const totals=row("Products",paise(d.gross))+(paise(d.fee)?row("Delivery fee",paise(d.fee)):"")+
   (paise(d.handling_fee)?row("Handling charge",paise(d.handling_fee)):"")+(paise(d.surge_fee)?row("High-demand surcharge",paise(d.surge_fee)):"")+(paise(d.donation_amount)?row("Voluntary contribution",paise(d.donation_amount)):"")+
   (comboSaving?row("Combo savings",-comboSaving):"")+(remainingDiscount?row(reduction,-remainingDiscount):"")+(paise(d.reward)?row("Loyalty reward",-paise(d.reward)):"")+
   (paise(d.credit)?row("Previous delivery credit",-paise(d.credit)):"")+
   row(receipt?(paise(d.donation_amount)?"Original bill total":"Value of this delivery"):"Invoice total",paise(d.amount),true)+
   (paise(d.refunded)?row("Sales refund recorded",-paise(d.refunded)):"")+(paise(d.donation_refunded)?row("Contribution refund recorded",-paise(d.donation_refunded)):"")+
   row("Amount due",receipt||d.settled_at||d.cash_collected_at?0:paise(d.amount));
 return '<div class="bill-header"><div><strong>'+esc(d.business)+'</strong><p>Mancherial, Telangana</p><p>'+esc(d.contact||"")+'</p></div>'+
   '<div><h1>'+(receipt?'Delivery receipt':'Invoice')+'</h1><b>'+numberOf(d)+'</b><p>'+billDate(d.issued_at)+' · IST</p></div></div>'+
   '<div class="bill-parties"><div><small>Customer</small><b>'+esc(d.customer)+'</b><p>'+esc(d.address)+'</p></div>'+
   '<div><small data-en-label="'+esc(term)+'" data-te-label="'+esc(termTe)+'">'+esc(term)+'</small><b>'+esc(paymentLabel(d))+'</b><p><span data-ui>'+esc(methodLabel(d.payment_method))+'</span>'+
    (d.settled_at?' · '+billDate(d.settled_at):'')+'</p>'+
    (receipt?'<p><span data-ui>Invoice</span> '+numberOf(parent)+'</p>':'<p><span data-ui>'+(d.plan?'First delivery':'Scheduled delivery')+'</span> · '+billDate(d.delivery_date)+'</p>')+
   '</div></div><table><thead><tr><th>Product</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>'+lines+'</tbody></table>'+
   '<div class="bill-summary">'+totals+'</div><div class="bill-note">'+
   (d.payment_method==="cash"&&!d.settled_at?
    (d.cash_collected_at?"The driver recorded your cash payment. The owner will confirm the handover. Do not pay again.":"Pay the driver in cash only at delivery. No transfer or online payment is required."):
    receipt?'This delivery is covered by the original invoice. No further payment is due.':d.settled_at?'Payment is settled. Keep this invoice for your records.':'Payment has not been verified. If you already paid, wait for confirmation before paying again.')+
   (paise(d.donation_amount)?'<p>The voluntary contribution is recorded separately from product sales; no tax benefit is represented.</p>':'')+'<p>All amounts in Indian rupees. This document is for farm records and is not a GST tax invoice.</p></div>'+
   (receipt?'<div class="actions bill-parent">'+billLink(d.invoice_order)+'</div>':'');
}
let ended=false;
function block(text){
 $("#ownerBooks").replaceChildren();$("#billPaper").replaceChildren();$("#billPaper").classList.add("hide");
 $("#billState").textContent=text;$("#billState").classList.remove("hide");
 $("#printBill").disabled=true;document.title=window.farmLanguage?.translate("Farm bills")??"Farm bills";
}
window.addEventListener("farm:language",()=>{
 if($("#printBill").disabled&&["Farm bills",window.farmTelugu?.["Farm bills"]].includes(document.title))
  document.title=window.farmLanguage?.translate("Farm bills")??"Farm bills";
});
async function init(){
 const params=new URLSearchParams(location.search),kind=params.has("receipt")?"receipt":"invoice",id=params.get(kind)||"";
 if(!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))return block("The document link is incomplete.");
 const user=await session();
 if(!user){location.replace("account.html?next="+encodeURIComponent("invoice.html?"+kind+"="+id));return;}
 const {data:d,error}=await supabase.from("billing_documents").select("*").eq("kind",kind).eq("order_id",id).maybeSingle();
 if(error)throw error;
 if(!d)return block("No document is available for this account and order.");
 let parent;
 if(kind==="receipt"){
  const result=await supabase.from("billing_documents").select("kind,serial_no").eq("kind","invoice").eq("order_id",d.invoice_order).single();
  if(result.error)throw result.error;
  parent=result.data;
 }
 if(d.user_id!==user.id){
  if(await role()!=="owner")return block("This document is private.");
  const link=document.createElement("a");link.href="owner.html#reports";link.textContent="Owner reports";$("#ownerBooks").replaceChildren(link);
 }
 if(ended)return;
 $("#billPaper").innerHTML=markup(d,parent);
 document.title=numberOf(d)+" · "+d.business;
 $("#billState").classList.add("hide");$("#billPaper").classList.remove("hide");
 $("#printBill").disabled=false;$("#printBill").onclick=()=>window.print();
}
supabase.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT"){ended=true;block("Sign in to view your bills.");}});
window.addEventListener("pageshow",e=>{if(e.persisted)location.reload();});
init().catch(()=>block("Could not load the document. Refresh to try again."));

// Money in calculations is always integer paise.
export const paise=value=>Math.round(Number(value??0)*100);
export const rupees=n=>(n<0?"−₹":"₹")+(Math.abs(n)/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
export const indiaDay=time=>new Date(Date.parse(time)+330*60000).toISOString().slice(0,10);
export const displayDate=time=>new Date(time).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric"});
export const numberOf=d=>"DK-"+(d.kind==="receipt"?"R":"I")+String(d.serial_no).padStart(7,"0");
export const documentURL=d=>"invoice.html?"+(d.kind==="receipt"?"receipt":"invoice")+"="+encodeURIComponent(d.order_id);
export const methodLabel=m=>({manual_upi:"UPI",bank_transfer:"Bank transfer",cash:"Cash",plan_credit:"Credit or rewards"})[m]||"Other";
export function cashText(o){
 if(o.status==="rejected")return "Request declined. No cash is due.";
 if(o.status==="pending_review")return "Cash on delivery requested. Wait for owner approval.";
 if(o.payment_status==="paid_cash")return "Cash confirmed by the farm. No further payment is due.";
 if(o.status==="delivered")return "The driver recorded your cash payment. Owner confirmation is pending. Do not pay again.";
 if(o.status==="not_delivered")return "Delivery missed. No cash was recorded. Pay only when your order arrives.";
 return "Pay "+rupees(paise(o.total_amount))+" in cash to the driver at delivery. No online transfer is required.";
}
export const paymentLabel=d=>d.payment_method==="cash"&&!d.settled_at?
 (d.cash_collected_at?"Cash collected · owner check pending":"Cash due at delivery"):d.kind==="receipt"?(d.plan?"Prepaid":"Paid"):!d.settled_at?"Awaiting verification":paise(d.amount)===0?"Covered by credit or rewards":paise(d.refunded)+paise(d.donation_refunded)>0?(paise(d.refunded)+paise(d.donation_refunded)===paise(d.amount)?"Refunded":"Partly refunded"):"Paid";
export const billLink=(id,kind="invoice")=>'<a class="button secondary bill-link" href="'+documentURL({order_id:id,kind})+'">'+(kind==="receipt"?"Delivery receipt":"Invoice")+'</a>';
export function orderLinks(o){
 if(["pending_review","rejected"].includes(o.status))return "";
 return (!o.plan_day||o.plan_day===1?billLink(o.id):"")+(o.status==="delivered"?billLink(o.id,"receipt"):"");
}

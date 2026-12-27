// Money in calculations is always integer paise.
export const paise=value=>Math.round(Number(value??0)*100);
export const rupees=n=>(n<0?"−₹":"₹")+(Math.abs(n)/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
export const indiaDay=time=>new Date(Date.parse(time)+330*60000).toISOString().slice(0,10);
export const displayDate=time=>new Date(time).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric"});
export const numberOf=d=>"DK-"+(d.kind==="receipt"?"R":"I")+String(d.serial_no).padStart(7,"0");
export const documentURL=d=>"invoice.html?"+(d.kind==="receipt"?"receipt":"invoice")+"="+encodeURIComponent(d.order_id);
export const methodLabel=m=>({manual_upi:"UPI",bank_transfer:"Bank transfer",cash:"Cash",plan_credit:"Credit or rewards"})[m]||"Other";
export const paymentLabel=d=>d.kind==="receipt"?(d.plan?"Prepaid":"Paid"):!d.settled_at?"Awaiting verification":paise(d.amount)===0?"Covered by credit or rewards":paise(d.refunded)>0?(paise(d.refunded)===paise(d.amount)?"Refunded":"Partly refunded"):"Paid";
export const billLink=(id,kind="invoice")=>'<a class="button secondary bill-link" href="'+documentURL({order_id:id,kind})+'">'+(kind==="receipt"?"Delivery receipt":"Invoice")+'</a>';
export function orderLinks(o){
 if(["pending_review","rejected"].includes(o.status))return "";
 return (!o.plan_day||o.plan_day===1?billLink(o.id):"")+(o.status==="delivered"?billLink(o.id,"receipt"):"");
}

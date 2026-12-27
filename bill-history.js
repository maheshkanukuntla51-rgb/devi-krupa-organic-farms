import {supabase,$,esc} from "./farm-core.js";
import {numberOf,displayDate,paymentLabel,documentURL,paise,rupees} from "./billing.js?v=20261227k";

let seq=0;
export function billHistory(user){
 const generation=++seq,box=$("#bills"),list=$("#billList"),status=$("#billInfo"),more=$("#billMore");
 box.open=false;list.replaceChildren();status.textContent="";more.classList.add("hide");
 if(!user)return;
 let start=0,busy=false,loaded=false;
 const load=async()=>{
  if(busy||generation!==seq)return;
  busy=true;more.disabled=true;status.textContent="Checking your bills…";
  try{
   const r=await supabase.from("billing_documents").select("serial_no,kind,order_id,issued_at,settled_at,amount,refunded,plan,visit,payment_method,cash_collected_at")
    .eq("user_id",user).order("serial_no",{ascending:false}).range(start,start+10);
   if(r.error)throw r.error;
   if(generation!==seq)return;
   const docs=r.data.slice(0,10);loaded=true;
   list.insertAdjacentHTML("beforeend",docs.map(d=>'<a class="bill-history-row" href="'+documentURL(d)+'"><span><b>'+
    (d.kind==="invoice"?"Invoice":"Delivery receipt")+' · '+numberOf(d)+'</b><br>'+displayDate(d.issued_at)+' · '+esc(paymentLabel(d))+
    (d.visit&&d.plan?' · Visit '+d.visit:'')+'</span><b>'+rupees(paise(d.amount))+'</b></a>').join(""));
   start+=docs.length;
   status.textContent=start?"Delivery receipts show the value of each visit. They add no new charge.":"Invoices appear after approval. Receipts appear after delivery.";
   more.classList.toggle("hide",r.data.length<=10);more.textContent="Show older documents";
  }catch{
   if(generation!==seq)return;
   status.textContent="Could not load your documents.";more.textContent="Retry";more.classList.remove("hide");
  }finally{busy=false;if(generation===seq)more.disabled=false;}
 };
 more.onclick=load;box.ontoggle=()=>{if(box.open&&!loaded)void load();};
 if(location.hash==="#bills"){box.open=true;box.scrollIntoView({block:"start"});}
}

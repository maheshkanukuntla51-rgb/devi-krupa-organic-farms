import {marginReport,marginSheets,drawMargin} from "./product-margin.js?v=20261229p";
import {lossSummary,movementSheet} from "./farm-planning.js?v=20261229h";
import {supabase,$,esc,err,todayIndia} from "./farm-core.js";
import {numberOf,documentURL,paymentLabel,indiaDay,displayDate,paise,rupees} from "./billing.js?v=20261228c";
import {summarize,categories,periodOf,accountSheets,rates} from "./accounting.js?v=20261229p";
import {workbook} from "./workbook.js?v=20261227j";

let bound=false,busy=false,report=null,demand=[],offset=0;
const value=id=>$("#"+id).value.trim();
const stat=(name,n)=>'<div class="stat"><span>'+esc(name)+'</span><b>'+esc(n)+'</b></div>';
const link=d=>'<a class="book-doc" href="'+documentURL(d)+'" target="_blank" rel="noopener">'+numberOf(d)+'</a>';
const first=(day,unit)=>unit==="month"?day.slice(0,7)+"-01":periodOf(day,unit);
function table(id,headers,rows){
 $("#"+id).innerHTML=rows.length?'<div class="book-table" tabindex="0"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join("")+'</tr></thead><tbody>'+
  rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>':'<p class="muted">No records for this period.</p>';
}
async function all(query){
 const result=[];
 for(let i=0;;i+=200){
  const {data,error}=await query().range(i,i+199);
  if(error)throw error;result.push(...data);if(data.length<200)return result;
 }
}
async function selection(regs){
 if(!regs.length)return [];
 const sums=new Map();
 for(let i=0;i<regs.length;i+=80){
  const ids=regs.slice(i,i+80).map(r=>r.id);
  const rows=await all(()=>supabase.from("interest_lines").select("quantity,variant_id").in("registration_id",ids).order("id"));
  for(const r of rows)sums.set(r.variant_id,(sums.get(r.variant_id)||0)+Number(r.quantity));
 }
 if(!sums.size)return [];
 const [vs,ps]=await Promise.all([all(()=>supabase.from("variants").select("id,size,product_id").order("id")),all(()=>supabase.from("products").select("id,name_en").order("id"))]);
 const variants=new Map(vs.map(v=>[v.id,v])),names=new Map(ps.map(p=>[p.id,p.name_en]));
 return [...sums].map(([id,qty])=>{const v=variants.get(id);return {name:names.get(v?.product_id)||"Product",size:v?.size||"",qty};}).sort((a,b)=>b.qty-a.qty);
}
function docs(){
 if(!report)return;
 const filter=value("bookFilter"),q=value("bookSearch").toLowerCase();
 const list=(filter==="due"?report.outstanding:filter==="cash"?report.handovers:report.active).filter(d=>
  (!filter||filter==="due"||filter==="cash"||filter===d.kind)&&(d.customer+" "+numberOf(d)).toLowerCase().includes(q));
 const page=list.slice(offset,offset+15);
 table("bookDocs",["Document","Issued","Customer","At period close","Amount"],page.map(d=>[
  link(d),displayDate(d.issued_at),esc(d.customer),d.kind==="receipt"?"Delivery receipt":report.outstanding.includes(d)?"Outstanding":report.handovers.includes(d)?"Cash with driver":
   esc(paymentLabel({...d,refunded:0,donation_refunded:0})),rupees(paise(d.amount))]));
 $("#docsCount").textContent=(page.length?offset+1+"–"+(offset+page.length):0)+" of "+list.length;
 $("#docsBack").disabled=!offset;$("#docsNext").disabled=offset+page.length>=list.length;
}
function draw(){
 const r=report,t=r.totals;
 $("#reportStats").innerHTML=[["Earned sales",t.earned],["Payments received",t.received],["Net profit",t.profit],["Outstanding at close",r.balance],
  ["Cash with drivers at close",r.driverCash],["Unused advances at close",r.advance],["Sales refunds",t.refund],["Recorded costs",t.goods+t.delivery+t.other],["Invoiced",t.billed],["Contributions verified",t.donationReceived],["Aid distributed",t.donationDistributed],["Contributions refunded",t.donationRefunded],["Contribution funds held at close",r.donationBalance]]
  .map(([k,v])=>stat(k,rupees(v))).join("")+stat("Deliveries",t.visits)+stat("Registrations",t.registrations);
 $("#bookBasis").textContent="Gross invoiced and received include voluntary contributions; earned sales and profit exclude them. Net profit is earned sales less sales refunds and recorded costs, before tax. Enter all costs for a complete figure. Unused advances include carried delivery credit. Cash held by drivers is shown separately until the owner verifies the handover.";
 const losses=lossSummary(r.waste);
 $("#bookLoss").textContent=losses.count?"Estimated wastage at unit cost · "+rupees(Math.round(losses.amount*100))+" · "+losses.unknown+" without cost. For reference only. Net profit already includes recorded expenses.":"";

 const keys=Object.keys(rates);
 table("bookSales",[r.unit==="week"?"Week of":r.unit==="day"?"Day":"Month",...Object.values(rates),"Deliveries","Registrations"],
  r.periods.map(p=>[p.period,...keys.map(k=>rupees(p[k])),p.visits,p.registrations]));
 table("bookMethods",["Method","Received"],[...r.methods].map(([k,v])=>[esc(k),rupees(v)]));
 table("bookProducts",["Product","Pack","Units","Before offers"],r.products.map(p=>[esc(p.name),esc(p.size),p.qty,rupees(p.gross)]));
 table("bookAreas",["Area","Completed visits","Earned"],r.areas.map(p=>[esc(p.name),p.visits,rupees(p.earned)]));
 table("demand",["Product","Pack","Requested units"],demand.map(p=>[esc(p.name),esc(p.size),p.qty]));
 table("bookJournal",["Date","Category","Description","Invoice","Amount","Status"],r.journal.map(e=>[
  esc(e.booked_on),esc(categories[e.category]),esc(e.note),r.accounts.has(e.invoice_order)?link(r.accounts.get(e.invoice_order)):"—",
  rupees(paise(e.amount)),e.voided_at?"Voided":r.purchaseCosts.has(e.id)?"Linked purchase":'<button class="button secondary" data-void="'+esc(e.id)+'">Void</button>']));
 table("bookDonationJournal",["Date","Type","Invoice","Description","Amount"],r.donationJournal.map(e=>[esc(e.booked_on),e.kind==="distribution"?"Aid distributed":"Contribution refunded",r.accounts.has(e.invoice_order)?link(r.accounts.get(e.invoice_order)):"—",esc(e.note),rupees(paise(e.amount))]));
 offset=0;docs();
 const paid=[...r.accounts.values()].filter(d=>d.settled_at&&indiaDay(d.settled_at)<=r.to&&paise(d.amount)-paise(d.donation_amount)>paise(d.refunded));
 $("#bookBill").innerHTML='<option value="">Select a paid invoice</option>'+paid.map(d=>'<option value="'+esc(d.order_id)+'">'+
   esc(numberOf(d)+" · "+d.customer+" · "+rupees(paise(d.amount)-paise(d.donation_amount)-paise(d.refunded))+" refundable sales")+'</option>').join("");
 $("#bookResults").classList.remove("hide");
}
function lock(flag){
 busy=flag;
 $("#booksFilters").disabled=flag;
 $("#entryFields").disabled=flag||!report;
 $("#booksExcel").disabled=flag||!report;
 $("#bookResults").inert=flag;
}
function reset(){
 report=null;demand=[];$("#reportStats").replaceChildren();$("#bookBasis").textContent="";
 $("#bookResults").classList.add("hide");$("#bookState").textContent="Refresh reports to apply these dates.";
 lock(false);
}
function range(unit){
 const today=todayIndia();
 $("#booksFrom").value=first(today,unit);$("#booksTo").value=today;$("#booksUnit").value=unit;
}
async function refresh(){
 if(busy)return;
 reset();lock(true);
 const from=value("booksFrom"),to=value("booksTo"),unit=value("booksUnit"),state=$("#bookState");
 try{
  if(!from||!to||from>to||to>todayIndia())throw Error("Choose a valid period ending today or earlier.");
  state.textContent="Checking invoices, payments and deliveries…";
  const end=to+"T23:59:59.999999+05:30";
  const [records,entries,regs,donations,links,waste]=await Promise.all([
   all(()=>supabase.from("billing_documents").select("serial_no,kind,order_id,invoice_order,customer,area,issued_at,settled_at,cash_collected_at,payment_method,plan,visit,visits,lines,gross,fee,discount,coupon,reward,credit,amount,refunded,handling_fee,surge_fee,donation_amount,donation_refunded").lte("issued_at",end).order("serial_no",{ascending:false})),
   all(()=>supabase.from("business_entries").select("id,booked_on,amount,category,note,invoice_order,voided_at").gte("booked_on",from).lte("booked_on",to).order("booked_on",{ascending:false}).order("id")),
   all(()=>supabase.from("registrations").select("id,registered_at,area,pin_code,response").gte("registered_at",from+"T00:00:00+05:30").lte("registered_at",end).order("id")),
   all(()=>supabase.from("donation_entries").select("id,booked_on,kind,amount,note,invoice_order").lte("booked_on",to).order("booked_on").order("id")),
   all(()=>supabase.from("purchase_receipts").select("cost_id,voided_at").gte("purchased_on",from).lte("purchased_on",to).order("id")),
   all(()=>supabase.from("waste_log").select("event_day,batch_id,reason,quantity,estimated_loss,voided_at,batch,note,void_reason,stock_before,stock_taken,stock_restored,expiry_batches(item,unit)").gte("event_day",from).lte("event_day",to).order("event_day").order("id"))
  ]);
  const margin=await marginReport(records,from,to);
  demand=await selection(regs);
  report=summarize(records,entries,regs,from,to,unit,donations);
  report.waste=waste;report.margin=margin;drawMargin($("#marginPanel"),margin,refresh);
  report.purchaseCosts=new Set(links.filter(r=>r.cost_id&&!r.voided_at).map(r=>r.cost_id));
  draw();state.textContent=displayDate(from)+" – "+displayDate(to)+" · "+(unit==="week"?"Weeks start Monday · ":"")+"INR";
 }catch(e){reset();state.textContent=err(e)+" Check the period and refresh.";}
 finally{lock(false);}
}
function refundMode(){
 const refund=value("bookCategory")==="refund";
 $("#refundFields").classList.toggle("hide",!refund);$("#bookBill").required=refund;
}
async function post(args){
 if(busy||!report)return;
 lock(true);const state=$("#entryState");state.textContent="Saving…";
 try{
  const {error}=await supabase.rpc("book_entry",args);
  if(error)throw error;
  if(!args.p_void){
   $("#bookForm").reset();$("#bookDay").value=todayIndia();refundMode();
   if(args.p_day<report.from||args.p_day>report.to){
    $("#booksFrom").value=args.p_day;$("#booksTo").value=args.p_day;
   }
  }
  state.textContent=args.p_void?"Entry voided.":"Entry recorded.";
  lock(false);await refresh();
 }catch(e){state.textContent=err(e)+" Refresh the journal before retrying.";lock(false);}
}
function bind(){
 range("month");$("#booksUnit").value="day";
 for(const id of ["booksFrom","booksTo","bookDay"])$("#"+id).max=todayIndia();
 $("#bookDay").value=todayIndia();
 for(const key of ["booksFrom","booksTo"])$("#"+key).onchange=reset;
 $("#booksUnit").onchange=refresh;$("#refreshReports").onclick=refresh;
 document.querySelectorAll("[data-period]").forEach(b=>b.onclick=()=>{range(b.dataset.period);void refresh();});
 $("#bookFilter").onchange=$("#bookSearch").oninput=()=>{offset=0;docs();};
 $("#docsBack").onclick=()=>{offset=Math.max(0,offset-15);docs();};
 $("#docsNext").onclick=()=>{offset+=15;docs();};
 $("#bookCategory").onchange=refundMode;
 $("#bookForm").onsubmit=e=>{
  e.preventDefault();if(busy||!report)return;
  const category=value("bookCategory"),day=value("bookDay"),note=value("bookNote"),amount=value("bookAmount");
  const bill=category==="refund"?value("bookBill"):null;
  if(!note){$("#entryState").textContent="Enter a description.";return;}
  const target=bill?" against "+numberOf(report.accounts.get(bill)):"";
  if(confirm("Record "+categories[category].toLowerCase()+" of "+rupees(paise(amount))+target+" on "+day+"? This only updates the books."))
   void post({p_id:crypto.randomUUID(),p_day:day,p_category:category,p_amount:amount,p_note:note,p_invoice:bill,p_void:false});
 };
 $("#bookJournal").onclick=e=>{
  const id=e.target.closest("[data-void]")?.dataset.void,entry=report?.journal.find(r=>r.id===id);
  if(entry&&!entry.voided_at&&confirm("Void "+categories[entry.category].toLowerCase()+" of "+rupees(paise(entry.amount))+" on "+entry.booked_on+"? This corrects the report only."))
   void post({p_id:id,p_day:null,p_category:null,p_amount:null,p_note:null,p_invoice:null,p_void:true});
 };
 $("#booksExcel").onclick=()=>{
  if(!report||busy)return;
  try{
   const a=document.createElement("a"),url=URL.createObjectURL(workbook([...accountSheets(report,demand),...marginSheets(report.margin),...(report.waste.length?[["Wastage",movementSheet(report.waste,report.waste.map(w=>({id:w.batch_id,...w.expiry_batches})))]]:[])]));
   a.download="Devi-Krupa-Accounts-"+report.from+"-to-"+report.to+".xlsx";a.href=url;a.click();
   setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch(e){$("#bookState").textContent=err(e);}
 };
}
export async function reports(){
 if(!bound){bind();bound=true;}
 await refresh();
}

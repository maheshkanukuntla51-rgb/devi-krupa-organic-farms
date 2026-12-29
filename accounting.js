import {paise,indiaDay,numberOf,methodLabel,paymentLabel} from "./billing.js?v=20261228c";

export const categories={goods:"Product cost",delivery:"Delivery expense",other:"Other expense",refund:"Sales refund"};
export const rates={billed:"Invoiced",received:"Received",earned:"Earned sales",refund:"Refunds",goods:"Product costs",delivery:"Delivery costs",other:"Other costs",profit:"Net profit",donationReceived:"Contributions verified",donationDistributed:"Aid distributed",donationRefunded:"Contributions refunded"};
export function periodOf(day,unit){
 if(unit==="month")return day.slice(0,7);
 if(unit!=="week")return day;
 const d=new Date(day+"T00:00:00Z");d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
 return d.toISOString().slice(0,10);
}
function empty(){
 return {billed:0,received:0,earned:0,refund:0,goods:0,delivery:0,other:0,profit:0,donationReceived:0,donationDistributed:0,donationRefunded:0,visits:0,registrations:0};
}
const finish=r=>{r.profit=r.earned-r.refund-r.goods-r.delivery-r.other;return r;};
export function summarize(docs,entries,registrations,from,to,unit,donationEntries=[]){
 const groups=new Map(),products=new Map(),methods=new Map(),accounts=new Map(),areas=new Map();
 const active=[],outstanding=[],receipts=[],collections=[],invoices=[],journal=[],registered=[];
 const sums=empty();
 let advance=0,balance=0,credit=0,driverCash=0,donationBalance=0;
 const donationJournal=[];
 const handovers=[];
 const inside=day=>day>=from&&day<=to;
 function post(day,key,value){
  const period=periodOf(day,unit);
  if(!groups.has(period))groups.set(period,empty());
  sums[key]+=value;groups.get(period)[key]+=value;
 }
 for(const d of docs){
  const date=indiaDay(d.issued_at),amount=paise(d.amount),donation=paise(d.donation_amount),sales=amount-donation-paise(d.visit_credit);
  if(date>to)continue;
  if(d.kind==="invoice"){
   accounts.set(d.order_id,d);
   const paid=d.settled_at&&indiaDay(d.settled_at)<=to?indiaDay(d.settled_at):null;
   if(inside(date)){
    post(date,"billed",amount);invoices.push(d);
    credit+=paise(d.credit);
   }
   if(!paid&&d.payment_method==="cash"&&d.cash_collected_at&&indiaDay(d.cash_collected_at)<=to){
    driverCash+=amount;handovers.push(d);
   }else if(!paid){
    balance+=amount;outstanding.push(d);
   }else{
    donationBalance+=donation;
    if(d.payment_method!=="cash")advance+=sales;
    if(inside(paid)){
     post(paid,"received",amount);if(donation)post(paid,"donationReceived",donation);collections.push(d);
     const method=methodLabel(d.payment_method);
     methods.set(method,(methods.get(method)||0)+amount);
    }
   }
   if(inside(date)||inside(paid)||!paid)active.push(d);
  }else{
   if(d.payment_method!=="cash")advance-=sales;
   if(!inside(date))continue;
   post(date,"earned",sales);post(date,"visits",1);
   receipts.push(d);active.push(d);
   for(const item of d.lines){
    const key=JSON.stringify([item.product,item.size]);
    if(!products.has(key))products.set(key,{name:item.product,size:item.size,qty:0,gross:0});
    const p=products.get(key);p.qty+=item.quantity;p.gross+=paise(item.price)*item.quantity;
   }
   const area=d.area||"Other";
   if(!areas.has(area))areas.set(area,{name:area,visits:0,earned:0});
   const a=areas.get(area);a.visits++;a.earned+=sales;
  }
 }
 for(const e of entries)if(inside(e.booked_on)){
  journal.push(e);
  if(!e.voided_at)post(e.booked_on,e.category,paise(e.amount));
 }
 for(const e of donationEntries){
  if(e.booked_on>to)continue;
  const amount=paise(e.amount);donationBalance-=amount;
  if(inside(e.booked_on)){donationJournal.push(e);post(e.booked_on,e.kind==="distribution"?"donationDistributed":"donationRefunded",amount);}
 }
 for(const r of registrations){
  const day=indiaDay(r.registered_at);
  if(inside(day)){registered.push(r);post(day,"registrations",1);}
 }
 const periods=[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([period,r])=>({period,...finish(r)}));
 return {from,to,unit,totals:finish(sums),advance,balance,credit,driverCash,donationBalance,donationJournal,handovers,periods,methods,accounts,active,outstanding,receipts,
  collections,invoices,journal,registered,areas:[...areas.values()],products:[...products.values()].sort((a,b)=>b.qty-a.qty)};
}
const rs=n=>n/100;
export function accountSheets(r,demand=[]){
 const keys=Object.keys(rates);
 const date=v=>v?indiaDay(v):"";
 const inv=id=>r.accounts.has(id)?numberOf(r.accounts.get(id)):"";
 const summary=[["Business accounts (INR)","Value"],["From (IST)",r.from],["Through (IST)",r.to],
   ...keys.map(k=>[rates[k],rs(r.totals[k])]),["Outstanding at close",rs(r.balance)],["Advances and credits at close",rs(r.advance)],
   ["Cash with drivers at close",rs(r.driverCash)],["Contribution funds held at close",rs(r.donationBalance)],["Delivery credit applied",rs(r.credit)],["Completed visits",r.totals.visits],["Registrations",r.totals.registrations],
   ["Profit basis","Earned sales exclude contributions; gross invoiced and received include them. Profit is earned sales less sales refunds and recorded costs, before tax."],
   ["Receipts","Delivery receipts do not add a second payment."],["Week start","Monday"]];
 const periods=[[r.unit==="week"?"Week starting":r.unit==="month"?"Month":"Day",...Object.values(rates),"Visits","Registrations"],
  ...r.periods.map(p=>[p.period,...keys.map(k=>rs(p[k])),p.visits,p.registrations])];
 const invoices=[["Invoice","Issued","Customer","Products","Fee","Coupon","Discount","Reward","Credit","Handling","Surge","Contribution","Total","Paid by close","Method"],
  ...r.invoices.map(d=>[numberOf(d),date(d.issued_at),d.customer,+d.gross,+d.fee,d.coupon||"",+d.discount,+d.reward,+d.credit,Number(d.handling_fee||0),Number(d.surge_fee||0),Number(d.donation_amount||0),+d.amount,date(d.settled_at)<=r.to?date(d.settled_at):"",methodLabel(d.payment_method)])];
 const receipts=[["Receipt","Invoice","Delivered","Customer","Area","Visit","Gross","Fee","Savings","Handling","Surge","Contribution","Reduced pack credit","Earned","Payment","Due"],
  ...r.receipts.map(d=>[numberOf(d),inv(d.invoice_order),date(d.issued_at),d.customer,d.area,d.visit,+d.gross,+d.fee,+d.discount,Number(d.handling_fee||0),Number(d.surge_fee||0),Number(d.donation_amount||0),Number(d.visit_credit||0),rs(paise(d.amount)-paise(d.donation_amount)-paise(d.visit_credit)),paymentLabel({...d,settled_at:date(d.settled_at)>r.to?null:d.settled_at}),0])];
 const items=[["Receipt","Invoice","Date","Product","Pack","Units","Unit price","Gross"],
  ...r.receipts.flatMap(d=>d.lines.map(l=>[numberOf(d),inv(d.invoice_order),date(d.issued_at),l.product,l.size,l.quantity,+l.price,rs(paise(l.price)*l.quantity)]))];
 return [
  ["Summary",summary],["Sales",periods],["Invoices",invoices],["Delivery receipts",receipts],["Delivered items",items],
  ["Products",[["Product","Pack","Delivered units","Before offers"],...r.products.map(p=>[p.name,p.size,p.qty,rs(p.gross)])]],
  ["Payments",[["Invoice","Verified","Method","Customer","Received including contribution","Contribution"],...r.collections.map(d=>[numberOf(d),date(d.settled_at),methodLabel(d.payment_method),d.customer,+d.amount,Number(d.donation_amount||0)])]],
  ["Cash handovers",[["Invoice","Collected","Customer","Area","With driver at close"],...r.handovers.map(d=>[numberOf(d),date(d.cash_collected_at),d.customer,d.area,+d.amount])]],
  ["Outstanding",[["Invoice","Issued","Customer","Method","Outstanding"],...r.outstanding.map(d=>[numberOf(d),date(d.issued_at),d.customer,methodLabel(d.payment_method),+d.amount])]],
  ["Costs and refunds",[["Date","Type","Description","Invoice","Amount","Status","Voided on"],...r.journal.map(e=>[e.booked_on,categories[e.category],e.note,inv(e.invoice_order),+e.amount,e.voided_at?"Void":"Posted",date(e.voided_at)])]],
  ["Contribution journal",[["Date","Type","Invoice","Description","Amount"],...r.donationJournal.map(e=>[e.booked_on,e.kind==="distribution"?"Aid distributed":"Contribution refunded",inv(e.invoice_order),e.note,+e.amount])]],
  ["Registrations",[["Date","Area","PIN","Current response"],...r.registered.map(x=>[date(x.registered_at),x.area,x.pin_code,x.response||"Awaiting response"])]],
  ["Delivery areas",[["Area","Completed visits","Earned sales"],...r.areas.map(a=>[a.name,a.visits,rs(a.earned)])]],
  ["Interest",[["Product","Pack","Requested units"],...demand.map(p=>[p.name,p.size,p.qty])]]
 ];
}

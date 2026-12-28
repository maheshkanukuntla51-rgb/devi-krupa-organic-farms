import {supabase,money,esc} from "./farm-core.js";
const t=(en,te,hi)=>document.documentElement.lang==="te"?te:document.documentElement.lang==="hi"?hi:en;
export const rupees=paise=>money(paise/100);
export const counts=row=>({
 out:row.issued-row.returned,
 held:(row.issued-row.refunded)*row.bottle_rate_paise,
 due:(row.returned-row.refunded)*row.bottle_rate_paise
});
export async function rowsFor(start){
 const rows=[];
 for(let i=0;;i+=200){
  const {data,error}=await start().range(i,i+199);
  if(error)throw error;
  rows.push(...data);
  if(data.length<200)return rows;
 }
}
export function totals(rows){
 return rows.reduce((s,r)=>{
  const a=counts(r);
  s.out+=a.out;s.held+=a.held;s.due+=a.due;
  return s;
 },{out:0,held:0,due:0});
}
export function milkCount(catalog,items){
 return items.reduce((n,l)=>{
  const pack=catalog.variants.find(v=>v.id===l.variant_id);
  const name=catalog.products.find(p=>p.id===pack?.product_id)?.name_en?.trim();
  return n+(/^(cow|buffalo) milk$/i.test(name)?Number(l.quantity):0);
 },0);
}
export function explainDeposit(el,settings,n){
 el.hidden=!n||!settings.bottles_enabled;
 el.textContent="";
 if(el.hidden)return;
 const rate=settings.bottle_rate_paise;
 if(!rate){
  el.textContent=t("Please return reusable milk bottles to the farm. No deposit applies.","పాల సీసాలను ఫారానికి తిరిగి ఇవ్వండి. డిపాజిట్ లేదు.","दूध की बोतलें फ़ार्म को वापस करें। कोई जमा राशि नहीं है।");
  return;
 }
 const each=rupees(rate),max=rupees(n*rate);
 el.textContent=t("Returnable milk bottles · "+each+" refundable per bottle, up to "+max+" per delivery. Pay separately at handover only for glass bottles you receive. This amount is outside the invoice total. Return the bottles for a refund.",
 "పాల గాజు సీసాకు "+each+" డిపాజిట్. ఒక్కో డెలివరీకి గరిష్ఠంగా "+max+". అందుకున్న గాజు సీసాలకు మాత్రమే డెలివరీ సమయంలో విడిగా చెల్లించండి. ఇది బిల్లులో లేదు. సీసాలు తిరిగి ఇస్తే డిపాజిట్ వాపసు లభిస్తుంది.",
 "दूध की हर काँच की बोतल पर "+each+" जमा, प्रति डिलीवरी अधिकतम "+max+"। मिली बोतलों के लिए डिलीवरी पर अलग से दें। यह बिल में शामिल नहीं है। बोतलें लौटाकर जमा राशि वापस लें।");
}
export function history(movements){
 const title={
  issue:t("Issued","ఇచ్చిన సీసాలు","दी गईं"),return:t("Returned","తిరిగి ఇచ్చినవి","वापस की गईं"),refund:t("Refund paid","వాపసు చెల్లించారు","राशि लौटाई")
 };
 const methods={cash:t("Cash","నగదు","नकद"),upi:"UPI",bank:t("Bank","బ్యాంకు","बैंक"),none:""};
 return movements.map(m=>{
  const date=new Date(m.recorded_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"});
  const paid=m.method==="none"?"":rupees(m.units*m.unit_paise)+" · "+methods[m.method];
  return '<div class="item"><span><b>'+esc(title[m.action])+' × '+esc(m.units)+'</b><br><small>'+esc(date)+' IST · #'+esc(m.order_id.slice(0,8))+'</small></span><b>'+esc(paid)+'</b></div>';
 }).join("");
}
let batch=0,display=null;
function paint(){
 if(!display)return;
 const {el,rows,moves}=display,s=totals(rows);
 el.innerHTML='<h3>'+t("Milk bottles & deposits","పాల సీసాలు, డిపాజిట్లు","दूध की बोतलें और जमा राशि")+'</h3><p>'+
  t("To return","తిరిగి ఇవ్వాల్సినవి","लौटानी हैं")+' <b>'+s.out+'</b> · '+t("Deposit held","డిపాజిట్ నిల్వ","जमा राशि")+' <b>'+rupees(s.held)+'</b> · '+
  t("Refund due","వాపసు రావాల్సినది","लौटाई जाने वाली राशि")+' <b>'+rupees(s.due)+'</b></p><p class="muted sm">'+
  t("Return empty bottles at delivery. Deposits are separate from product payments. Contact the farm if a record is missing.",
  "ఖాళీ సీసాలను డెలివరీ సమయంలో తిరిగి ఇవ్వండి. డిపాజిట్లు ఉత్పత్తి బిల్లుకు వేరు. రికార్డు కనిపించకపోతే ఫారాన్ని సంప్రదించండి.",
  "खाली बोतलें डिलीवरी पर लौटाएँ। जमा राशि बिल से अलग है। किसी छूटी हुई एंट्री के लिए फ़ार्म से संपर्क करें।")+
  '</p><details><summary>'+t("Handover history","సీసాల లావాదేవీలు","लेनदेन का विवरण")+'</summary>'+history(moves)+'</details>';
 el.hidden=false;
}
window.addEventListener("farm:language",paint);
export function clearBottles(){
 ++batch;display=null;const el=document.getElementById("myBottles");el.hidden=true;el.replaceChildren();
}
export async function customerBottles(uid){
 const token=batch,el=document.getElementById("myBottles");
 try{
  const moves=await rowsFor(()=>supabase.from("bottle_movements").select("*").eq("user_id",uid).order("recorded_at",{ascending:false}).order("id"));
  if(token!==batch||!moves.length)return;
  // Use the same movement set for the balance and history.
  const byOrder=new Map();
  for(const m of moves){
   if(!byOrder.has(m.order_id))byOrder.set(m.order_id,{issued:0,returned:0,refunded:0,bottle_rate_paise:m.unit_paise});
   byOrder.get(m.order_id)[{issue:"issued",return:"returned",refund:"refunded"}[m.action]]+=Number(m.units);
  }
  display={el,rows:[...byOrder.values()],moves};paint();
 }catch{
  if(token!==batch)return;
  el.textContent=t("Could not load bottle history. Refresh to retry.","సీసాల వివరాలు రాలేదు. మళ్లీ ప్రయత్నించండి.","बोतलों का विवरण नहीं मिला। रीफ़्रेश करें।");
  el.hidden=false;
 }
}

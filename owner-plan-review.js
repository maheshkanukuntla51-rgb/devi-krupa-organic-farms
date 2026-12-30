import {supabase,money,todayIndia,readableDate} from "./farm-core.js";
import {plans,quote,shiftDate,orderExtras,morningWindow,planReward,upcomingSlots} from "./plan-billing.js?v=20261229e";

const currency=paise=>money(paise/100);
function element(tag,words){
 const node=document.createElement(tag);
 if(words!==undefined)node.textContent=words;
 return node;
}
const title=row=>row.name+" · "+row.size;
const dateFormat=new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric"});
const nice=date=>dateFormat.format(new Date(date+"T00:00:00Z"));
function rupees(value){
 const n=Number(value)*100,p=Math.round(n);
 if(value==null||value===""||!Number.isSafeInteger(p)||p<0||Math.abs(n-p)>0.00001)throw Error("Check the saved amount.");
 return p;
}

function compare(term,step,day,lines,subtotal,{r,s}){
 const card=element("article"),once=term==="once";
 card.dataset.term=term;
 card.append(element("h4",plans[term]));
 function line(words,warning=false){
  const p=element("p",words);
  if(warning)p.className="estimate-warning";
  card.append(p);
 }
 const method=r.payments?.upi||r.payments?.bank;
 if(once?s.one_time_requests_enabled===false:s.subscription_requests_enabled===false)line("New requests paused.",true);
 if(!once&&!method)line("UPI and bank transfer are off.",true);
 const noFee=once&&r.fee==null;
 const q=quote(term,once?1:step,subtotal,once&&!noFee?rupees(r.fee):0,s,day);
 const {handling,surge}=orderExtras(term,s,day);
 const total=q.total+handling+surge;
 if(!Number.isSafeInteger(total)||total>999999999999)throw Error("Check quantities.");
 if(noFee){
  card.append(element("strong","Fee needed"));
  line("Set the one-time delivery fee to see the full bill.",true);
 }else{
  card.append(element("strong",currency(total)));
 }
 line(q.count+" × "+currency(subtotal)+" of products"+(q.discount?" − "+currency(q.discount)+" offer ("+q.pct+"%)":""));
 if(once){
  if(!noFee)line("Delivery "+currency(q.fee)+" · Handling "+currency(handling)+" · Surge "+currency(surge));
  if(q.remaining>0)line(currency(q.remaining)+" more in products qualifies for free delivery.");
  const slots=upcomingSlots(s,day);
  line(slots.length+(slots.length===1?" delivery slot on ":" delivery slots on ")+nice(day)+".",!slots.length);
 }else{
  line("Free delivery · "+morningWindow(s)+" IST");
  const last=shiftDate(day,step*(q.count-1)),end=shiftDate(day,q.days-1);
  const trial=term==="trial7";
  line("Last delivery "+nice(last)+". Term ends "+nice(end)+".");
  line((trial?"Day 6 trial reminder":"Renewal reminder")+" in My Account from "+nice(shiftDate(day,trial?5:q.days-3))+" for eligible customers.");
  const reward=planReward(term,q.total,0,s);
  if(reward.earned)line(currency(reward.earned)+" earned after payment verification for a future eligible plan.");
 }
 card.append(element("b","Stock required"));
 const stock=element("ul");
 for(const {row,units} of lines){
  const n=units*q.count,short=n-row.remaining;
  const item=element("li",title(row)+" × "+n+" · "+(row.stock==="missing"?"inventory missing":row.stock==="unlimited"?"no quantity limit":short>0?short+" short":(-short)+" left after reservation"));
  if(row.stock!=="counted"||short>0)item.className="estimate-warning";
  stock.append(item);
 }
 card.append(stock);
 if(!once){
  const details=element("details"),dates=element("ol");
  details.append(element("summary","See "+q.count+" delivery dates"));
  for(let i=0;i<q.count;i++)dates.append(element("li",readableDate(shiftDate(day,i*step))));
  details.append(dates);card.append(details);
 }
 return card;
}

export function initPlanReview(refresh){
 const el=id=>document.getElementById(id);
 const panel=el("planPreview"),body=el("planExample"),input=el("exampleDate"),step=el("exampleStep");
 const packs=el("examplePacks"),add=el("examplePlus"),cards=el("exampleCards"),info=el("exampleNote"),state=el("planState");
 let snapshot=null,rows=[],version=0,active=true,pending=false;
 function clear(){
  version++;pending=false;rows=[];body.hidden=true;
  cards.replaceChildren();packs.replaceChildren();info.textContent="";
 }
 function reset(){
  clear();snapshot=null;state.textContent="Refresh launch checks to load current prices and rules.";
 }
 function preview(){
  cards.replaceChildren();info.textContent="";
  if(!snapshot||!rows.length)return;
  const day=input.value,interval=Number(step.value);
  if(!/^\d{4}-\d\d-\d\d$/.test(day)||day<=todayIndia()||day>"9999-10-01"||![1,2].includes(interval)){
   info.textContent="Choose a future start date for the comparison.";return;
  }
  const lines=[],used=new Set();
  let amount=0;
  for(const div of packs.children){
   const row=rows.find(r=>r.pack===div.querySelector("select").value);
   const entry=div.querySelector("input").value;
   if(!row||used.has(row.pack)){info.textContent="Choose each size just once.";return;}
   if(!/^[0-9]{1,4}$/.test(entry)||+entry<1||+entry>1000){
    info.textContent="Enter 1 to 1,000 whole packs per size for each delivery.";return;
   }
   used.add(row.pack);lines.push({row,units:+entry});amount+=rupees(row.price)*Number(entry);
  }
  const unavailable=lines.filter(x=>x.row.issues.includes("stock")).map(x=>title(x.row));
  info.textContent=currency(amount)+" of products per delivery."+(unavailable.length?" Marked out of stock · "+unavailable.join(", ")+".":"");
  for(const term of ["once","trial7","monthly30","quarterly90"]){
   try{cards.append(compare(term,interval,day,lines,amount,snapshot));}
   catch{const card=element("article");card.append(element("h4",plans[term]),element("p","Cannot estimate this option. Check the quantities, dates and saved rules."));cards.append(card);}
  }
 }
 function sync(){
  const lines=[...packs.children],chosen=new Set(lines.map(d=>d.querySelector("select").value));
  for(const d of lines){
   const select=d.querySelector("select");
   for(const option of select.options)option.disabled=option.value!==select.value&&chosen.has(option.value);
   d.querySelector("button").disabled=lines.length<2;
  }
  add.disabled=lines.length>=Math.min(rows.length,100);
  preview();
 }
 function addLine(){
  const used=new Set([...packs.querySelectorAll("select")].map(s=>s.value));
  const row=rows.find(r=>!used.has(r.pack));
  if(!row||used.size>=100)return;
  const div=element("div"),pick=element("label","Pack"),qty=element("label","Packs per visit");
  const select=element("select"),units=element("input"),remove=element("button","Remove");
  pick.className=qty.className="field";
  for(const r of rows)select.add(new Option(title(r)+" · "+money(r.price),r.pack));
  select.value=row.pack;select.onchange=sync;
  units.inputMode="numeric";units.value="1";units.oninput=preview;
  remove.type="button";remove.className="button secondary";remove.onclick=()=>{div.remove();sync();};
  pick.append(select);qty.append(units);div.append(pick,qty,remove);packs.append(div);sync();
 }
 async function loadRows(){
  if(!active||pending||!snapshot||!panel.open)return;
  clear();pending=true;const token=version;
  state.textContent="Checking pack prices and quantities…";
  try{
   const {data,error}=await supabase.rpc("owner_pack_review");
   if(!active||token!==version)return;
   if(error||!Array.isArray(data?.rows))throw Error();
   rows=data.rows.filter(r=>r.priced===true&&r.pack&&r.next_day===null&&Array.isArray(r.issues)&&
    r.issues.every(k=>["stock","empty","record"].includes(k))&&rupees(r.price)>0&&
    (r.stock==="unlimited"&&r.remaining===null||r.stock==="missing"||r.stock==="counted"&&Number.isSafeInteger(r.remaining)&&r.remaining>=0));
   if(!rows.length){state.textContent="No priced, enabled regular packs are available for comparison.";return;}
   const {r,s}=snapshot;
   state.textContent=(r.open?"":"Ordering is closed. ")+rows.length+" regular sizes. Hidden and date-specific items are excluded."+
     (r.fee==null?" Set the base delivery fee before launch. Prepaid delivery is included.":"")+
     " Reloading resets this example.";
   const tomorrow=shiftDate(todayIndia(),1);
   input.min=tomorrow;input.value=s.planned_launch_date>tomorrow?s.planned_launch_date:tomorrow;
   step.value="1";body.hidden=false;addLine();
  }catch{
   if(token===version){clear();state.textContent="Pack data unavailable. Reload prices and settings to retry.";}
  }finally{if(token===version)pending=false;}
 }
 add.onclick=addLine;step.onchange=preview;input.oninput=preview;
 el("planReload").onclick=refresh;
 panel.ontoggle=()=>{if(!panel.open)clear();else if(!rows.length)void loadRows();};
 supabase.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT"){active=false;reset();panel.open=false;}});
 return {reset,load(r,s){if(active){snapshot={r,s};void loadRows();}}};
}

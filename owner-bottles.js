import {supabase,readSettings,err} from "./farm-core.js";
import {counts,totals,rupees,rowsFor,history} from "./bottles.js?v=20261229b";
const el=id=>document.getElementById(id);
let orders=[],settings=null,customers=new Map(),busy=false,sequence=0;
const current=()=>orders.find(o=>o.order_id===el("bottleOrder").value);
const customer=o=>customers.get(o.user_id)||"Customer "+o.user_id.slice(0,8);
const caption=o=>customer(o)+" · "+o.delivery_date+" · #"+o.order_id.slice(0,8);
function status(msg,failed=false){
 const n=el("bottleStatus");n.textContent=msg;n.className=failed?"error":"notice";
}
function lock(on){
 busy=on;el("reloadBottles").disabled=on;
 for(const id of ["bottleControls","bottleFields"])el(id).disabled=on||!settings;
}
function setOptions(preferred=""){
 const q=el("bottleSearch").value.trim().toLowerCase(),filter=el("bottleView").value;
 const list=orders.filter(o=>{
  if(!(caption(o)+" "+o.order_id).toLowerCase().includes(q))return false;
  const {out,due}=counts(o);
  return filter==="all"||(filter==="new"?!o.issued:filter==="due"?due>0:out>0);
 });
 el("bottleOrder").replaceChildren(new Option(list.length?"Choose a delivery ("+list.length+")":"No matching deliveries",""),...list.map(o=>new Option(caption(o),o.order_id)));
 if(list.some(o=>o.order_id===preferred))el("bottleOrder").value=preferred;
 selectOrder();
}
function selectOrder(){
 const o=current(),id=++sequence,box=el("bottleLog");
 box.replaceChildren();el("bottleDetail").hidden=!o;
 if(!o)return;
 const {out,due,held}=counts(o);
 el("bottleBalance").textContent=caption(o)+" · "+o.packs+" milk packs · "+rupees(o.bottle_rate_paise)+" per bottle. Issued "+o.issued+" · returned "+o.returned+" · outstanding "+out+" · held "+rupees(held)+" · refund due "+rupees(due);
 const choices=[];
 if(!o.issued&&settings.bottles_enabled)choices.push(new Option("Record issue and any deposit received","issue"));
 if(out)choices.push(new Option("Record empty bottles returned","return"));
 if(due)choices.push(new Option("Record refund already paid","refund"));
 el("bottleAction").replaceChildren(...choices);
 el("bottleEntry").hidden=!choices.length;
 el("bottleClosed").textContent=choices.length?"":!o.issued?"Issuing is paused.":"All bottles and refunds settled.";
 setAction();
 if(!o.issued)return;
 box.textContent="Loading history…";
 rowsFor(()=>supabase.from("bottle_movements").select("*").eq("order_id",o.order_id).order("recorded_at",{ascending:false}).order("id"))
  .then(data=>{if(id===sequence)box.innerHTML=history(data);})
  .catch(()=>{if(id===sequence)box.textContent="Could not load history. Refresh and check before recording a transaction.";});
}
function setAction(){
 const o=current(),action=el("bottleAction").value;
 if(!action)return;
 const n=el("bottleUnits");
 n.max=String(action==="issue"?o.packs:action==="return"?o.issued-o.returned:o.returned-o.refunded);
 n.value=n.max;el("bottleMethod").value="";
 el("bottleMethod").disabled=action==="return"||!o.bottle_rate_paise;
 el("bottleMethodBox").hidden=el("bottleMethod").disabled;
 recalculate();
}
function recalculate(){
 const o=current(),count=el("bottleUnits").valueAsNumber,action=el("bottleAction").value;
 el("bottleSum").textContent=!o||!el("bottleUnits").validity.valid?"Check the bottle count.":
  action==="return"?"Return only. Record any refund separately after paying it.":
  (action==="issue"?"Deposit received ":"Refund paid ")+rupees(o.bottle_rate_paise*count);
}
async function load(message="",preferred=""){
 const [prefs,rows,profiles]=await Promise.all([readSettings(),
  rowsFor(()=>supabase.from("bottle_register").select("*").order("delivery_date",{ascending:false}).order("order_id")),
  rowsFor(()=>supabase.from("profiles").select("id,first_name,last_name,phone").order("id"))]);
 if(typeof prefs.bottles_enabled!=="boolean")throw Error("Bottle register is unavailable. Refresh to retry.");
 settings=prefs;orders=rows;customers=new Map(profiles.map(p=>[p.id,[p.first_name,p.last_name,p.phone?.slice(-4)].filter(Boolean).join(" ")]));
 el("bottlesEnabled").checked=prefs.bottles_enabled;el("bottleRate").value=String(prefs.bottle_rate_paise/100);
 const s=totals(orders);
 el("bottleSummary").textContent=(prefs.bottles_enabled?"Enabled":"Paused")+" · "+s.out+" bottles outstanding · "+rupees(s.held)+" held · "+rupees(s.due)+" due back";
 setOptions(preferred);
 status(message||"Register up to date. Only delivered milk orders with bottle terms appear here.");
}
async function run(job){
 if(busy)return;
 lock(true);
 try{await job();}
 catch(e){settings=null;status(err(e)+" Refresh and check the register before retrying.",true);}
 finally{lock(false);}
}
export function refreshBottles(){return run(()=>load());}
export function initBottles(){
 el("reloadBottles").onclick=refreshBottles;
 el("bottleSearch").oninput=()=>setOptions();
 el("bottleView").onchange=()=>setOptions();
 el("bottleOrder").onchange=selectOrder;
 el("bottleAction").onchange=setAction;
 el("bottleUnits").oninput=recalculate;
 el("bottleConfig").onsubmit=e=>{
  e.preventDefault();if(!settings||busy)return;
  const bottles_enabled=el("bottlesEnabled").checked,bottle_rate_paise=Math.round(el("bottleRate").valueAsNumber*100);
  if(!confirm((bottles_enabled?"Enable new bottle issues at "+rupees(bottle_rate_paise)+" per bottle?":"Pause new bottle issues?")+" Existing delivery rates, returns and refunds are preserved."))return;
  void run(async()=>{
   const {data,error}=await supabase.from("settings").update({bottles_enabled,bottle_rate_paise}).eq("id",1)
    .eq("bottles_enabled",settings.bottles_enabled).eq("bottle_rate_paise",settings.bottle_rate_paise).select("id").maybeSingle();
   if(error||!data)throw Error("Could not confirm the settings. They may have changed elsewhere.");
   await load("Bottle settings saved.");
  });
 };
 el("bottleRecord").onsubmit=e=>{
  e.preventDefault();const o=current(),action=el("bottleAction").value;
  if(!settings||busy||!o||!action)return;
  const units=el("bottleUnits").valueAsNumber,method=el("bottleMethod").disabled?"none":el("bottleMethod").value;
  const amount=method==="none"?"":(action==="refund"?" Already refunded ":" Already collected ")+rupees(units*o.bottle_rate_paise)+" via "+method.toUpperCase()+".";
  const verb={issue:"Issued",return:"Received back",refund:"Refunded"}[action];
  if(!confirm(caption(o)+"\n"+verb+" × "+units+"."+amount+"\n"+(action==="issue"?"Confirm the customer agreed and this is the full issue count for this delivery. ":"")+"This only records a completed handover. No money will be transferred. Save?"))return;
  void run(async()=>{
   const p_key=crypto.randomUUID();
   const {data,error}=await supabase.rpc("log_bottles",{p_key,p_order:o.order_id,p_action:action,p_units:units,p_method:method,p_rate:o.bottle_rate_paise,p_issued:o.issued,p_returned:o.returned,p_refunded:o.refunded});
   if(error||data!==p_key)throw Error("Could not confirm the entry.");
   el("bottleView").value="all";
   await load(verb+" × "+units+" recorded."+amount,o.order_id);
   el("bottleStatus").scrollIntoView({block:"nearest"});
  });
 };
}

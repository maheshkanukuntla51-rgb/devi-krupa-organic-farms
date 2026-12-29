import {supabase,esc,money,todayIndia,readableDate} from "./farm-core.js";
import {shiftDate} from "./plan-billing.js?v=20261229e";

// All private records are held only for the current owner session.
const get=id=>document.getElementById(id);
let purchaseBills=new Set();
let config=null,contacts=[],catalog=[],bills=[],entries=[],selected="",filter="all",search="",busy=false,generation=0;
let te=false;
try{te=(localStorage.getItem("dko_supplier_lang")||localStorage.getItem("dko_language"))==="te";}catch{}
const t=(en,telugu)=>te?telugu:en;
const paise=n=>Math.round(Number(n)*100);
const cash=n=>money(n/100);
const labels=()=>({opening:t("Opening balance","ప్రారంభ బకాయి"),bill:t("Supplier bill","సరఫరాదారు బిల్లు"),payment:t("Payment recorded","నమోదైన చెల్లింపు")});
const methods=()=>({cash:t("Cash","నగదు"),upi:"UPI",bank:t("Bank transfer","బ్యాంకు బదిలీ"),cheque:t("Cheque","చెక్కు"),other:t("Other","ఇతర")});
const dateText=d=>te?new Date(d+"T12:00:00+05:30").toLocaleDateString("te-IN",{dateStyle:"medium",timeZone:"Asia/Kolkata"}):readableDate(d);
const selectedRow=()=>contacts.find(s=>s.id===selected);
const openBills=id=>bills.filter(b=>b.supplier_id===id&&paise(b.outstanding)>0);
const sum=rows=>rows.reduce((n,b)=>n+paise(b.outstanding),0);
const overdue=b=>b.due_date<todayIndia()&&paise(b.outstanding)>0;
const btn=(action,text,style="button secondary",id="")=>`<button type="button" class="${style}" data-sd="${action}" data-key="${esc(id)}">${esc(text)}</button>`;
const option=(value,label,active)=>`<option value="${esc(value)}" ${value===active?"selected":""}>${esc(label)}</option>`;
function announce(msg,error=false){
 const node=get("sdStatus");if(!node)return;
 node.textContent=msg;node.className=error?"error":"sd-status";
}
export async function allRows(query){
 const out=[];
 for(let i=0;;i+=200){
  const r=await query().range(i,i+199);
  if(r.error||!Array.isArray(r.data))throw Error("load");
  out.push(...r.data);
  if(r.data.length<200)return out;
 }
}
function clean(){
 purchaseBills.clear();
 ++generation;busy=false;config=null;contacts=[];catalog=[];bills=[];entries=[];selected=search="";filter="all";
 get("sdDialog")?.close();get("tab-suppliers").replaceChildren();
}
function draw(){
 const root=get("tab-suppliers");
 root.lang=te?"te":"en";
 root.innerHTML=`<div class="sd-head">
 <div><h2>${t("Suppliers","సరఫరాదారులు")}</h2><p class="sd-text">${t("Trade contacts, buying prices and amounts due","సంప్రదింపు వివరాలు, కొనుగోలు ధరలు, బకాయిలు")}</p></div>
 <div class="actions"><select id="sdLanguage" aria-label="Language / భాష">${option("en","English",te?"":"en")}${option("te","తెలుగు",te?"te":"")}</select>
 ${btn("reload",t("Refresh","రిఫ్రెష్"))}
 ${config?btn("toggle",config.enabled?t("Pause changes","మార్పులు నిలిపివేయండి"):t("Enable suppliers","ప్రారంభించండి"),config.enabled?"button secondary":"button"):""}
 </div></div>
 <div role="status" aria-live="polite" id="sdStatus" class="sd-status"></div>
 <dialog id="sdDialog" aria-labelledby="sdDialogTitle"></dialog>`;
 if(!config)return;
 const active=contacts.filter(s=>s.active).length;
 const metrics=[
  [t("Active suppliers","క్రియాశీల సరఫరాదారులు"),active+" / "+contacts.length,""],
  [t("Open bills","పెండింగ్ బిల్లులు"),bills.filter(b=>paise(b.outstanding)>0).length,""],
  [t("Outstanding","మొత్తం బకాయి"),cash(sum(bills)),"sd-total"],
  [t("Overdue","గడువు దాటిన బకాయి"),cash(sum(bills.filter(overdue))),bills.some(overdue)?"sd-late":""]
 ];
 root.insertAdjacentHTML("beforeend",`${config.enabled?"":'<p class="notice">'+t("Read only. Enable suppliers to add contacts or record bills and payments.","చూడటానికి మాత్రమే. రికార్డులు మార్చడానికి సరఫరాదారుల విభాగాన్ని ప్రారంభించండి.")+'</p>'}
 <div class="sd-metrics">${metrics.map(([key,value,kind])=>`<div class="sd-metric ${kind}">${key}<strong>${esc(value)}</strong></div>`).join("")}</div>
 <div class="sd-grid">
 <section class="card sd-stack">
 <div class="sd-row"><h3>${t("Directory","జాబితా")}</h3>${config.enabled?btn("new",t("+ Add supplier","+ సరఫరాదారు"),"button"):""}</div>
 <label class="field">${t("Search contacts or products","పేరు, ఫోన్ లేదా ఉత్పత్తి వెతకండి")}<input id="sdSearch" type="search" value="${esc(search)}" placeholder="${t("Name, phone, village or item","పేరు, ఫోన్, ఊరు, వస్తువు")}" autocomplete="off"></label>
 <select id="sdFilter" aria-label="${t("Filter suppliers","సరఫరాదారుల ఫిల్టర్")}">${[["all",t("All suppliers","అందరూ")],["active",t("Active","క్రియాశీలం")],["paused",t("Paused","నిలిపివేసినవి")],["due",t("Outstanding","బకాయి ఉన్నవి")],["late",t("Overdue","గడువు దాటినవి")]].map(([k,v])=>option(k,v,filter)).join("")}</select>
 <div id="sdList" class="sd-list"></div></section>
 <section id="sdDetail" tabindex="-1" class="card sd-stack"></section></div>`);
 renderList();
}
function renderList(){
 const term=search.trim().toLowerCase(),digits=term.replace(/\D/g,"");
 const rows=contacts.filter(s=>{
  const open=openBills(s.id);
  if(filter==="active"&&!s.active||filter==="paused"&&s.active||filter==="due"&&!open.length||filter==="late"&&!open.some(overdue))return false;
  return !term||[s.name,s.contact,s.phone,s.address,s.email,s.gstin,...s.quotes.map(q=>q.item)].some(x=>x?.toLowerCase().includes(term))||
    (digits.length>=4&&s.phone.includes(digits.slice(-10)));
 });
 if(!rows.some(s=>s.id===selected))selected=rows[0]?.id||"";
 get("sdList").innerHTML=rows.map(s=>{
  const open=openBills(s.id);
  return `<button type="button" data-sd="select" data-key="${esc(s.id)}" class="sd-person" aria-pressed="${s.id===selected}">
   <b>${esc(s.name)}</b><small>${esc([s.contact,s.phone].filter(Boolean).join(" · "))}</small>
   <small class="${open.some(overdue)?"sd-late":""}">${s.active?"":t("Paused · ","నిలిపివేశారు · ")}${open.length?cash(sum(open))+" "+t("due","బకాయి"):t("No dues","బకాయి లేదు")}</small></button>`;
 }).join("")||`<p class="sd-text">${contacts.length?t("No matches","సరిపోలే వివరాలు లేవు"):t("No suppliers yet","ఇంకా సరఫరాదారులు లేరు")}</p>`;
 detail();
}
function detail(){
 const s=selectedRow(),panel=get("sdDetail"),on=config.enabled;
 if(!s){
  panel.innerHTML=`<p class="sd-empty">${contacts.length?t("Change your search or filter to find a supplier.","వెతుకుతున్న పదం లేదా ఫిల్టర్ మార్చండి."):t("Start with a farm, grower or packaging supplier. Add agreed prices and any unpaid bills when ready.","రైతు లేదా సరఫరాదారు వివరాలు నమోదు చేసి, ధరలు, బకాయిలు జోడించండి.")}</p>`;
  return;
 }
 const open=openBills(s.id),log=entries.filter(e=>e.supplier_id===s.id);
 const links=[s.phone?`<a href="tel:${esc(s.phone)}">${esc(s.phone)}</a>`:"",s.email?`<a href="mailto:${esc(encodeURIComponent(s.email).replace("%40","@"))}">${esc(s.email)}</a>`:""].filter(Boolean).join(" · ");
 const profile=[esc(s.contact),links,esc(s.address),s.gstin?"GSTIN "+esc(s.gstin):"",esc(s.notes)].filter(Boolean).join("<br>");
 panel.innerHTML=`<div class="sd-row"><h3>${esc(s.name)}</h3><span class="tag">${s.active?t("Active","క్రియాశీలం"):t("Paused","నిలిపివేశారు")}</span></div>
 ${profile?'<div class="sd-contact">'+profile+'</div>':""}
 <div class="sd-row"><span class="sd-text">${t("Payment terms","చెల్లింపు గడువు")} · ${s.terms_days?esc(s.terms_days)+" "+t("days","రోజులు"):t("On receipt","బిల్లు వచ్చిన రోజే")}</span>
 ${on?'<div class="actions">'+btn("edit",t("Edit","సవరించు"))+btn("status",s.active?t("Pause supplier","నిలిపివేయండి"):t("Reactivate","మళ్లీ ప్రారంభించండి"),"sd-tiny")+'</div>':""}</div>
 <details open><summary>${t("Products & buying prices","వస్తువులు, కొనుగోలు ధరలు")} (${s.quotes.length})</summary>
 ${s.quotes.map(q=>`<div class="sd-line"><div>${esc(q.item)} · ${esc(q.unit)}</div><b>${q.price==null?t("Price pending","ధర పెండింగ్"):money(q.price)}</b></div>`).join("")||'<p class="sd-text">'+t("No items recorded.","వస్తువులు నమోదు కాలేదు.")+'</p>'}</details>
 <div class="sd-row"><h3>${t("Outstanding","బకాయి")} · ${cash(sum(open))}</h3>
 ${on&&s.active?btn("bill",t("+ Add bill","+ బిల్లు"),"button"):""}</div>
 ${on&&s.active&&!log.some(e=>e.kind==="opening"&&!e.voided_at)?btn("opening",t("Record an opening balance","ప్రారంభ బకాయి నమోదు"),"sd-tiny"):""}
 <div>${open.map(b=>`<div class="sd-line"><div>
 <b>${esc(b.reference||labels()[b.kind])}</b>
 <div class="${overdue(b)?"sd-late":"sd-text"}">${overdue(b)?t("Overdue","గడువు దాటింది"):t("Due","గడువు")} · ${esc(dateText(b.due_date))}</div>
 <small>${money(b.paid)} / ${money(b.amount)} ${t("paid","చెల్లించారు")}</small></div>
 <b>${money(b.outstanding)}</b>${on?btn("payment",t("Record payment","చెల్లింపు నమోదు"),"button secondary",b.id):""}</div>`).join("")||'<p class="sd-empty">'+t("No unpaid bills.","పెండింగ్ బిల్లులు లేవు.")+'</p>'}</div>
 <details id="sdHistory"><summary>${t("Bill and payment history","బిల్లులు, చెల్లింపుల చరిత్ర")} (${log.length})</summary>
 ${log.map(e=>{
  const parent=log.find(b=>b.id===e.bill_id);
  const canVoid=on&&!purchaseBills.has(e.id)&&!e.voided_at&&!log.some(p=>p.bill_id===e.id&&!p.voided_at);
  const info=[e.reference,purchaseBills.has(e.id)?t("Linked purchase","కొనుగోలు బిల్లు"):"",methods()[e.method],parent?parent.reference||labels().opening:"",e.memo].filter(Boolean).map(esc).join(" · ");
  return `<div class="sd-line"><div><b>${labels()[e.kind]} · ${money(e.amount)}</b>
   <small>${esc(dateText(e.entry_date))} · ${info}</small>
   ${e.voided_at?'<p class="sd-late">'+t("Voided","రద్దు")+' · '+esc(e.void_reason)+'</p>':""}</div>
   ${canVoid?btn("void",t("Void record","నమోదు రద్దు"),"sd-tiny sd-danger",e.id):""}</div>`;
 }).join("")||'<p class="sd-text">'+t("No history yet.","ఇంకా చరిత్ర లేదు.")+'</p>'}</details>`;
}

const field=(label,key,value="",attrs="",type="text")=>`<label class="field">${label}<input type="${type}" name="${key}" value="${esc(value)}" ${attrs}></label>`;
const notes=(label,key,value,limit)=>`<label class="field">${label}<textarea name="${key}" rows="2" maxlength="${limit}">${esc(value)}</textarea></label>`;
const amountAttrs='min="0.01" step="0.01" inputmode="decimal"';
function rate(q={}){
 const id=catalog.some(p=>p.id===q.product_id)?q.product_id:"";
 return `<div class="sd-rate">
 <label class="field sd-wide">${t("Product","ఉత్పత్తి")}
 <select name="product_id">${option("",t("Other item","ఇతర వస్తువు"),id)}${catalog.map(p=>option(p.id,te&&p.name_te?p.name_te:p.name_en,id)).join("")}</select></label>
 <label class="field sd-wide" ${id?"hidden":""}>${t("Item name","వస్తువు పేరు")}<input name="item" value="${esc(id?"":q.item)}" maxlength="120" ${id?"disabled":"required"}></label>
 ${field(t("Unit or pack","కొలత లేదా ప్యాక్"),"unit",q.unit,'required maxlength="40" placeholder="1 kg"')}
 ${field(t("Buying price (₹)","కొనుగోలు ధర (₹)"),"price",q.price,amountAttrs+' max="9999999999.99"',"number")}
 ${btn("remove-rate",t("Remove item","తొలగించు"),"sd-tiny sd-danger")}</div>`;
}
function profileFields(s){
 return `<div class="rule-pair">
 ${field(t("Supplier name *","సరఫరాదారు పేరు *"),"name",s.name,'required minlength="2" maxlength="110" autofocus')}
 ${field(t("Contact person","సంప్రదించాల్సిన వ్యక్తి"),"contact",s.contact,'maxlength="100"')}
 ${field(t("Phone","ఫోన్"),"phone",s.phone,'maxlength="24"',"tel")}
 ${field(t("Email","ఈమెయిల్"),"email",s.email,'maxlength="200"',"email")}
 ${field("GSTIN","gstin",s.gstin,'maxlength="15" pattern="[A-Za-z0-9]{15}"')}
 ${field(t("Days to pay (0 for same day)","చెల్లింపు గడువు (రోజులు)"),"terms_days",s.terms_days||0,'required min="0" max="3650" step="1"',"number")}</div>
 ${notes(t("Address or village","చిరునామా లేదా గ్రామం"),"address",s.address,400)}
 ${notes(t("Private notes","వ్యక్తిగత గమనికలు"),"notes",s.notes,800)}
 <div class="sd-row"><h3>${t("Products & buying prices","వస్తువులు, కొనుగోలు ధరలు")}</h3>${btn("add-rate",t("+ Add item","+ వస్తువు"))}</div>
 <p class="sd-text">${t("Leave unknown prices blank. These rates are private and do not change selling prices.","ధర తెలియకపోతే ఖాళీగా ఉంచండి. ఇవి అమ్మకపు ధరలను మార్చవు.")}</p>
 <div class="sd-stack" id="sdRates">${(s.quotes||[]).map(rate).join("")}</div>`;
}
function entryFields(op,s,row){
 const today=todayIndia(),payment=op==="payment";
 if(op==="void")return `<p class="sd-empty">${esc(row.reference||labels()[row.kind])} · ${money(row.amount)}</p>
 <p>${t("This removes the amount from balances and keeps the original record and reason in history.","బకాయి లెక్కల నుండి మొత్తం తీసివేయబడుతుంది. అసలు నమోదు, కారణం చరిత్రలో ఉంటాయి.")}</p>
 ${field(t("Reason for correction","సవరణకు కారణం"),"reason","","required minlength=2 maxlength=240 autofocus")}`;
 const ref=op==="bill"?t("Bill number *","బిల్లు సంఖ్య *"):payment?t("Transaction reference","లావాదేవీ సంఖ్య"):t("Reference","వివరాలు");
 return `<p class="sd-empty">${payment?esc(row.reference||labels().opening)+" · "+money(row.outstanding)+" "+t("due. Record a payment already made. This does not send money.","బకాయి. ఇప్పటికే చేసిన చెల్లింపును నమోదు చేయండి. డబ్బు పంపబడదు."):
 op==="opening"?t("Only enter previous dues that you won't add as separate bills.","విడిగా బిల్లులు నమోదు చేయని పాత బకాయిలు మాత్రమే నమోదు చేయండి."):
 t("This records the amount due. Stock and selling prices stay unchanged.","ఈ నమోదు బకాయిలకు మాత్రమే. నిల్వ, అమ్మకపు ధరలు మారవు.")}</p>
 <div class="rule-pair">
 ${field(t("Amount (₹)","మొత్తం (₹)"),"amount","",amountAttrs+' autofocus required max="'+(payment?row.outstanding:"9999999999.99")+'"',"number")}
 ${field(ref,"reference","",'maxlength="100" '+(op==="bill"?"required":""))}
 ${field(payment?t("Payment date","చెల్లింపు తేదీ"):t("Entry date","నమోదు తేదీ"),"entry_date",today,'required max="'+today+'"'+(payment?' min="'+row.entry_date+'"':""),"date")}
 ${payment?'<label class="field">'+t("Paid by","చెల్లింపు పద్ధతి")+'<select name="method" required>'+option("",t("Choose method","పద్ధతి ఎంచుకోండి"),"")+Object.entries(methods()).map(([k,v])=>option(k,v)).join("")+'</select></label>':
 field(t("Due date","గడువు తేదీ"),"due_date",shiftDate(today,s.terms_days),'required min="'+today+'"',"date")}</div>
 ${notes(t("Notes","గమనికలు"),"memo","",400)}`;
}
function showForm(op,key){
 const s=op==="create"?{}:selectedRow(),d=get("sdDialog");
 if(!config.enabled||!s)return;
 const row=op==="payment"?openBills(s.id).find(b=>b.id===key):entries.find(e=>e.supplier_id===s.id&&e.id===key);
 if((op==="payment"||op==="void")&&!row)return;
 const title={create:t("Add supplier","సరఫరాదారు నమోదు"),edit:t("Edit supplier","సరఫరాదారు సవరణ"),bill:t("Add bill","బిల్లు నమోదు"),opening:labels().opening,payment:t("Record payment","చెల్లింపు నమోదు"),void:t("Void record","నమోదు రద్దు")}[op];
 const profile=op==="create"||op==="edit";
 d.innerHTML=`<form id="sdForm" autocomplete="off"><fieldset class="sd-stack">
 <div><h2 id="sdDialogTitle">${title}</h2>${s.name?'<p class="sd-text">'+esc(s.name)+'</p>':""}</div>
 ${profile?profileFields(s):entryFields(op,s,row)}
 <div id="sdError" role="alert" hidden class="error"></div>
 <div class="sd-footer">${btn("cancel",t("Cancel","రద్దు"))}
 <button type="submit" id="sdSubmit" class="button">${op==="void"||op==="payment"?title:t("Save","సేవ్ చేయండి")}</button></div></fieldset></form>`;
 const form=get("sdForm"),id=s.id||crypto.randomUUID(),revision=s.revision||config.revision;
 form.onsubmit=e=>{
  e.preventDefault();if(busy)return;
  const values=Object.fromEntries(new FormData(form));
  if(profile){
   for(const key of ["product_id","item","unit","price"])delete values[key];
   values.quotes=Array.from(form.querySelectorAll(".sd-rate"),r=>{
    const value=k=>r.querySelector('[name="'+k+'"]').value.trim();
    return {product_id:value("product_id")||null,item:value("item"),unit:value("unit"),price:value("price")||null};
   });
  }
  if(op==="payment")values.bill_id=key;
  if(op==="void")values.entry_id=key;
  save(op,{...values,id,revision},form);
 };
 d.oncancel=e=>{if(busy)e.preventDefault();};
 d.showModal();d.scrollTop=0;
}


function failure(error,op){
 if(error?.code==="23505")return ["create","edit"].includes(op)?t("That supplier or GSTIN already exists.","ఈ సరఫరాదారు లేదా GSTIN ఇప్పటికే ఉంది."):t("That reference or opening balance already exists. Check history.","ఈ సంఖ్య లేదా ప్రారంభ బకాయి ఇప్పటికే ఉంది. చరిత్ర చూడండి.");
 if(/refresh|paused|reactivate/i.test(error?.message))return t("The register changed. Close this form and refresh before trying again.","వివరాలు మారాయి. ఫారమ్ మూసి రిఫ్రెష్ చేయండి.");
 if(/exceeds/i.test(error?.message))return t("Payment exceeds the balance due.","చెల్లింపు బకాయి కంటే ఎక్కువ.");
 if(/only once/.test(error?.message))return t("Use each item and unit only once.","ఒకే వస్తువు, కొలత మళ్లీ నమోదు చేయవద్దు.");
 if(error?.code==="23514"||error?.code==="P0001")return ["create","edit"].includes(op)?
  t("Check the name, phone (7–15 digits), email, GSTIN and item details.","పేరు, ఫోన్, ఈమెయిల్, GSTIN, వస్తువులను తనిఖీ చేయండి."):
  t("Check the amount, dates and reference, then try again.","మొత్తం, తేదీలు, వివరాలు తనిఖీ చేసి మళ్లీ ప్రయత్నించండి.");
 return t("Save unconfirmed. Refresh and check the register before retrying.","నమోదు నిర్ధారణ కాలేదు. మళ్లీ ప్రయత్నించే ముందు రిఫ్రెష్ చేసి చూడండి.");
}
async function save(op,payload,form){
 if(busy)return;
 const stamp=generation;
 busy=true;
 const fields=form?.querySelector("fieldset"),err=get("sdError");
 if(fields){fields.disabled=true;err.hidden=true;}
 else announce(t("Saving…","సేవ్ అవుతోంది…"));
 try{
  const result=await supabase.rpc("manage_supplier",{p_action:op,p_data:payload});
  if(stamp!==generation)return;
  if(result.error||!result.data)throw result.error||Error();
 }catch(error){
  if(stamp!==generation)return;
  busy=false;
  if(fields){
   fields.disabled=false;err.hidden=false;err.textContent=failure(error,op);
   err.scrollIntoView({block:"nearest"});
  }else announce(failure(error,op),true);
  return;
 }
 busy=false;
 if(form)get("sdDialog").close();
 if(op==="create"||op==="edit"){search="";filter="all";selected=payload.id;}
 await refreshSuppliers(true);
}
export async function refreshSuppliers(saved=false){
 if(busy||get("sdDialog")?.open)return;
 const stamp=++generation;
 busy=true;config=null;draw();announce(t("Checking supplier records…","సరఫరాదారుల వివరాలు లోడ్ అవుతున్నాయి…"));
 try{
  const settings=await supabase.from("supplier_settings").select("*").eq("id",1).maybeSingle();
  if(settings.error||!settings.data)throw Error();
  const people=await allRows(()=>supabase.from("suppliers").select("*").order("name").order("id"));
  const [products,moneyDue,links,history]=await Promise.all([
   allRows(()=>supabase.from("products").select("id,name_en,name_te").order("name_en").order("id")),
   allRows(()=>supabase.from("supplier_payables").select("*").order("due_date").order("id")),
   allRows(()=>supabase.from("purchase_receipts").select("bill_id,voided_at").order("id")),
   allRows(()=>supabase.from("supplier_entries").select("id,supplier_id,kind,bill_id,amount,entry_date,reference,method,memo,voided_at,void_reason").order("entry_date",{ascending:false}).order("recorded_at",{ascending:false}).order("id"))
  ]);
  if(stamp!==generation)return;
  purchaseBills=new Set(links.filter(r=>!r.voided_at).map(r=>r.bill_id));
  config=settings.data;contacts=people;catalog=products;bills=moneyDue;entries=history;
  draw();if(saved)announce(t("Saved. Balances updated.","సేవ్ అయింది. బకాయిలు నవీకరించబడ్డాయి."));
 }catch{
  if(stamp!==generation)return;
  clean();draw();
  announce(saved?t("Saved. Refresh to reload balances.","సేవ్ అయింది. బకాయిల కోసం రిఫ్రెష్ చేయండి."):
   t("Could not load the register. Check your owner session and refresh.","వివరాలు అందలేదు. లాగిన్ తనిఖీ చేసి రిఫ్రెష్ చేయండి."),true);
 }finally{if(stamp===generation)busy=false;}
}
export function openSupplier(id){
 selected=id;filter="all";search="";
 document.querySelector('[data-tab="suppliers"]').click();
 get("tab-suppliers").scrollIntoView({block:"start"});
}
export function initSuppliers(){
 const root=get("tab-suppliers");
 supabase.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT")clean();});
 root.addEventListener("input",e=>{
  if(e.target.id==="sdSearch"){search=e.target.value;renderList();}
 });
 root.addEventListener("change",e=>{
  const el=e.target;
  if(el.id==="sdLanguage"){
   te=el.value==="te";try{localStorage.setItem("dko_supplier_lang",el.value);}catch{}
   if(!busy)draw();
  }else if(el.id==="sdFilter"){filter=el.value;renderList();}
  else if(el.name==="product_id"){
   const other=el.closest(".sd-rate").querySelector('[name="item"]');
   other.disabled=other.parentElement.hidden=!!el.value;other.required=!el.value;
  }else if(el.name==="entry_date"&&el.value&&el.validity.valid){
   const due=el.form.elements.due_date;
   if(due){due.min=el.value;due.value=shiftDate(el.value,selectedRow().terms_days);}
  }
 });
 root.addEventListener("click",e=>{
  const node=e.target.closest("button[data-sd]");
  if(!node||busy)return;
  const {sd:op,key}=node.dataset;
  if(op==="reload")return refreshSuppliers();
  if(!config)return;
  if(op==="cancel")return get("sdDialog").close();
  if(op==="toggle"){
   if(config.enabled&&!confirm(t("Pause supplier changes? Saved records will remain visible to owners.","మార్పులు ఆపాలా? యజమాని రికార్డులు చూడవచ్చు.")))return;
   return save("toggle",{enabled:!config.enabled,revision:config.revision});
  }
  if(op==="select"){
   selected=key;renderList();get("sdDetail").focus({preventScroll:true});
   if(matchMedia("(max-width:830px)").matches)get("sdDetail").scrollIntoView({block:"start"});
   return;
  }
  if(!config.enabled)return;
  if(op==="status"){
   const s=selectedRow();
   if(s.active&&!confirm(t("Pause new bills for this supplier? Existing bills can still be paid.","కొత్త బిల్లులు ఆపాలా? పాత బిల్లులకు చెల్లింపులు నమోదు చేయవచ్చు.")))return;
   return save(op,{id:s.id,revision:s.revision,active:!s.active});
  }
  if(op==="add-rate"){
   const rows=get("sdRates");
   if(rows.childElementCount>=250)return;
   rows.insertAdjacentHTML("beforeend",rate());rows.lastElementChild.querySelector("select").focus();return;
  }
  if(op==="remove-rate")return node.closest(".sd-rate").remove();
  showForm(op==="new"?"create":op,key);
 });
}

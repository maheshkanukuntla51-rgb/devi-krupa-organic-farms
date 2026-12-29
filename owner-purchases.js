import {supabase,esc,money,todayIndia,readableDate} from "./farm-core.js";
import {shiftDate} from "./plan-billing.js?v=20261229e";
import {workbook} from "./workbook.js?v=20261227j";
import {allRows,openSupplier} from "./owner-suppliers.js?v=20261229g";

const get=id=>document.getElementById(id);
let config=null,enabled=false,people=[],goods=[],packs=[],bills=[],history=[],visible=[],busy=false,version=0,te=false;
let filter={search:"",state:"",from:"",to:"",supplier:""};
try{te=(localStorage.getItem("dko_purchase_lang")||localStorage.getItem("dko_supplier_lang")||localStorage.getItem("dko_language"))==="te";}catch{}
const t=(en,local)=>te?local:en;
const choice=(v,label,sel)=>`<option value="${esc(v)}" ${v===sel?"selected":""}>${esc(label)}</option>`;
const btn=(op,label,key="",css="button secondary")=>`<button type="button" data-pd="${op}" data-id="${esc(key)}" class="${css}">${label}</button>`;
const field=(name,title,value,attrs="",type="text")=>`<label class="field">${title}<input type="${type}" name="${name}" value="${esc(value)}" ${attrs}></label>`;
const select=(name,title,opts,attrs="")=>`<label class="field">${title}<select name="${name}" ${attrs}>${opts}</select></label>`;
const costs='inputmode="decimal" min="0" max="9999999999.99" step="0.01"';
const vendor=id=>people.find(p=>p.id===id);
const payable=r=>bills.find(b=>b.id===r.bill_id);
const dateLabel=d=>te?new Date(d+"T12:00:00+05:30").toLocaleDateString("te-IN",{dateStyle:"medium",timeZone:"Asia/Kolkata"}):readableDate(d);
const paise=n=>Math.round(Number(n)*100);
const cash=n=>money(n/100);
const editable=()=>config?.enabled&&enabled;
const resetFilters=()=>{filter={search:"",state:"",from:"",to:"",supplier:""};};
const paidState=r=>r.voided_at?"void":!payable(r)?"unknown":Number(payable(r).outstanding)>0?"due":"paid";
const labels=()=>({due:t("Payment due","బకాయి"),paid:t("Paid","చెల్లించారు"),void:t("Voided","రద్దు"),unknown:t("Refresh to verify","రిఫ్రెష్ చేయండి")});
function message(msg,error=false){
 const el=get("pdStatus");if(!el)return;
 el.textContent=msg;el.className=error?"error":"sd-status";
}
function clear(){
 version++;busy=false;config=null;enabled=false;people=[];goods=[];packs=[];bills=[];history=[];visible=[];resetFilters();
 get("pdDialog")?.close();get("tab-purchases").replaceChildren();
}
function draw(){
 const root=get("tab-purchases");
 root.lang=te?"te":"en";
 root.innerHTML=`<div class="sd-head"><div><h2>${t("Purchases","కొనుగోళ్లు")}</h2>
 <p class="sd-text">${t("Received goods, buying costs and supplier bills","అందిన వస్తువులు, కొనుగోలు ధరలు, సరఫరాదారుల బిల్లులు")}</p></div>
 <div class="actions"><select id="pdLanguage" aria-label="Language / భాష">${choice("en","English") + choice("te","తెలుగు",te?"te":"")}</select>
 ${btn("reload",t("Refresh","రిఫ్రెష్"))}
 ${config?btn("toggle",config.enabled?t("Pause changes","మార్పులు ఆపండి"):t("Enable purchases","కొనుగోళ్లు ప్రారంభించండి"),"",config.enabled?"button secondary":"button"):""}</div></div>
 <div role="status" class="sd-status" id="pdStatus"></div><dialog id="pdDialog" aria-labelledby="pdTitle"></dialog>`;
 if(!config)return;
 const ready=people.some(s=>s.active);
 root.insertAdjacentHTML("beforeend",`<div class="sd-stack">
 ${config.enabled?"":'<p class="notice">'+t("Read only. Enable purchases to record received items.","చూడటానికి మాత్రమే. నమోదు చేయడానికి కొనుగోళ్లు ప్రారంభించండి.")+'</p>'}
 ${enabled&&ready?"":'<p class="notice">'+(!enabled?t("Enable Suppliers before receiving or correcting purchases.","కొనుగోళ్లకు ముందు సరఫరాదారుల విభాగం ప్రారంభించండి."):t("Add or reactivate a supplier first.","ముందుగా సరఫరాదారును చేర్చండి లేదా మళ్లీ ప్రారంభించండి."))+'</p>'}
 <div class="sd-row"><div class="actions">
 ${editable()&&ready?btn("new",t("+ Receive purchase","+ కొనుగోలు నమోదు"),"","button"):""}
 ${btn("supplier",t("Suppliers & payments","సరఫరాదారులు, చెల్లింపులు"))}</div>
 ${btn("export",t("Download Excel","ఎక్సెల్ డౌన్‌లోడ్"))}</div>
 <div class="pd-filters card" id="pdFilters">
 ${field("search",t("Bill, item or batch","బిల్లు, వస్తువు, బ్యాచ్"),filter.search,'autocomplete="off"',"search")}
 ${select("supplier",t("Supplier","సరఫరాదారు"),choice("",t("All suppliers","అందరూ"))+people.map(s=>choice(s.id,s.name,filter.supplier)).join(""))}
 ${select("state",t("Status","స్థితి"),choice("",t("All","అన్నీ"))+["due","paid","void"].map(v=>choice(v,labels()[v],filter.state)).join(""))}
 ${field("from",t("From","నుండి"),filter.from,"","date")}
 ${field("to",t("Through","వరకు"),filter.to,"","date")}
 ${btn("reset",t("Clear","క్లియర్"),"","sd-tiny")}</div>
 <div class="sd-metrics" id="pdTotals"></div>
 <div id="pdList" class="sd-stack"></div></div>`);
 renderHistory();
}
function renderHistory(){
 const q=filter.search.trim().toLowerCase();
 visible=history.filter(r=>(!filter.from||r.purchased_on>=filter.from)&&(!filter.to||r.purchased_on<=filter.to)&&
 (!filter.supplier||r.supplier_id===filter.supplier)&&(!filter.state||paidState(r)===filter.state)&&
 (!q||[r.reference,r.supplier_name,...r.purchase_lines.flatMap(x=>[x.item,x.batch])].some(v=>v.toLowerCase().includes(q))));
 const rows=visible.filter(r=>!r.voided_at);
 const amount=rows.reduce((s,r)=>s+paise(r.amount),0);
 const due=rows.reduce((s,r)=>s+paise(payable(r)?.outstanding||0),0);
 const units=rows.flatMap(r=>r.purchase_lines).reduce((s,l)=>s+l.stock_added,0);
 const metrics=[[t("Valid receipts","సరైన బిల్లులు"),rows.length],[t("Purchase total","కొనుగోలు మొత్తం"),cash(amount)],
  [t("Current dues","ప్రస్తుత బకాయిలు"),rows.some(r=>!payable(r))?"—":cash(due)],[t("Packs added","చేర్చిన ప్యాకెట్లు"),units]];
 get("pdTotals").innerHTML=metrics.map(([k,v],i)=>`<div class="sd-metric ${i===1?"sd-total":""}">${k}<strong>${esc(v)}</strong></div>`).join("");
 get("tab-purchases").querySelector('[data-pd="export"]').disabled=!visible.length;
 get("pdList").innerHTML=visible.map(r=>{
  const b=payable(r),state=paidState(r);
  return `<details class="card pd-receipt" data-receipt="${esc(r.id)}">
  <summary><span>${esc(r.supplier_name)} · ${esc(r.reference)}</span>
  <span>${money(r.amount)} · ${labels()[state]}</span>
  <small class="sd-text">${esc(dateLabel(r.purchased_on))}${state==="due"?" · "+money(b.outstanding)+" "+t("due by","గడువు")+" "+esc(dateLabel(b.due_date)):""}</small></summary>
  ${r.purchase_lines.map(l=>`<div class="sd-line"><div><b>${esc(l.item)} · ${esc(l.unit)}</b>
    ${esc(l.quantity)} × ${money(l.unit_price)} · ${l.stock_added?t("Stock","నిల్వ")+" +"+l.stock_added:t("Record only","నమోదు మాత్రమే")}
    <div class="sd-text">${l.batch?t("Batch","బ్యాచ్")+" "+esc(l.batch):""} ${l.expires_on?t("Expiry","గడువు")+" "+esc(dateLabel(l.expires_on)):""}</div></div><b>${money(l.amount)}</b></div>`).join("")}
  <p class="sd-text">${t("Other charges","అదనపు ఖర్చులు")} ${money(r.charges)} · ${t("Discount","తగ్గింపు")} ${money(r.discount)}</p>
  <p class="sd-text">${r.created_bill?t("New bill","కొత్త బిల్లు"):t("Existing bill","పాత బిల్లు")} ·
   ${r.cost_id?t("Linked product cost","ఉత్పత్తి ఖర్చుకు అనుసంధానం"):t("No cost posted","ఖర్చు నమోదు కాలేదు")}</p>
  ${r.notes?"<p>"+esc(r.notes)+"</p>":""}
  ${r.voided_at?'<p class="sd-late">'+t("Voided","రద్దు")+" · "+esc(r.void_reason)+"</p>":""}
  <div class="sd-row">${btn("supplier",t("View supplier & payments","చెల్లింపులు చూడండి"),r.supplier_id)}
  ${editable()&&!r.voided_at?btn("void",t("Void purchase","కొనుగోలు రద్దు"),r.id,"sd-tiny sd-danger"):""}</div></details>`;
 }).join("")||'<div class="sd-empty">'+(filter.from&&filter.to&&filter.from>filter.to?t("Check the date range.","తేదీలు తనిఖీ చేయండి."):history.length?t("No matching purchases.","సరిపోలే కొనుగోళ్లు లేవు."):t("No purchases yet. Record the items when you receive them.","ఇంకా కొనుగోళ్లు లేవు. వస్తువులు అందినప్పుడు నమోదు చేయండి."))+'</div>';
}
function download(){
 const log=[["Date","Supplier","Bill","Amount (INR)","Extra charges","Discount","Current dues","Status","Valid purchase amount","Linked to product costs","Notes","Void reason"]];
 const detail=[["Date","Supplier","Bill","Status","Item","Unit","Quantity","Buying price","Amount","Valid amount","Net packs added","Batch","Expiry"]];
 for(const r of visible){
  const info=[r.purchased_on,r.supplier_name,r.reference],state=paidState(r);
  log.push([...info,Number(r.amount),Number(r.charges),Number(r.discount),payable(r)&&!r.voided_at?Number(payable(r).outstanding):"",state,r.voided_at?0:Number(r.amount),r.cost_id?"Yes":"No",r.notes,r.void_reason||""]);
  for(const l of r.purchase_lines)detail.push([...info,state,l.item,l.unit,Number(l.quantity),Number(l.unit_price),Number(l.amount),r.voided_at?0:Number(l.amount),r.voided_at?0:l.stock_added,l.batch,l.expires_on||""]);
 }
 const a=document.createElement("a"),url=URL.createObjectURL(workbook([["Purchases",log],["Items",detail]]));
 a.download="Devi-Krupa-Purchases-"+todayIndia()+".xlsx";a.href=url;a.click();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}


const val=(root,name)=>root.querySelector('[name="'+name+'"]');
const party=()=>vendor(get("pdVendor").value);
const selectedBill=()=>bills.find(b=>b.id===get("pdBill").value);
const noStock=()=>choice("",t("Record only · no stock change","నమోదు మాత్రమే · నిల్వ మారదు"));
function addLine(){
 const list=get("pdLines");
 if(list.children.length>=100)return;
 get("pdForm").querySelector('[data-pd="add"]').disabled=list.children.length===99;
 const quotes=party()?.quotes||[];
 const menu=choice("",t("Other item","ఇతర వస్తువు"))+
 (quotes.length?`<optgroup label="${t("Supplier prices","సరఫరాదారు ధరలు")}">${quotes.map((q,i)=>choice("q"+i,q.item+" · "+q.unit+(q.price?" · "+money(q.price):""))).join("")}</optgroup>`:"")+
 `<optgroup label="${t("Catalogue","ఉత్పత్తులు")}">${goods.map(p=>choice(p.id,te&&p.name_te?p.name_te:p.name_en)).join("")}</optgroup>`;
 list.insertAdjacentHTML("beforeend",`<div class="pd-item sd-stack">
 <div class="sd-row"><b class="pd-amount">₹0</b>${btn("remove",t("Remove","తొలగించు"),"","sd-tiny sd-danger")}</div>
 ${select("source",t("Product or supplier price","ఉత్పత్తి లేదా సరఫరాదారు ధర"),menu)}
 ${field("item",t("Item name","వస్తువు పేరు"),"",'required maxlength="120"')}
 ${select("variant",t("Stock update","నిల్వ మార్పు"),noStock())}
 <div class="pd-three">
 ${field("unit",t("Unit or pack","కొలత లేదా ప్యాక్"),"",'required maxlength="80" placeholder="kg"')}
 ${field("quantity",t("Quantity","పరిమాణం"),"1",'required min="0.001" step="0.001" max="100000000" inputmode="decimal"',"number")}
 ${field("price",t("Unit cost (₹)","ధర (₹)"),"",costs.replace('min="0"','min="0.01"')+" required","number")}</div>
 <details><summary>${t("Batch & expiry (optional)","బ్యాచ్, గడువు (ఐచ్ఛికం)")}</summary>
 <div class="rule-pair">${field("batch",t("Batch","బ్యాచ్"),"","maxlength=80")}
 ${field("expiry",t("Expiry date","గడువు తేదీ"),"","","date")}</div></details></div>`);
 for(const button of list.querySelectorAll('[data-pd="remove"]'))button.hidden=list.children.length===1;
 if(list.children.length>1)val(list.lastElementChild,"source").focus();
}
function pickSource(row){
 const source=val(row,"source").value;
 const quote=source.startsWith("q")?party().quotes[Number(source.slice(1))]:null;
 const id=quote?quote.product_id:source;
 const p=goods.find(x=>x.id===id);
 const other=val(row,"item");
 row.dataset.product=p?.id||"";
 other.value=p?.name_en||quote?.item||"";
 other.disabled=other.parentElement.hidden=!!p;
 const options=p?packs.filter(v=>v.product_id===p.id):[];
 val(row,"variant").innerHTML=(p&&!options.length?choice("",t("Record only · no tracked packs","నమోదు మాత్రమే · నిల్వ లెక్కించే ప్యాకెట్లు లేవు")):noStock())+options.map(v=>choice(v.id,t("Add packs","ప్యాకెట్లు చేర్చు")+" · "+v.size+" · "+v.remaining+" "+t("free","అందుబాటులో"))).join("");
 val(row,"price").value=quote?.price??"";
 const unit=val(row,"unit");
 unit.readOnly=false;unit.value=quote?.unit||"";
 val(row,"quantity").step=val(row,"quantity").min="0.001";
}
function pickPack(row){
 const v=packs.find(p=>p.id===val(row,"variant").value);
 const unit=val(row,"unit"),qty=val(row,"quantity");
 unit.readOnly=!!v;
 if(v){
  if(unit.value&&unit.value.trim().toLowerCase()!==v.size.trim().toLowerCase())val(row,"price").value="";
  unit.value=v.size;
 }
 qty.step=qty.min=v?"1":"0.001";
}
function syncDay(){
 const form=get("pdForm"),d=val(form,"purchased_on").value,due=val(form,"due_date");
 if(!d||d>todayIndia()||d.length!==10)return;
 due.min=d;due.value=shiftDate(d,party().terms_days);
}
function syncBill(){
 const b=selectedBill(),fields=get("pdDates");
 fields.hidden=fields.disabled=!!b;
 get("pdExisting").textContent=b?dateLabel(b.entry_date)+" · "+money(b.amount)+" · "+t("Current dues","ప్రస్తుత బకాయి")+" "+money(b.outstanding):"";
 recalc();
}
function syncVendor(){
 const s=party();get("pdVendor").dataset.previous=s.id;
 const available=bills.filter(b=>b.kind==="bill"&&b.supplier_id===s.id&&!history.some(r=>r.bill_id===b.id&&!r.voided_at));
 get("pdBill").innerHTML=choice("",t("Create a new bill","కొత్త బిల్లు"))+available.map(b=>choice(b.id,b.reference+" · "+money(b.amount))).join("");
 get("pdLines").replaceChildren();addLine();syncDay();syncBill();
}
function linePayload(row){
 const value=k=>val(row,k).value.trim();
 return {product_id:row.dataset.product||null,variant_id:value("variant")||null,item:value("item"),unit:value("unit"),
  quantity:value("quantity"),unit_price:value("price"),batch:value("batch"),expires_on:value("expiry")||null};
}
// Multiply thousandths of a unit by paise, then round each line once as in PostgreSQL.
function recalc(){
 const form=get("pdForm"),lines=[];
 let sub=0,units=0;
 for(const row of get("pdLines").children){
  const item=linePayload(row);lines.push(item);
  const q=Math.round(Number(item.quantity)*1000),p=paise(item.unit_price);
  const amount=Number.isSafeInteger(q)&&Number.isSafeInteger(p)?Number((BigInt(q)*BigInt(p)+500n)/1000n):0;
  sub+=amount;
  if(item.variant_id)units+=Number(item.quantity);
  row.querySelector(".pd-amount").textContent=cash(amount);
 }
 const fees=paise(val(form,"charges").value),less=paise(val(form,"discount").value);
 const total=sub+fees-less,b=selectedBill();
 const problem=less>sub?t("Discount exceeds subtotal.","తగ్గింపు మొత్తం ఎక్కువగా ఉంది."):
  total>999999999999?t("Check the total amount.","మొత్తం తనిఖీ చేయండి."):
  b&&paise(b.amount)!==total?t("Match the bill total of ","బిల్లు మొత్తంతో సరిపోలాలి ")+money(b.amount):"";
 const info=get("pdPreview");
 info.innerHTML=`<div class="sd-row"><span>${t("Items","వస్తువులు")} · ${cash(sub)}</span><b>${t("Total","మొత్తం")} ${cash(total)}</b></div>
 <div>${t("Packs to add","చేర్చే ప్యాకెట్లు")} · ${esc(units)} · ${val(form,"post_cost").checked?t("Post cost to reports","ఖర్చు నివేదికలో చేరుతుంది"):t("No cost in reports","నివేదికలో ఖర్చు చేరదు")}</div>
 ${problem?'<strong class="sd-late">'+esc(problem)+'</strong>':""}`;
 get("pdSubmit").disabled=!!problem||total<=0;
 return {lines,units,total,problem};
}
function modal(title,html,submit){
 const d=get("pdDialog");
 d.innerHTML=`<form id="pdForm" autocomplete="off"><fieldset class="sd-stack">
 <div class="sd-row"><h2 id="pdTitle">${title}</h2>${btn("cancel",t("Close","మూసివేయి"),"","sd-tiny")}</div>
 ${html}<div id="pdError" class="error" role="alert" hidden></div>
 <div class="sd-footer">${btn("cancel",t("Cancel","రద్దు"))}<button type="submit" class="button" id="pdSubmit">${submit}</button></div></fieldset></form>`;
 d.oncancel=e=>{if(busy)e.preventDefault();};d.showModal();d.scrollTop=0;
 return get("pdForm");
}
function newReceipt(){
 const today=todayIndia(),sellers=people.filter(s=>s.active);
 if(!sellers.length)return;
 const form=modal(t("Receive purchase","కొనుగోలు నమోదు"),`
 <div class="rule-pair">
 ${select("supplier",t("Supplier","సరఫరాదారు"),sellers.map(s=>choice(s.id,s.name+(s.phone?" · "+s.phone:""),filter.supplier)).join(""),'id="pdVendor" required')}
 ${select("bill",t("Supplier bill","సరఫరాదారు బిల్లు"),"",'id="pdBill"')}</div>
 <p id="pdExisting" class="sd-text"></p>
 <fieldset id="pdDates" class="pd-three">
 ${field("reference",t("Bill number","బిల్లు సంఖ్య"),"","maxlength=100 required")}
 ${field("purchased_on",t("Bill date","బిల్లు తేదీ"),today,'required max="'+today+'"',"date")}
 ${field("due_date",t("Due date","గడువు తేదీ"),today,"required","date")}</fieldset>
 <div><h3>${t("Items received","అందిన వస్తువులు")}</h3>
 <p class="sd-text">${t("Choose a tracked pack only for new stock. Each whole pack adds one unit. A restock may trigger customer alerts.","కొత్త నిల్వకే ప్యాక్ ఎంచుకోండి. ఒక్కో ప్యాక్ ఒక యూనిట్. స్టాక్ వస్తే కస్టమర్లకు సమాచారం వెళ్లవచ్చు.")}</p></div>
 <div id="pdLines" class="sd-stack"></div>
 ${btn("add",t("+ Add another item","+ మరో వస్తువు"))}
 <div class="rule-pair">
 ${field("charges",t("Other charges (₹)","అదనపు ఖర్చులు (₹)"),"0",costs+" required","number")}
 ${field("discount",t("Discount (₹)","తగ్గింపు (₹)"),"0",costs+" required","number")}</div>
 ${field("notes",t("Notes","గమనికలు"),"","maxlength=400")}
 <label class="pd-check"><input type="checkbox" name="post_cost">
 <span>${t("Post this total as a product cost in Reports","మొత్తాన్ని నివేదికలో ఉత్పత్తి ఖర్చుగా చేర్చండి")}
 <small>${t("Leave unchecked if the cost is already recorded. Payments are handled in Suppliers.","ఇప్పటికే నమోదు చేసిన ఖర్చు మళ్లీ చేర్చవద్దు. చెల్లింపులు సరఫరాదారుల విభాగంలో నమోదు చేయండి.")}</small></span></label>
 <div id="pdPreview" aria-live="polite" class="sd-contact"></div>`,t("Save purchase","సేవ్ చేయండి"));
 syncVendor();
 const id=crypto.randomUUID();
 form.onsubmit=e=>{
  e.preventDefault();if(busy)return;
  const {lines,units,total,problem}=recalc();
  if(problem||total<=0)return;
  const s=party(),b=selectedBill();
  const summary=[s.name,b?.reference||val(form,"reference").value,cash(total),
   t("Packs to add","చేర్చే ప్యాకెట్లు")+" "+units,b?t("Link existing bill","పాత బిల్లుకు అనుసంధానం"):t("Create supplier bill","కొత్త బిల్లు"),
   val(form,"post_cost").checked?t("Post product cost","ఖర్చు నమోదు"):t("No report entry","నివేదికలో చేరదు")];
  if(!confirm(summary.join("\n")+"\n"+t("Save these received goods?","సేవ్ చేయాలా?")))return;
  const body=Object.fromEntries(new FormData(form));
  save("receive",{id,supplier_id:s.id,supplier_revision:s.revision,bill_id:b?.id||null,reference:body.reference,
   purchased_on:body.purchased_on,due_date:body.due_date,lines,amount:(total/100).toFixed(2),charges:body.charges,discount:body.discount,
   notes:body.notes,post_cost:val(form,"post_cost").checked},form);
 };
}
function correct(r){
 const s=vendor(r.supplier_id);
 const units=r.purchase_lines.reduce((a,l)=>a+l.stock_added,0);
 const form=modal(t("Void purchase","కొనుగోలు రద్దు"),`<p>${esc(r.supplier_name)} · ${esc(r.reference)} · ${money(r.amount)}</p>
 <div class="sd-empty"><b>${t("Packs to remove","తగ్గించే ప్యాకెట్లు")} · ${units}</b>
 <p>${r.created_bill?t("This will void the new bill. Reverse any incorrect payments in Suppliers first.","కొత్త బిల్లు రద్దవుతుంది. పొరపాటుగా నమోదైన చెల్లింపులను ముందు రద్దు చేయండి."):t("The original bill and payments will remain.","పాత బిల్లు, చెల్లింపులు అలాగే ఉంటాయి.")}</p>
 ${r.cost_id?t("The linked cost will also be voided.","అనుసంధానించిన ఖర్చు కూడా రద్దవుతుంది."):""}</div>
 ${field("reason",t("Correction reason","సవరణకు కారణం"),"","minlength=2 maxlength=240 required")}`,t("Void purchase","కొనుగోలు రద్దు"));
 form.onsubmit=e=>{
  e.preventDefault();
  save("void",{id:r.id,supplier_id:s.id,supplier_revision:s.revision,reason:val(form,"reason").value},form);
 };
}

function explain(error){
 const m=error?.message||"";
 if(error?.code==="23505"||/already linked/.test(m))return t("This purchase or bill already exists. Check Purchases or choose the existing bill.","ఈ బిల్లు ఇప్పటికే ఉంది. కొనుగోళ్లు తనిఖీ చేయండి లేదా పాత బిల్లును ఎంచుకోండి.");
 if(/linked wastage/.test(m))return t("This receipt has farm movements. Check the wastage log before voiding it.","ఈ బిల్లుకు నిల్వ మార్పులు ఉన్నాయి. నష్టాల నమోదు చూడండి.");
 if(/Reverse its payment/.test(m))return t("This bill has payments. Check them in Suppliers before correcting this purchase.","ఈ బిల్లుకు చెల్లింపులు ఉన్నాయి. ముందు సరఫరాదారుల విభాగం చూడండి.");
 if(/free stock/.test(m))return t("There are too few free packs to reverse this receipt. Check current stock and reservations.","రద్దుకు సరిపడా నిల్వ లేదు. ప్రస్తుత నిల్వ చూడండి.");
 if(/expired|expiry/i.test(m))return t("Check the expiry date. Expired items cannot be added to stock.","గడువు తేదీ చూడండి. గడువు ముగిసిన వస్తువులను నిల్వలో చేర్చవద్దు.");
 if(/changed|paused|tracked stock|Enable suppliers/.test(m))return t("Settings, stock or supplier details changed. Close and refresh before retrying.","వివరాలు మారాయి. మూసి రిఫ్రెష్ చేయండి.");
 if(error?.code==="P0001"||error?.code==="23514")return t("Check the bill, quantities, units, prices and dates.","బిల్లు, పరిమాణాలు, ధరలు, తేదీలు తనిఖీ చేయండి.");
 return t("Save not confirmed. Refresh and check purchase history before retrying.","నమోదు నిర్ధారణ కాలేదు. మళ్లీ ప్రయత్నించే ముందు రిఫ్రెష్ చేసి చూడండి.");
}
async function save(op,data,form){
 if(busy||!config)return;
 const current=version,fields=form?.querySelector("fieldset"),error=get("pdError");
 busy=true;
 if(fields){fields.disabled=true;error.hidden=true;}
 else message(t("Saving…","సేవ్ అవుతోంది…"));
 try{
  const r=await supabase.rpc("manage_purchase",{p_action:op,p_data:{...data,revision:config.revision}});
  if(current!==version)return;
  if(r.error||!r.data)throw r.error||Error();
 }catch(e){
  if(current!==version)return;
  busy=false;
  if(fields){
   fields.disabled=false;error.textContent=explain(e);error.hidden=false;error.scrollIntoView({block:"nearest"});
  }else message(explain(e),true);
  return;
 }
 busy=false;
 if(form)get("pdDialog").close();
 if(op!=="toggle")get("tab-purchases").dispatchEvent(new Event("farm-receipt"));
 if(op==="receive")resetFilters();
 await refreshPurchases(true);
}
export async function refreshPurchases(saved=false){
 if(busy||get("pdDialog")?.open)return;
 const current=++version;
 busy=true;config=null;draw();message(t("Loading purchases…","లోడ్ అవుతోంది…"));
 try{
  const [a,b,persons]=await Promise.all([
   supabase.from("purchase_settings").select("*").eq("id",1).maybeSingle(),
   supabase.from("supplier_settings").select("enabled").eq("id",1).maybeSingle(),
   allRows(()=>supabase.from("suppliers").select("id,name,phone,terms_days,active,quotes,revision").order("name").order("id"))
  ]);
  if(a.error||!a.data||b.error||!b.data)throw Error();
  const canCreate=a.data.enabled&&b.data.enabled&&persons.some(p=>p.active);
  const [items,sizes,stock,ledger,receipts]=await Promise.all([
   canCreate?allRows(()=>supabase.from("products").select("id,name_en,name_te").order("name_en").order("id")):[],
   canCreate?allRows(()=>supabase.from("variants").select("id,product_id,size").order("size").order("id")):[],
   canCreate?allRows(()=>supabase.from("pack_inventory").select("variant_id,remaining").order("variant_id")):[],
   allRows(()=>supabase.from("supplier_payables").select("*").order("entry_date",{ascending:false}).order("id")),
   allRows(()=>supabase.from("purchase_receipts").select("*,purchase_lines(*)").order("purchased_on",{ascending:false}).order("recorded_at",{ascending:false}).order("id"))
  ]);
  if(current!==version)return;
  const count=new Map(stock.filter(s=>s.remaining!=null).map(s=>[s.variant_id,s.remaining]));
  packs=sizes.filter(p=>count.has(p.id)).map(p=>({...p,remaining:count.get(p.id)}));
  for(const r of receipts)r.purchase_lines.sort((x,y)=>x.position-y.position);
  config=a.data;enabled=b.data.enabled;people=persons;goods=items;history=receipts;bills=ledger;
  draw();
  if(saved)message(t("Saved. Purchase records updated.","సేవ్ అయింది."));
 }catch{
  if(current!==version)return;
  clear();draw();
  message(saved?t("Saved. Refresh to reload purchases.","సేవ్ అయింది. రిఫ్రెష్ చేయండి."):t("Could not load purchases. Check your owner session and refresh.","కొనుగోళ్లు అందలేదు. లాగిన్ తనిఖీ చేసి రిఫ్రెష్ చేయండి."),true);
 }finally{if(current===version)busy=false;}
}
export function initPurchases(){
 const root=get("tab-purchases");
 supabase.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT")clear();});
 root.addEventListener("input",e=>{
  const el=e.target;
  if(el.closest("#pdFilters")){filter[el.name]=el.value;renderHistory();}
  if(el.form?.id==="pdForm"&&get("pdLines"))recalc();
 });
 root.addEventListener("change",e=>{
  const el=e.target,row=el.closest(".pd-item");
  if(el.id==="pdLanguage"){
   te=el.value==="te";try{localStorage.setItem("dko_purchase_lang",el.value);}catch{}
   if(!busy)draw();return;
  }
  if(el.closest("#pdFilters")){filter[el.name]=el.value;renderHistory();return;}
  if(!get("pdLines"))return;
  if(el.id==="pdVendor"){
   if([...get("pdLines").children].some(r=>val(r,"price").value||val(r,"item").value)&&!confirm(t("Changing supplier will clear your items. Continue?","సరఫరాదారు మార్చితే వస్తువులు తొలగుతాయి. కొనసాగించాలా?"))){
    el.value=el.dataset.previous;return;
   }
   syncVendor();
  }
  if(el.id==="pdBill")syncBill();
  if(el.name==="purchased_on")syncDay();
  if(el.name==="source")pickSource(row);
  if(el.name==="variant")pickPack(row);
  recalc();
 });
 root.addEventListener("click",e=>{
  const el=e.target.closest("[data-pd]");if(!el||busy)return;
  const {pd:op,id}=el.dataset;
  if(op==="reload")return refreshPurchases();
  if(!config)return;
  if(op==="reset"){resetFilters();draw();return;}
  if(op==="supplier")return openSupplier(id);
  if(op==="export"){try{download();}catch{message(t("Could not export. Narrow the date range and retry.","తేదీల పరిధిని తగ్గించి మళ్లీ ప్రయత్నించండి."),true);}return;}
  if(op==="toggle"){
   if(config.enabled&&!confirm(t("Pause changes and keep the purchase history visible?","కొనుగోళ్ల మార్పులు ఆపాలా?")))return;
   return save("toggle",{enabled:!config.enabled});
  }
  if(!editable())return;
  if(op==="cancel")return get("pdDialog").close();
  if(op==="new")return newReceipt();
  if(op==="void")return correct(history.find(r=>r.id===id));
  if(op==="add"){addLine();recalc();}
  if(op==="remove"){
   const list=get("pdLines");if(list.children.length<2)return;
   el.closest(".pd-item").remove();get("pdForm").querySelector('[data-pd="add"]').disabled=false;
   if(list.children.length===1)list.querySelector('[data-pd="remove"]').hidden=true;
   recalc();
  }
 });
}

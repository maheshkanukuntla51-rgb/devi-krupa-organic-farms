import {compareCredits,validateCredits} from "./bank-review.js?v=20261231f";
import {esc,money,supabase,todayIndia} from "./farm-core.js";
import {api,btn,field,choose,num,form,table,metrics,saveFile,printBlock} from "./service-ui.js";
import {workbook} from "./workbook.js?v=20261227j";
const charges=["delivery","handling","surge","donation"];
const treatments=[["inclusive","Included in price"],["exclusive","Added to price"],["exempt","Exempt"],["outside","Outside scope"]];
const number=(key,label,value)=>field(key,label,"text",value,'required inputmode="numeric" maxlength="2" pattern="[0-9]{2}"');
const treatment=(k,d={})=>choose(k+"mode",k+" treatment",treatments,d.mode)+num(k+"rate",k+" GST %",d.rate,0,0.01,100);
const methods=[["manual_upi","UPI"],["manual_bank","Bank transfer"],["cash","Cash on delivery"]];
const labelMethod=key=>({plan_credit:"Credit or rewards",bank_transfer:"Bank transfer"})[key]||methods.find(x=>x[0]===key)?.[1]||key;
const rs=p=>money(p/100);
const ref=(n,kind="invoice")=>"SIM-"+(kind==="invoice"?"I-":"C-")+String(n).padStart(6,"0");
const date=v=>new Date(v).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"});
async function documents(action,payload={}){
 const {data,error}=await supabase.rpc("gst_documents",{action,payload});
 if(error)throw Error(error.code==="P0001"?error.message:"Could not confirm the document. Check saved drafts before retrying.");
 return data;
}
function sampleForm(packs,c){
 const details=choose("method","Payment method for review",methods)+number("place","Place of supply · state code",c.state)+num("visits","Deliveries",1,1,1,366)+
  [0,1,2].map(i=>choose("pack"+i,"Pack "+(i+1),packs,"",i===0)+num("qty"+i,"Quantity per delivery",1,1,1,1000)).join("")+
  [...charges,"discount","credit"].map(k=>num(k,k+" · ₹ for full invoice",0)).join("");
 return `<h3>Practice invoices and credit notes</h3>
 <p>Saved drafts stay private. They do not issue GST invoices, change stock, collect payment or send a refund. Use one delivery for cash on delivery.</p>
 <details><summary>New invoice draft</summary>
 ${packs.length?form("quote",details,"Calculate and save draft"):"Enter a real catalogue price and classify the product above first."}
 </details>
 <div class="svc-actions">${btn("Saved drafts","history")}</div><div data-history></div>
 <div data-quote aria-live="polite"></div>`;
}
async function history(out,before=null){
 const rows=await documents("history",before?{before}:{});
 if(!before)out.replaceChildren();
 else out.querySelector("[data-action=older]")?.remove();
 const options=rows.map(x=>[x.serial,ref(x.serial,x.kind)+" · "+date(x.created)+" · "+rs(x.total)+(x.parent?" · "+ref(x.parent):"")]);
 if(!rows.length){out.insertAdjacentHTML("beforeend","<p>No more saved drafts.</p>");return}
 out.rows=[...(before?out.rows:[]),...options];
 out.innerHTML=form("read",choose("serial","Saved documents · IST",out.rows),"View draft")+(rows.length===30?btn("Show older drafts","older"):"");
 out.before=rows.at(-1).serial;
}
function view(doc,out){
 const s=doc.snapshot,invoice=doc.kind==="invoice",no=ref(doc.serial,doc.kind);
 const amount=key=>s.lines.reduce((z,l)=>z+l[key],0);
 const remaining=invoice?s.lines.map(l=>({...l,left:l.units-(doc.used?.[l.line]||0)})).filter(l=>l.left>0):[];
 const title=invoice?"Invoice draft":doc.kind==="cancel"?"Cancellation credit draft":"Return credit draft";
 const headers=["Item / HSN","Qty","Unit ₹","Discount ₹","Base ₹","Rate","CGST ₹","SGST ₹","IGST ₹","Total ₹"];
 const rows=s.lines.map(l=>[l.item+(l.hsn?" · "+l.hsn:""),l.units,l.unit/100,l.discount/100,l.base/100,l.mode==="exempt"?"Exempt":l.mode==="outside"?"Outside":l.rate+"%",l.cgst/100,l.sgst/100,l.igst/100,l.amount/100]);
 const totals=[["CGST",amount("cgst")],["SGST",amount("sgst")],["IGST",amount("igst")],["GST total",s.gst],["Total",s.total],
  [invoice?"Credit applied":"Credit to restore",s.credit],[invoice?"After credit":"Payment reduction",s.due]];
 const terms=invoice?"Delivery count applies to products only. Fees are shown once per invoice.":"This draft reduces the original amount payable first. Any excess restores applied account credit. No funds have moved.";
 const info=[["Practice record only",no],["Created · IST",date(doc.created)],["Original",doc.parent?ref(doc.parent):""],["Supplier",s.seller],["Address",s.address],["GSTIN under review",s.gstin],["Supply from",s.state],["Supply to",s.place],["Payment method",labelMethod(s.method)],["Deliveries",s.visits],["Reason",s.reason]];
 if(invoice&&s.source_serial)info.push(["Source invoice",s.source_serial],["Original due INR",s.original_due/100]);
 out.current=doc;
 out.sheets=[["Practice document",[...info,["",""],...totals.map(([k,v])=>[k+" INR",v/100]),[terms]]],["Line items",[headers,...rows]]];
 out.innerHTML=`<article class="services gst-proof"><strong>SIMULATION ONLY · NO TAX INVOICE OR PAYMENT</strong>
 <h3>${title} · ${esc(no)}</h3><p>${esc(date(doc.created))} IST ${doc.parent?" · Original "+esc(ref(doc.parent)):""}</p>
 <p><b>${esc(s.seller||"Devi Krupa Organic Farms")}</b> ${esc(s.address)}<br>GSTIN under review · ${esc(s.gstin)}</p>
 <p>Supply from ${esc(s.state)} to ${esc(s.place)} · ${esc(labelMethod(s.method))} · Deliveries ${s.visits}</p>
 ${invoice&&s.source_serial?"<p>Based on invoice #"+esc(s.source_serial)+" · Original due "+esc(rs(s.original_due))+". The customer bill stays unchanged.</p>":""}
 ${s.reason?"<p>Reason · "+esc(s.reason)+"</p>":""}
 ${table(headers,rows)}${metrics(totals.map(([k,v])=>[k,rs(v)]))}<p>${terms}</p></article>
 <div class="svc-actions">${btn("Print or save PDF","gst-print")}${btn("Excel draft","gst-sheet")}${doc.parent?btn("View original","original"):""}</div>
 ${!invoice?"":remaining.length?`<details><summary>Return items or cancel the remaining balance</summary>
 <p>Choose the number of packs returned across all deliveries. Each fee can be credited once.</p>
 ${form("return",choose("line","Line to credit",remaining.map(l=>[l.line,l.item+" · "+l.left+" left"]))+num("units","Units to return",1,1,1,366000)+
 field("reason","Reason for return","text","","required minlength=2 maxlength=160"),"Save item credit draft")}
 ${form("cancel",field("reason","Reason for full cancellation","text","","required minlength=2 maxlength=160"),"Credit all remaining units and fees")}
 </details>`:"<p>All items and fees on this draft have been credited.</p>"}`;
 out.scrollIntoView({block:"nearest"});
}
async function issue(action,input,el,out){
 const encoded=JSON.stringify(input);
 if(el.pending?.encoded!==encoded)el.pending={encoded,key:crypto.randomUUID()};
 const doc=await documents(action,{input,request_id:el.pending.key});
 if(!out.isConnected)return;
 view(doc,out);
 if(action==="quote"||action==="invoice")el.reset();
}

export function taxPane(state){
 const r=state.rules.tax,c=r.data,items=state.logs.filter(x=>x.feature==="hsn").map(x=>x.detail);
 const row=state.documents.find(x=>x.id===c.document);
 const packs=state.packs.filter(x=>x.price>0&&items.some(i=>i.product===x.product_id)).map(v=>[v.id,v.title+" · "+money(v.price)]);
 return `<p class="svc-note">Collection locked · ₹0 GST. The switch controls private simulations only. Verify registration with the GST portal and review rates, discounts, fee treatment, credits and refunds with your CA. No returns are filed here.</p>
 <p>${esc(row&&row.ref===c.gstin?"Registration number matches the linked document. Verify current legal status independently.":"No matching registration document linked.")}</p>
 ${r.on?btn("Pause simulations","disable"):""}
 <details ${r.on?"":"open"}><summary>Registration and fees</summary>
 ${form("tax-settings",field("seller","Legal business name","text",c.seller,'maxlength="160"')+field("address","Business address","text",c.address,'maxlength="300"')+field("gstin","GSTIN","text",c.gstin,'required maxlength="15" minlength="15"')+number("state","Supply from · state code",c.state)+
 choose("document","GST document",state.documents.map(x=>[x.id,x.title]),c.document,false)+field("review","CA review reference","text",c.review,'maxlength="100"')+
 charges.map(k=>treatment(k,c[k])).join(""),"Save and enable simulations")}</details>
 ${r.on?`<details open><summary>Product tax classification</summary>
 ${form("hsn",choose("product","Product",state.products.map(p=>[p.id,p.name_en]))+field("hsn","HSN","text","","required maxlength=8 inputmode=numeric")+treatment(""),"Save classification")}
 ${table(["Product","HSN","Treatment","%"],items.map(i=>[state.products.find(x=>x.id===i.product)?.name_en,i.hsn,i.mode,i.rate]))}</details>
 ${sampleForm(packs,c)}`:""}
 <p>Last 500 invoice and receipt records · shown separately to avoid double counting. The second sheet includes posted refunds and reversals. Practice documents are excluded. GST collection remains off.</p>${btn("Export GST ledger · Excel","tax-export")}`;
}
export async function taxAction(a,d,state,save,$,formEl){
 if(a==="tax-settings"){
  for(const k of charges){
   d[k]={mode:d[k+"mode"],rate:d[k+"rate"]};delete d[k+"mode"];delete d[k+"rate"];
  }
  d.gstin=d.gstin.toUpperCase();await save(d);return true;
 }
 if(a==="hsn"){await api("record",{feature:"tax",data:d});return true}
 if(a==="tax-export"){
  const adjustments=await documents("ledger");
  const rows=state.tax.map(x=>{const b=x.snapshot;return [x.serial_no,b.date,b.kind,b.plan,b.method,b.amount,b.credit,b.discount,b.gst,b.treatment]});
  saveFile(workbook([["GST register",[["Serial","UTC","Type","Plan","Method","Amount ₹","Credit ₹","Discount ₹","GST ₹","Treatment"],...rows]],
   ["Recorded refunds",[["Invoice","Date · IST","Entry","Signed amount ₹"],...adjustments.map(x=>[x.serial_no,x.day,x.event,Number(x.amount)])]]]),"Farm-GST-register.xlsx");return false;
 }
 const out=$("[data-quote]"),list=$("[data-history]");
 if(a==="quote"){
  const input={lines:[0,1,2].filter(i=>d["pack"+i]).map(i=>({pack:d["pack"+i],qty:Number(d["qty"+i])})),place:d.place,visits:Number(d.visits),method:d.method};
  for(const k of [...charges,"discount","credit"])input[k]=Math.round(Number(d[k])*100);
  await issue("invoice",input,formEl,out);list.replaceChildren();
 }else if(a==="return"||a==="cancel"){
  const input={serial:out.current.serial,reason:d.reason};
  if(a==="return"){input.line=Number(d.line);input.units=Number(d.units)}
  if(a==="cancel"&&!confirm("Create a credit draft for every remaining unit and fee? This closes this simulation only."))return false;
  await issue(a,input,formEl,out);list.replaceChildren();
 }else if(a==="history"||a==="older")await history(list,a==="older"?list.before:null);
 else if(a==="read"||a==="original")view(await documents("read",{serial:a==="read"?Number(d.serial):out.current.parent}),out);
 else if(a==="gst-print")printBlock(out.querySelector(".gst-proof"));
 else if(a==="gst-sheet")saveFile(workbook(out.sheets),ref(out.current.serial,out.current.kind)+".xlsx");
 return false;
}

const creditFormat=new Intl.NumberFormat("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const creditRupees=n=>n==null?"—":"₹"+creditFormat.format(n/100);
function creditResults(result){
 const {details,count,entered,verified,pending,checks}=result;
 const items=details.map(x=>`<li>
  <div><strong>${x.invoice==null?"Unassigned":"Invoice #"+esc(x.invoice)}</strong>
   <small>Ref. ${esc(x.reference)} · Input line ${esc(x.lines)}</small></div>
  <div><small>Due</small>${esc(creditRupees(x.due))}</div><div><small>Credit</small>${esc(creditRupees(x.amount))}</div>
  <b class="${x.matched?"credit-ok":"credit-check"}">${esc(x.label)}</b></li>`).join("");
 return metrics([["Credits entered · "+count,creditRupees(entered)],["Verified matches",creditRupees(verified)],
  ["Awaiting owner review",creditRupees(pending)],["Rows to check",checks]])+
  '<ul class="credit-list">'+items+'</ul>'+
  '<p class="svc-note">Check the original credit in your bank before approving anything in Orders. Duplicate credits are grouped and excluded from matches. Refunds and cash are reviewed separately.</p>';
}
export function creditExample(){
 const bills=[12500,7200,24000,9000,6000].map((cost,i)=>({
  order:String(i),serial:i+1,cost,method:i%2?"bank_transfer":"manual_upi",issues:[],
  phase:i===1?"Verification pending":"Verified",received:i===1?0:cost
 }));
 const payments=bills.map((b,i)=>({order_id:b.order,method:b.method,amount:b.cost/100,
  status:i===1?"unverified":"verified",reference:"DEMO100"+i}));
 const example=compareCredits("DEMO1000,125\nDEMO1001,72\nDEMO1002,200\nDEMO1003,90\nDEMO1003,90\nDEMO1009,35",bills,payments);
 return '<details data-credit-example data-no-translate><summary>Try a sample bank comparison</summary>'+
  '<p>Practice only. These six example credits use fictional invoices. Nothing is saved or verified.</p>'+
  creditResults(example)+'</details>';
}
function creditPane(report){
 if(report.more)return '<p>Load all invoices before comparing bank credits.</p>';
 if(!report.rows.some(r=>["manual_upi","bank_transfer"].includes(r.method)))return '<p>No UPI or bank transfer invoices to compare.</p>';
 return `<details data-credit-pane data-no-translate>
  <summary>Compare UPI and bank credits · ${esc(report.month)}</summary>
  <p>Use incoming credits for these invoices, including later settlements. Copy just two columns from your bank statement, one credit per line. Separate columns with a tab or comma.</p>
  <label>Transaction reference or UTR, amount in rupees
   <textarea data-credit-input rows="5" autocomplete="off" spellcheck="false" autocapitalize="off" autocorrect="off" placeholder="UTR,Amount&#10;012345678912,125.50"></textarea>
  </label>
  <p>Use plain amounts without thousands separators. Keep leading zeros in references. Leave out names, account numbers, debits and passwords.</p>
  <small>The website checks saved receipts and compares the pasted text in this tab. Pasted credits stay out of the database and Excel report.</small>
  <div class="svc-actions">${btn("Compare credits","compare-credits")}${btn("Clear comparison","clear-credits")}</div>
  <div data-credit-results aria-live="polite"></div>
 </details>`;
}
export function clearCredits(root,clearInput=true){
 const pane=root.querySelector("[data-credit-pane]");
 if(!pane)return;
 delete pane.request;
 if(clearInput)pane.querySelector("[data-credit-input]").value="";
 pane.querySelector("[data-credit-results]").replaceChildren();
}
async function reviewCredits(el){
 const pane=el.querySelector("[data-credit-pane]"),report=el.report;
 if(!pane||!report||report.more)return;
 const input=pane.querySelector("[data-credit-input]"),out=pane.querySelector("[data-credit-results]");
 const ticket=pane.request=Symbol();
 const current=()=>pane.isConnected&&pane.request===ticket&&el.report===report;
 const stale="The invoice list changed. Select Review payments again.";
 out.textContent="Checking saved receipts…";
 try{
  // Validate locally before reading any saved receipts. Never include bank input in a request.
  validateCredits(input.value);
  const receipts=[];
  for(let i=0;i<report.rows.length;i+=25){
   const page=report.rows.slice(i,i+25);
   const orders=page.filter(b=>["manual_upi","bank_transfer"].includes(b.method)).map(b=>b.order);
   const args={month:report.month};
   if(i)args.before=report.rows[i-1].serial;
   const fresh=await compare("month",args);
   if(!current())return;
   if(JSON.stringify(fresh.invoices)!==JSON.stringify(page))throw Error(stale);
   if(!orders.length)continue;
   const {data,error,count}=await supabase.from("payments").select("order_id,method,status,amount,reference",{count:"exact"})
    .in("order_id",orders).in("status",["verified","unverified"]);
   if(!current())return;
   if(error||!Array.isArray(data)||count!==data.length||data.some(p=>!orders.includes(p.order_id)))throw Error("Could not check all receipts. Refresh payments before comparing.");
   receipts.push(...data);
  }
  if(!current())return;
  const result=compareCredits(input.value,report.rows,receipts);
  input.value="";
  out.innerHTML=creditResults(result);
 }catch(error){
  if(current())out.textContent=error.message||"Could not compare credits. Refresh the report.";
 }
}

export function matchPane(){
 return form("check-books",field("month","Invoice month · India time","month",todayIndia().slice(0,7),
  'required min="2000-01" max="'+todayIndia().slice(0,7)+'"'),"Review payments")+
  '<div data-books aria-live="polite"></div><div data-history></div><div data-quote aria-live="polite"></div>';
}
async function compare(op,args){
 const {data,error}=await supabase.rpc("invoice_reconciliation",{op,args});
 if(error)throw Error(error.code==="P0001"?error.message:"Unable to verify the result. Check saved drafts before retrying.");
 return data;
}
function paintBooks(el,state){
 const {month,rows,unallocated,more}=el.report;
 const sum=key=>rows.reduce((acc,r)=>acc+r[key],0);
 const issues=rows.filter(r=>r.issues.length).length;
 const title=month+(more?" · Partial report":"")+" · "+rows.length+" invoices";
 const heads=["Invoice","Issued","Method","Status","Due ₹","Credit used ₹","Verified ₹","Sale refunds ₹","Donation refunds ₹","Net ₹","Delivery receipts","Check"];
 const detail=rows.map(r=>[r.serial,r.day,labelMethod(r.method),r.phase,r.cost/100,r.credit/100,r.received/100,r.sales_refund/100,r.donation_refund/100,r.net/100,
  r.receipts+" / "+r.visits,r.issues.join(", ")||"—"]);
 const orphanTitle="Verified during this month without an invoice";
 el.sheets=[["Payments",[[title],["By invoice month, as of review. Amounts in INR."],heads,...detail]],
 ["Unallocated",[[month,orphanTitle],["Count","Amount INR"],[unallocated.count,unallocated.amount/100]]]];
 const eligible=rows.filter(x=>x.snapshot).map(r=>[r.serial,"#"+r.serial+" · "+r.day+" · "+rs(r.cost)]);
 const links=rows.map(r=>`<li><a target="_blank" rel="noopener" href="invoice.html?invoice=${encodeURIComponent(r.order)}">Invoice #${esc(r.serial)}</a> · ${esc(r.issues.join(", ")||r.phase)}</li>`).join("");
 el.innerHTML=`<h3>${esc(title)}</h3>
 <p>Current balances for invoices issued in this month, including later payments and refunds. Delivery receipts are counted separately.</p>
 ${more?'<p class="svc-note">Totals and Excel include loaded rows only. Load the remaining invoices before closing the month.</p>':""}
 ${metrics([["Verified",rs(sum("received"))],["Refunds",rs(sum("sales_refund")+sum("donation_refund"))],["Net",rs(sum("net"))],
 ["Cash awaiting handover",rs(rows.filter(r=>r.phase==="Cash handover pending").reduce((n,r)=>n+r.cost,0))],["Invoices to check",issues]])}
 <p>${orphanTitle} · ${esc(unallocated.count)} · ${esc(rs(unallocated.amount))}. Excluded from totals.</p>
 ${creditPane(el.report)}
 ${rows.length?table(heads,detail)+'<details><summary>Review original invoices</summary><ul>'+links+'</ul></details>':'<p>No invoices issued in this month.</p>'}
 <div class="svc-actions">${more?btn("Load older invoices","more-books"):""}${btn("Download Excel","match-export")}</div>
 ${state.rules.tax.on&&eligible.length?'<h3>Compare GST using original invoice prices</h3><p>Uses your current classifications and the saved prices, fees and discounts. This creates a private practice draft only.</p>'+
 form("gst-from-invoice",choose("serial","Source invoice",eligible)+number("place","Supply state code",state.rules.tax.data.state),"Save comparison draft"):""}`;
}
export async function matchAction(act,d,state,$,formEl){
 const el=$("[data-books]"),quote=$("[data-quote]");
 if(act==="compare-credits")return reviewCredits(el);
 if(act==="clear-credits")return clearCredits(el);
 if(act==="check-books"||act==="more-books"){
  clearCredits(el);
  if(act==="check-books"){el.replaceChildren();delete el.report;delete el.sheets;quote.replaceChildren();}
  const prior=act==="more-books"?el.report:null;
  const month=prior?.month||d.month;
  const result=await compare("month",prior?{month,before:prior.rows.at(-1).serial}:{month});
  if(!el.isConnected||$('[data-do="check-books"] [name="month"]').value!==month||
    (prior&&el.report!==prior))return;
  el.report={month,rows:[...(prior?.rows||[]),...result.invoices],unallocated:result.unallocated,more:result.invoices.length===25};
  quote.replaceChildren();paintBooks(el,state);return;
 }
 if(act==="match-export")return saveFile(workbook(el.sheets),"Payments-"+el.report.month+(el.report.more?"-partial":"")+".xlsx");
 if(act==="gst-from-invoice"){
  const args={serial:Number(d.serial),place:d.place};
  const key=JSON.stringify(args);
  if(formEl.pending?.key!==key)formEl.pending={key,request_id:crypto.randomUUID()};
  const doc=await compare("draft",{...args,request_id:formEl.pending.request_id});
  if(quote.isConnected)view(doc,quote);
  return;
 }
 if(["return","cancel","original","gst-sheet","gst-print"].includes(act))await taxAction(act,d,state,null,$,formEl);
}

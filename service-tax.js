import {esc,money,supabase} from "./farm-core.js";
import {api,btn,field,choose,num,form,table,metrics,saveFile,printBlock} from "./service-ui.js";
import {workbook} from "./workbook.js?v=20261227j";
const charges=["delivery","handling","surge","donation"];
const treatments=[["inclusive","Included in price"],["exclusive","Added to price"],["exempt","Exempt"],["outside","Outside scope"]];
const number=(key,label,value)=>field(key,label,"text",value,'required inputmode="numeric" maxlength="2" pattern="[0-9]{2}"');
const treatment=(k,d={})=>choose(k+"mode",k+" treatment",treatments,d.mode)+num(k+"rate",k+" GST %",d.rate,0,0.01,100);
const methods=[["manual_upi","UPI"],["manual_bank","Bank transfer"],["cash","Cash on delivery"]];
const labelMethod=key=>methods.find(x=>x[0]===key)?.[1]||key;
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
 out.current=doc;
 out.sheets=[["Practice document",[...info,["",""],...totals.map(([k,v])=>[k+" INR",v/100]),[terms]]],["Line items",[headers,...rows]]];
 out.innerHTML=`<article class="services gst-proof"><strong>SIMULATION ONLY · NO TAX INVOICE OR PAYMENT</strong>
 <h3>${title} · ${esc(no)}</h3><p>${esc(date(doc.created))} IST ${doc.parent?" · Original "+esc(ref(doc.parent)):""}</p>
 <p><b>${esc(s.seller||"Devi Krupa Organic Farms")}</b> ${esc(s.address)}<br>GSTIN under review · ${esc(s.gstin)}</p>
 <p>Supply from ${esc(s.state)} to ${esc(s.place)} · ${esc(labelMethod(s.method))} · Deliveries ${s.visits}</p>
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

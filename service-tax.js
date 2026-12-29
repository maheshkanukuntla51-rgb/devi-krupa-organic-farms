import {esc,money} from "./farm-core.js";
import {api,btn,field,choose,num,form,table,metrics,saveFile} from "./service-ui.js";
import {workbook} from "./workbook.js?v=20261227j";
const charges=["delivery","handling","surge","donation"];
const treatments=[["inclusive","Included in price"],["exclusive","Added to price"],["exempt","Exempt"],["outside","Outside scope"]];
const number=(key,label,value)=>field(key,label,"text",value,'required inputmode="numeric" maxlength="2" pattern="[0-9]{2}"');
const treatment=(k,d={})=>choose(k+"mode",k+" treatment",treatments,d.mode)+num(k+"rate",k+" GST %",d.rate,0,0.01,100);
export function taxPane(state){
 const r=state.rules.tax,c=r.data,items=state.logs.filter(x=>x.feature==="hsn").map(x=>x.detail);
 const row=state.documents.find(x=>x.id===c.document);
 const packs=state.packs.filter(x=>x.price>0&&items.some(i=>i.product===x.product_id)).map(v=>[v.id,v.title+" · "+money(v.price)]);
 return `<p class="svc-note">Collection locked · ₹0 GST. The switch controls private simulations only. Verify registration with the GST portal and review rates, discounts, fee treatment, credits and refunds with your CA. No returns are filed here.</p>
 <p>${esc(row&&row.ref===c.gstin?"Registration number matches the linked document. Verify current legal status independently.":"No matching registration document linked.")}</p>
 ${r.on?btn("Pause simulations","disable"):""}
 <details ${r.on?"":"open"}><summary>Registration and fees</summary>
 ${form("tax-settings",field("gstin","GSTIN","text",c.gstin,'required maxlength="15" minlength="15"')+number("state","Supply from · state code",c.state)+
 choose("document","GST document",state.documents.map(x=>[x.id,x.title]),c.document,false)+field("review","CA review reference","text",c.review,'maxlength="100"')+
 charges.map(k=>treatment(k,c[k])).join(""),"Save and enable simulations")}</details>
 ${r.on?`<details open><summary>Product tax classification</summary>
 ${form("hsn",choose("product","Product",state.products.map(p=>[p.id,p.name_en]))+field("hsn","HSN","text","","required maxlength=8 inputmode=numeric")+treatment(""),"Save classification")}
 ${table(["Product","HSN","Treatment","%"],items.map(i=>[state.products.find(x=>x.id===i.product)?.name_en,i.hsn,i.mode,i.rate]))}</details>
 <details><summary>Test a basket · no payment</summary>
 ${packs.length?form("quote",number("place","Place of supply · state code",c.state)+num("visits","Deliveries",1,1,1,366)+
 [0,1,2].map(i=>choose("pack"+i,"Pack "+(i+1),packs,"",i===0)+num("qty"+i,"Quantity per delivery",1,1,1,1000)).join("")+
 [...charges,"discount","credit","refund"].map(k=>num(k,k+" · ₹ for full invoice",0)).join(""),"Calculate review totals"):"Enter an actual pack price and HSN first."}
 <div data-quote></div></details>`:""}
 <p>Last 500 invoice and receipt records · shown separately to avoid double counting. All GST amounts are zero while collection is locked.</p>${btn("Export GST ledger · Excel","tax-export")}`;
}
export async function taxAction(a,d,state,save,$){
 if(a==="tax-settings"){
  for(const k of charges){
   d[k]={mode:d[k+"mode"],rate:d[k+"rate"]};delete d[k+"mode"];delete d[k+"rate"];
  }
  d.gstin=d.gstin.toUpperCase();await save(d);return true;
 }
 if(a==="hsn"){await api("record",{feature:"tax",data:d});return true}
 if(a==="tax-export"){
  const rows=state.tax.map(x=>{const b=x.snapshot;return [x.serial_no,b.date,b.kind,b.plan,b.method,b.amount,b.credit,b.discount,b.gst,b.treatment]});
  saveFile(workbook([["GST register",[["Serial","UTC","Type","Plan","Method","Amount ₹","Credit ₹","Discount ₹","GST ₹","Treatment"],...rows]]]),"GST-review.xlsx");return false;
 }
 if(a==="quote"){
  const payload={lines:[0,1,2].filter(i=>d["pack"+i]).map(i=>({pack:d["pack"+i],qty:d["qty"+i]})),place:d.place,visits:d.visits};
  for(const k of [...charges,"discount","credit","refund"])payload[k]=Math.round(Number(d[k])*100);
  const out=$("[data-quote]");out.replaceChildren();const res=await api("gst",payload),rs=n=>money(n/100);
  out.innerHTML=table(["Item","HSN","Base","CGST","SGST","IGST"],res.lines.map(l=>[l.item,l.hsn,rs(l.base),rs(l.cgst),rs(l.sgst),rs(l.igst)]))+
   metrics([["Simulated tax",rs(res.gst)],["Total",rs(res.total)],["After credit",rs(res.due)],["Refund tax estimate",rs(res.refunded_tax_estimate)]])+
   "<p>Refund estimate is proportional across the whole invoice. Review actual item adjustments separately. No payment method surcharge.</p>";
 }
 return false;
}

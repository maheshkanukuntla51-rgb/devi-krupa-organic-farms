// Local, read-only comparison. Only masked references are returned for display.
const direct=new Set(["manual_upi","bank_transfer"]);
const validRef=/^[A-Z0-9][A-Z0-9/-]{5,63}$/;
function reference(value){
 const s=String(value??"").trim();
 return /^[a-z0-9/-]+$/i.test(s)&&validRef.test(s.toUpperCase())?s.toUpperCase():null;
}
function paise(value){
 const m=/^(\d{1,11})(?:\.(\d{1,2}))?$/.exec(String(value));
 if(!m)return null;
 const amount=Number(m[1])*100+Number((m[2]||"").padEnd(2,"0"));
 return amount>0&&Number.isSafeInteger(amount)?amount:null;
}
function cell(value){
 const s=value.trim();
 return s.startsWith('"')&&s.endsWith('"')?s.slice(1,-1).trim():s;
}
function credits(text){
 if(typeof text!=="string"||text.length>200000)throw Error("Paste up to 2,000 credits at a time.");
 const rows=[];
 let header=false;
 for(const [index,line] of text.split(/\r\n?|\n/).entries()){
  if(!line.trim())continue;
  const fields=line.split(line.includes("\t")?"\t":",").map(cell);
  const [ref,amount]=fields;
  if(fields.length===2&&!rows.length&&!header&&/^(?:utr|reference|transaction reference)$/i.test(ref)&&/^(?:credit|amount|amount inr)$/i.test(amount)){
   header=true;continue;
  }
  const key=reference(ref),value=paise(amount?.replace(/^₹\s*/,""));
  if(fields.length!==2||!key||!value)throw Error("Check line "+(index+1)+". Use only a 6–64 character reference and a positive rupee amount without thousands separators.");
  if(rows.length===2000)throw Error("Paste up to 2,000 credits at a time.");
  rows.push({key,value,line:index+1});
 }
 if(!rows.length)throw Error("Enter at least one incoming credit.");
 return rows;
}
function total(rows){
 return rows.reduce((sum,row)=>{
  const next=sum+row.value;
  if(!Number.isSafeInteger(next))throw Error("Total exceeds the review limit. Use a smaller set of credits.");
  return next;
 },0);
}
function group(rows,field){
 const groups=new Map();
 for(const row of rows){
  const key=row[field];
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(row);
 }
 return groups;
}
export function validateCredits(text){credits(text);}
export function compareCredits(text,invoices,payments){
 const bank=credits(text),byRef=group(bank,"key");
 const bills=invoices.filter(b=>direct.has(b.method));
 const orders=new Set(bills.map(b=>b.order));
 if(orders.size!==bills.length||bills.some(b=>!b.order||!Number.isSafeInteger(b.cost)||b.cost<0))
  throw Error("Review the invoice records and refresh payments.");
 const live=payments.filter(p=>orders.has(p.order_id)&&["verified","unverified"].includes(p.status))
  .map(p=>({...p,key:reference(p.reference)}));
 const byOrder=group(live,"order_id"),proofs=group(live,"key");
 const details=[],accounted=new Set(),verified=[],pending=[];
 function add(b,key,rows,label,matched=false){
  const amount=rows?.length?total(rows):null;
  details.push({matched,invoice:b?.serial??null,reference:key?"••••"+key.slice(-4):"—",lines:rows?.map(x=>x.line).join(", ")||"—",
    due:b?.cost??null,amount,label});
 }
 for(const bill of bills){
  const items=byOrder.get(bill.order)||[];
  if(items.length!==1){
   add(bill,null,[],items.length?"Multiple receipts":bill.phase==="Unpaid"?"No receipt submitted":"Receipt missing");
   continue;
  }
  const p=items[0],key=p.key,rows=key?byRef.get(key)||[]:[];
  const repeated=accounted.has(key);
  if(key)accounted.add(key);
  let label,matched=false;
  if(!key)label="Invalid receipt reference";
  else if(proofs.get(key).length>1)label="Repeated receipt reference";
  else if(rows.length>1)label="Duplicate credit reference";
  else if(p.method!==bill.method||paise(p.amount)!==bill.cost||bill.issues?.length||
   (p.status==="verified"?(bill.phase!=="Verified"||bill.received!==bill.cost):
    (bill.phase!=="Verification pending"||bill.received!==0)))label="Check invoice and receipt";
  else if(!rows.length)label="Credit missing";
  else if(rows[0].value!==bill.cost)label="Amount mismatch";
  else if(p.status==="unverified"){label="Credit found · review in Orders";pending.push(rows[0]);}
  else{label="Verified payment matches";matched=true;verified.push(rows[0]);}
  add(bill,key,repeated?[]:rows,label,matched);
 }
 for(const [key,rows] of byRef)if(!accounted.has(key))
  add(null,key,rows,rows.length>1?"Duplicate credit reference":"No receipt in this invoice month");
 return {details,count:bank.length,entered:total(bank),verified:total(verified),pending:total(pending),
  checks:details.length-verified.length};
}

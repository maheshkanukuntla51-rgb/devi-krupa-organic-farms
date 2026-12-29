import {supabase,esc,money,todayIndia,err} from "./farm-core.js";
async function accounts(p_action,p_data){
 const {data,error}=await supabase.rpc("product_accounts",{p_action,p_data});
 if(error)throw error;
 return data;
}
export async function marginReport(records,from,to){
 const data=await accounts("report",{from,to});
 if(!Array.isArray(data?.changes))throw Error("Unable to reconcile packing credits.");
 const changes=new Map(data.changes.map(x=>[x.order_id,x]));
 for(const doc of records){
  const row=changes.get(doc.order_id);
  if(doc.kind==="receipt"&&row){doc.lines=row.lines;doc.visit_credit=row.credit;}
 }
 return data;
}
export function marginSheets(data){
 if(!data.enabled)return [];
 const rows=data.rows.map(r=>[r.name,r.size,r.units,r.replaced,r.sales,r.refunds,r.missing?"":r.cost,r.profit??"",r.missing]);
 return [["Product margin",[["Product","Size","Delivered","Replaced","Net products","Matched refunds","Direct costs","Gross profit","Uncosted units"],...rows,
  ["Other refunds to reconcile",data.unallocated],["Basis","Direct margin excludes service fees, overheads and donations. A blank profit requires pack costs."]]]];
}
export function drawMargin(root,d,refresh){
 const on=d.enabled;
 root.innerHTML=`<div class="ops-heading"><h3>Product profit</h3>
 <button class="button secondary" type="button" data-switch>${on?"Pause":"Enable"} product margins</button></div>
 <p class="muted">Net product sales use delivered packs after discounts and credits. Gross profit deducts matched refunds and dated pack costs, including replacements. Fees, donations and overheads are excluded. Cost rates do not create expenses.</p>
 <div role="status" class="ops-message"></div>
 ${d.pending.length?`<h4>Completed refunds to reconcile</h4><p>Match an existing refund or record the completed refund once in the accounts. This does not send money.</p>
 ${d.pending.map((f,i)=>`<form class="ops-row" data-match="${i}"><span>Case #${esc(f.ref)} · ${esc(f.day)} · receipt ${esc(f.serial_no)} · ${money(f.amount)}</span>
 ${f.candidates?.length?`<label>Journal entry<select required name="entry"><option value="">Choose a matching entry</option>${f.candidates.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join("")}</select></label>`:""}
 <button class="button secondary">${f.candidates?.length?"Match entry":"Record refund"}</button></form>`).join("")}`:""}
 ${on?`<p>${d.unallocated?money(d.unallocated)+" in other journal refunds is excluded from individual product profit.":""}</p>
 <div class="book-table" tabindex="0"><table><thead><tr>${marginSheets(d)[0][1][0].map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>
 ${d.rows.map(r=>`<tr><td>${esc(r.name)}</td><td>${esc(r.size)}</td><td>${r.units}</td><td>${r.replaced}</td><td>${money(r.sales)}</td><td>${money(r.refunds)}</td><td>${r.missing?"Incomplete":money(r.cost)}</td><td>${r.missing?"Cost needed":money(r.profit)}</td><td>${r.missing}</td></tr>`).join("")}</tbody></table></div>
 ${d.rows.length?"":"<p>No matched sales or refunds in this period.</p>"}
 <details><summary>Set cost per pack</summary><p>Use actual product and packaging costs. A new rate applies from the date you choose until the next rate. Correcting a past rate recalculates earlier margins.</p>
 <form class="ops-row" data-rate><label>Product and size<select required name="variant">${d.catalog.map(x=>`<option value="${esc(x.id)}">${esc(x.name+" · "+x.size)}</option>`).join("")}</select></label>
 <label>From date<input type="date" name="since" required value="${todayIndia()}" max="${todayIndia()}"></label>
 <label>Pack cost in ₹<input type="number" name="cost" min="0" step="0.01" required></label><button class="button">Save pack cost</button></form>
 <p data-rates></p></details>`:""}`;
 const rate=root.querySelector("[data-rate]");
 if(rate){
  rate.onchange=()=>{root.querySelector("[data-rates]").textContent=(d.catalog.find(x=>x.id===rate.elements.variant.value)?.costs||[]).map(x=>x.since+" · "+money(x.cost)).join(" / ")||"No rates recorded.";};
  rate.onchange();
 }
 async function change(action,data,question){
  if(root.inert||!confirm(question))return;
  root.inert=true;
  try{await accounts(action,{...data,revision:d.revision});await refresh();}
  catch(e){root.querySelector(".ops-message").textContent=err(e)+" Refresh before retrying.";}
  finally{root.inert=false;}
 }
 root.querySelector("[data-switch]").onclick=()=>change("switch",{enabled:!on},"Change product margin reporting? This preserves recorded costs.");
 root.onsubmit=e=>{
  e.preventDefault();const form=e.target,fields=Object.fromEntries(new FormData(form));
  if(form===rate)void change("cost",{...fields,cost:+fields.cost},"Apply "+money(fields.cost)+" per pack from "+fields.since+"?");
  else{
   const f=d.pending[Number(form.dataset.match)];
   void change("reconcile",{ticket:f.ticket,entry:fields.entry||null,confirmed:true},fields.entry?"Link this entry to the completed refund?":"Confirm the refund was paid and has not already been recorded in the books.");
  }
 };
}

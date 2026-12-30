import {esc,supabase,todayIndia,money} from "./farm-core.js";
export const t=(en,te)=>window.farmLanguage?.current==="te"||document.documentElement.lang==="te"?te:en;
export async function api(action,payload={}){
 const {data,error}=await supabase.rpc("farm_service",{action,payload});
 if(error)throw Error(error.code==="23505"?t("Already recorded. Refresh to review.","ఇప్పటికే నమోదైంది."):(error.code==="P0001"?error.message:t("Could not save or load. Refresh to check before retrying.","పేజీ మళ్లీ తెరిచి తనిఖీ చేయండి.")));
 return data;
}
export const field=(name,label,type="text",value="",attributes="required")=>`<label>${esc(label)}<input name="${esc(name)}" type="${type}" value="${esc(value)}" ${attributes}></label>`;
export const area=(name,label,value="",attrs='required maxlength="500"')=>`<label class="wide">${esc(label)}<textarea name="${name}" rows="3" ${attrs}>${esc(value)}</textarea></label>`;
export const choose=(name,label,options,value,required=true)=>`<label>${esc(label)}<select name="${name}" ${required?'required':''}><option value="">—</option>${options.map(o=>{
 const [key,title]=Array.isArray(o)?o:[o,o];return `<option value="${esc(key)}" ${String(value)===String(key)?'selected':''}>${esc(title)}</option>`;
}).join("")}</select></label>`;
export const btn=(title,act="",attrs="")=>`<button class="button" type="${act?'button':'submit'}" ${act?'data-action="'+esc(act)+'"':''} ${attrs}>${esc(title)}</button>`;
export const form=(action,fields,label)=>`<form data-do="${action}"><div class="svc-fields">${fields}</div><div class="svc-actions">${btn(label)}</div></form>`;
export const values=f=>Object.fromEntries([...new FormData(f)].map(([k,v])=>[k,typeof v==="string"?v.trim():v]));
export const num=(k,title,v="",min=0,step="0.01",max=10000000)=>field(k,title,"number",v,`required step="${step}" min="${min}" max="${max}"`);
export const dateField=()=>field("day","Date · IST","date",todayIndia(),'required max="'+todayIndia()+'"');
export const table=(headers,rows)=>`<div class="svc-table"><table><thead><tr>${headers.map(x=>'<th>'+esc(x)+'</th>').join("")}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x??"—")+'</td>').join("")+'</tr>').join("")}</tbody></table></div>`;
export function metrics(rows){return '<div class="svc-figures">'+rows.map(([title,value])=>'<div>'+esc(title)+'<strong>'+esc(value)+'</strong></div>').join("")+'</div>'}
export function saveFile(blob,name){
 const link=document.createElement("a");link.href=URL.createObjectURL(blob);link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
export function printBlock(el){
 const reset=()=>{document.getElementById("farmPrint")?.remove();document.body.classList.remove("farm-print")};
 reset();const block=el.cloneNode(true);block.id="farmPrint";document.body.append(block);document.body.classList.add("farm-print");
 window.addEventListener("afterprint",reset,{once:true});window.print();
}
export const names={reconciliation:"Payment reconciliation",daily:"Daily business summary",statement:"Monthly statements",preferences:"Delivery preferences",compliance:"Compliance register",tax:"GST review",branding:"Customer app logo",status:"WhatsApp Status",qr:"Registration QR",labels:"Bottle & jar labels",survey:"Satisfaction survey",season:"Harvest prebooking",group:"Apartment savings",bulk:"Wholesale requests",story:"Know your farm",visit:"Farm visits",attendance:"Staff attendance",salary:"Salary register",vehicle:"Vehicle & fuel log"};
export const textNames={statement:"నెలవారీ ఖాతా",preferences:"డెలివరీ సూచనలు",survey:"సంతృప్తి సర్వే",season:"ముందస్తు బుకింగ్",group:"అపార్ట్‌మెంట్ పొదుపు",bulk:"టోకు అభ్యర్థనలు",visit:"వ్యవసాయ క్షేత్ర సందర్శన"};
export function report(r,period,owner){
 const labels=owner?[["Delivered sales","sales"],["Expenses","expenses"],["Verified receipts","verified"],["Cash with staff","cash"],["Billed","billed"],["Due at close","due"],["Refunds incl. donations","refunds"]]:
 [[t("Purchases","కొనుగోళ్లు"),"billed"],[t("Verified payments","చెల్లింపులు"),"verified"],[t("Credits used","వాడిన క్రెడిట్"),"credits"],[t("Refunds","వాపసులు"),"refunds"],[t("Savings","పొదుపు"),"savings"],[t("Outstanding","బకాయి"),"due"],[t("Cash with staff","సిబ్బంది వద్ద నగదు"),"cash"]];
 const figures=labels.map(([l,k])=>[l,money(r[k])]);if(owner)figures.push(["Pending through date · current status",r.pending]);
 return `<div class="services svc-report"><h3>Devi Krupa Organic Farms · ${esc(period)} IST</h3>${metrics(figures)}
 <p>${owner?"Sales exclude contributions. Receipts include them. Staff cash awaits handover. Expenses come from posted accounts only.":t("Outstanding includes earlier unpaid bills. Cash awaiting handover is shown separately.","బకాయిలో గత బిల్లులు కూడా ఉన్నాయి. సిబ్బంది వద్ద నగదు వేరుగా చూపబడింది.")}</p>
 ${owner?"":table([t("Date","తేదీ"),t("Bill","బిల్లు"),t("Entry","వివరాలు"),t("Amount","మొత్తం")],r.rows.map(x=>[x.day,"DK-I"+String(x.serial_no).padStart(7,"0"),x.event+(x.lines?.length?" · "+x.lines.map(l=>l.product+" × "+l.quantity+(x.visits>1?" × "+x.visits+" deliveries":"")).join(", "):""),money(x.amount)]))}</div>
 ${btn(t("Print or save PDF","ప్రింట్ / PDF"),"print") }`;
}

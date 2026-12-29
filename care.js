import {supabase,esc,money,session,err} from "./farm-core.js";
import {isStoreHost} from "./store-host.js";
import {t,policyHtml} from "./care-policy.js?v=20261229m";

const date=x=>new Date(x).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"});
const short=id=>esc(String(id).slice(0,8));
const action=(label,name="",secondary=false)=>`<button class="button ${secondary?"secondary":""}" type="submit" value="${name}">${label}</button>`;
const opt=(value,label)=>`<option value="${esc(value)}">${esc(label)}</option>`;
const methods={manual_upi:"UPI",bank_transfer:t("Bank transfer","బ్యాంకు బదిలీ"),cash:t("Cash on delivery","డెలివరీ వద్ద నగదు")};
function preferences(d){
 const r=d.rules;
 const switchFor=(k,label)=>`<label class="care-check"><input name="${k}" type="checkbox" ${r[k]?"checked":""}>${label}</label>`;
 return `<details class="care-box"><summary>Policy & delivery settings</summary>
 <form data-op="settings">
 <fieldset><legend>Freshness policy</legend>
 <p>Publish both versions for customers to read on the homepage and in their account. Describe eligible problems, the evidence you need and how you will resolve them.</p>
 <label>English<textarea name="policy_en" rows="4" maxlength="2000">${esc(r.policy_en)}</textarea></label>
 <label>తెలుగు<textarea name="policy_te" lang="te" rows="4" maxlength="2000">${esc(r.policy_te)}</textarea></label>
 <label>Hours after delivery<input required name="hours" type="number" min="1" max="720" value="${Number(r.hours)}"></label>
 ${switchFor("published","Publish the freshness policy")}
 ${switchFor("replacements","Accept replacement requests")}${switchFor("refunds","Accept refund requests")}
 <p>New requests also require complaints to be enabled. Existing cases remain available when intake is paused.</p>
 ${d.complaints?"":'<button class="button secondary" type="button" data-support>Open complaint settings</button>'}</fieldset>
 <fieldset><legend>Tomorrow’s delivery</legend>
 ${switchFor("quantities","Allow customers to reduce or restore prepaid quantities")}
 ${switchFor("extras","Offer extra packs as separate one-time orders")}
 <label>Previous-day cutoff · India time<input required type="time" name="cutoff" value="${esc(d.cutoff)}"></label>
 <p>Credits apply after delivery. Extras require open ordering, an available slot, stock and an enabled payment method.</p></fieldset>
 ${action("Save care settings")}</form></details>`;
}
function claimForm(d){
 if(!d.policy?.en)return "";
 const p=d.policy;
 const options=[p.replacements&&opt("replacement",t("Replacement","మరో ప్యాక్")),p.refunds&&opt("refund",t("Refund","డబ్బు తిరిగి చెల్లింపు"))].filter(Boolean);
 return `<div class="care-box">${policyHtml(p)}
 ${!d.eligible.length||!options.length?`<p>${t("No eligible delivered packs right now. For other issues use Complaints & feedback.","ప్రస్తుతం అర్హమైన ప్యాక్‌లు లేవు. ఇతర సమస్యలకు ఫిర్యాదులు, అభిప్రాయాలు ఉపయోగించండి.")}</p>`:
 `<form data-op="claim"><h3>${t("Report a freshness problem","తాజాదనం గురించి ఫిర్యాదు")}</h3>
 <label>${t("Delivered item","అందించిన ఉత్పత్తి")}<select required name="item">${d.eligible.map(x=>opt(x.id,x.product_name+" · "+x.size+" × "+x.quantity+" · "+date(x.delivered_at)+" · "+x.order_id.slice(0,8))).join("")}</select></label>
 <small data-expiry></small><div class="care-fields">
 <label>${t("Affected packs","సమస్య ఉన్న ప్యాక్‌లు")}<input required type="number" min="1" value="1" name="units"></label>
 <label>${t("Request","అభ్యర్థన")}<select name="remedy">${options.join("")}</select></label></div>
 <label>${t("What happened?","ఏం జరిగింది?")}<textarea name="note" rows="3" required minlength="3" maxlength="1000"></textarea></label>
 <p>${t("Include all affected packs of this item in one request. No bank details, passwords or PINs.","ఈ ఉత్పత్తిలో సమస్య ఉన్న అన్ని ప్యాక్‌లను ఒకే అభ్యర్థనలో చేర్చండి. బ్యాంకు వివరాలు, పాస్‌వర్డ్‌లు, పిన్‌లు రాయవద్దు.")}</p>
 <label class="care-check"><input type="checkbox" required>${t("I read the policy and understand the farm will review my request.","నిబంధనలు చదివాను. అభ్యర్థనను ఫారం పరిశీలిస్తుందని అర్థం చేసుకున్నాను.")}</label>
 ${action(t("Submit for review","సమీక్షకు పంపండి"))}</form>`}</div>`;
}
function caseCard(x,owner){
 const refund=x.remedy==="refund";
 const state={pending:t("Awaiting review","పరిశీలనలో ఉంది"),approved:t("Approved · fulfilment pending","ఆమోదించారు · పూర్తి కాలేదు"),
  declined:t("Declined","తిరస్కరించారు"),completed:t("Completed","పూర్తయింది")}[x.state];
 const open=["pending","approved"].includes(x.state);
 return `<details class="care-box"><summary>#${esc(x.ref)} · ${esc(x.product_name)} · ${refund?t("Refund","డబ్బు వాపసు"):t("Replacement","మరో ప్యాక్")} <span class="tag">${state}</span></summary>
 <p>${esc(x.size)} × ${Number(x.units)} · ${esc(x.delivery_date)} · ${t("Order","ఆర్డర్")} ${short(x.order_id)}</p>
 <p class="care-terms">${esc(x.issue)}</p>
 ${x.amount?`<p><b>${t("Approved amount","ఆమోదించిన మొత్తం")} · ${money(x.amount)}</b></p>`:""}
 ${[x.decision,x.completion].filter(Boolean).map(m=>`<p class="care-response">${esc(m)}</p>`).join("")}
 ${policyHtml(x.terms)}
 ${owner?`<button class="button secondary" type="button" data-thread="${esc(x.ticket)}">Open conversation</button>`:
 `<a href="#support-${esc(x.ticket)}">${t("View conversation or reply","సంభాషణ చూడండి లేదా జవాబు ఇవ్వండి")}</a>`}
 ${owner&&open?`<form data-op="review" data-ticket="${esc(x.ticket)}">
 ${x.state==="pending"&&refund?`<label>Refund amount in ₹ · maximum ${money(x.ceiling)}
 <input type="number" name="amount" min="0.01" max="${Number(x.ceiling)}" step="0.01" value="${Number(x.ceiling)||""}"></label>`:""}
 <label>${x.state==="pending"?"Explain your decision to the customer":"Record the handover or payment reference for the customer"}<textarea name="note" required rows="3" minlength="3" maxlength="1000"></textarea></label>
 <p>${refund?"Refunds are handled manually. This screen cannot send money. Record the refund in your accounts.":"Recording a completed replacement deducts tracked stock once."} Keep bank details and PINs private.</p>
 ${x.state==="pending"?`<div class="actions">${action("Approve","approve")}${action("Decline","decline",true)}</div>`:
 `<label class="care-check"><input name="confirmed" type="checkbox" required>${refund?"I have returned the approved amount.":"The customer has received the replacement."}</label>${action("Record completion","complete")}`}</form>`:""}</details>`;
}
function visitCard(v,d){
 const canEdit=d.open&&d.before_cutoff&&isStoreHost();
 const paymentOptions=Object.keys(methods).filter(k=>d.methods?.[k]).map(k=>opt(k,methods[k])).join("");
 return `<article class="care-box"><h3>${esc(v.delivery_slot)} · ${t("Day","రోజు")} ${Number(v.plan_day)}</h3>
 <p>${t("Visit","డెలివరీ")} ${short(v.id)} · ${esc(d.tomorrow)}</p>
 ${v.packs.map(i=>`<div class="care-pack"><b>${esc(i.name)} · ${esc(i.size)}</b>
  <p>${t("Prepaid","ముందుగా చెల్లించినవి")} ${Number(i.paid)} · ${t("To deliver","అందించాల్సినవి")} ${Number(i.quantity)}
  ${i.credit>0?" · "+t("Credit after delivery","డెలివరీ తర్వాత క్రెడిట్")+" "+money(i.credit):""}</p>
  ${canEdit&&d.quantities?`<form data-op="pack" data-visit="${esc(v.id)}" data-item="${esc(i.id)}">
   <div class="care-fields"><label>${t("Packs for tomorrow","రేపటి ప్యాక్‌లు")}<input required type="number" name="quantity" min="0" max="${Number(i.paid)}" value="${Number(i.quantity)}"></label>
    ${action(t("Review change","మార్పు చూడండి"),"",true)}</div><div data-quote></div></form>`:""}</div>`).join("")}
 ${canEdit&&d.quantities?`<p>${t("Reduce or restore up to the prepaid quantity for this visit. Use vacation pause to skip the whole delivery.","ఈ డెలివరీకి మాత్రమే ముందుగా చెల్లించిన పరిమాణం వరకు మార్చవచ్చు. మొత్తం డెలివరీ ఆపాలంటే సెలవు విరామం వాడండి.")}</p>`:""}
 ${canEdit&&d.extras?(paymentOptions&&d.products?.length&&d.slots?.length?`<details><summary>${t("Add extra packs","అదనపు ప్యాక్‌లు జోడించండి")}</summary>
 <p>${t("A separate one-time order goes to your saved delivery address. Choose a slot and review all charges. Changes to your plan won’t cancel this order.","మీ చిరునామాకు ఇది వేరే ఒకరోజు ఆర్డర్. సమయం ఎంచుకుని రుసుములు చూడండి. ప్లాన్ మారినా ఈ ఆర్డర్ రద్దు కాదు.")}</p>
 <form data-op="extra" data-visit="${esc(v.id)}">
 <label>${t("Extra product","అదనపు ఉత్పత్తి")}<select name="variant">${d.products.map(p=>opt(p.id,t(p.name,p.te||p.name)+" · "+p.size+" · "+money(p.price))).join("")}</select></label>
 <label>${t("Extra packs","అదనపు ప్యాక్‌లు")}<input type="number" name="quantity" min="1" max="1000" value="1" required></label>
 <label>${t("Delivery slot","డెలివరీ సమయం")}<select name="slot">${d.slots.map(s=>opt(s,s)).join("")}</select></label>
 <label>${t("Payment method","చెల్లింపు పద్ధతి")}<select name="method">${paymentOptions}</select></label>
 ${action(t("Review charges","రుసుములు చూడండి"),"",true)}<div data-quote></div></form></details>`:
 `<p>${t("Extra packs are currently unavailable.","అదనపు ప్యాక్‌లు ప్రస్తుతం అందుబాటులో లేవు.")}</p>`):""}</article>`;
}
function quoteHtml(q,extra){
 return `<section class="care-summary" aria-live="polite"><b>${esc(q.product)} · ${esc(q.size)} × ${Number(q.quantity)} · ${esc(q.date)}</b>
 ${extra?`<p>${esc(q.slot)} · ${esc(methods[q.method])}</p>
 <dl>${[[t("Products","ఉత్పత్తులు"),q.price*q.quantity],[t("Delivery","డెలివరీ"),q.delivery],[t("Handling","నిర్వహణ"),q.handling],[t("Surge","అదనపు రుసుము"),q.surge],[t("Total","మొత్తం"),q.total]].map(([k,v])=>`<dt>${k}</dt><dd>${money(v)}</dd>`).join("")}</dl>
 <p>${t("Wait for owner approval before paying.","చెల్లించే ముందు యజమాని ఆమోదం కోసం వేచి ఉండండి.")}</p>`:
 `<p>${t("New credit for this item after delivery","డెలివరీ తర్వాత ఈ ఉత్పత్తికి కొత్త క్రెడిట్")} · <b>${money(q.credit)}</b></p>
 <p>${t("Replaces any previous estimate for this item. Applies to a future subscription. Your original bill and other visits stay unchanged.","ఈ ఉత్పత్తికి గత అంచనా స్థానంలో కొత్త క్రెడిట్ వస్తుంది. తదుపరి ప్లాన్‌కు వర్తిస్తుంది. అసలు బిల్లు, ఇతర డెలివరీలు మారవు.")}</p>`}
 ${action(extra?t("Confirm separate order","వేరే ఆర్డర్ నిర్ధారించండి"):t("Confirm quantity","పరిమాణం నిర్ధారించండి"),"confirm")}</section>`;
}

function historyCard(rows){
 if(!rows?.length)return "";
 return `<details class="care-box"><summary>${t("Recent delivery changes","ఇటీవలి డెలివరీ మార్పులు")}</summary>
 ${rows.map(({action:op,result:r})=>`<div class="care-pack"><b>${esc(r.date)} · ${esc(r.product)} · ${esc(r.size)}</b>
  <p>${op==="extra"?t("Separate order","వేరే ఆర్డర్")+" "+short(r.order)+" · "+r.quantity+" × "+money(r.price)+" · "+money(r.total):
    t("Visit","డెలివరీ")+" "+short(r.visit)+" · "+Number(r.before)+" → "+Number(r.quantity)+" · "+t("Estimated credit","అంచనా క్రెడిట్")+" "+money(r.credit)}</p></div>`).join("")}</details>`;
}
function content(d,owner){
 const cases=[...d.cases].sort((a,b)=>Number(["completed","declined"].includes(a.state))-Number(["completed","declined"].includes(b.state)));
 const overdue=cases.filter(x=>["pending","approved"].includes(x.state)).length;
 const title=t("Customer care","వినియోగదారుల సహాయం");
 const tomorrow=!owner&&(d.quantities||d.extras);
 return `${!owner?`<summary>${title} · ${t("Tomorrow’s delivery","రేపటి డెలివరీ")}</summary>`:""}
 <div class="care-head"><h2>${title}</h2><button type="button" class="button secondary" data-refresh>${t("Refresh","తాజా సమాచారం")}</button></div>
 <div role="status" class="care-status"></div>
 ${owner?`<p>${overdue} awaiting action · Freshness requests ${d.complaints&&d.rules.published&&(d.rules.refunds||d.rules.replacements)?"open":"paused"} · Cutoff ${esc(d.cutoff)} IST</p>${preferences(d)}`:""}
 ${tomorrow?`<h3>${t("Tomorrow’s delivery","రేపటి డెలివరీ")} · ${esc(d.tomorrow)}</h3>
 <p>${t("Make changes before","మార్పులకు చివరి సమయం")} <b>${esc(d.cutoff)} IST</b> ${t("today.","ఈరోజు.")}
 ${!d.before_cutoff?t("The cutoff has passed.","సమయం ముగిసింది."):!isStoreHost()||!d.open?t("Changes are closed on this site.","ఈ సైట్‌లో మార్పులు నిలిపివేయబడ్డాయి."):""}</p>
 ${d.visits?.length?d.visits.map(v=>visitCard(v,d)).join(""):`<p>${t("No eligible prepaid visit tomorrow.","రేపు అర్హమైన డెలివరీ లేదు.")}</p>`}`:""}
 ${owner?"":claimForm(d)}
 ${cases.length?`<h3>${t("Freshness requests","తాజాదనం గురించి అభ్యర్థనలు")}</h3>${cases.map(x=>caseCard(x,owner)).join("")}`:""}
 ${historyCard(owner?d.activity:d.history)}`;
}
let active;
export function clearCare(uid){
 if(!active||uid===active.uid)return;
 const {root}=active;active=null;
 root.replaceChildren();root.hidden=true;
}
export function startCare(uid,owner=false,thread=null){
 clearCare();
 const root=document.getElementById(owner?"tab-care":"care");
 const view={uid,root};active=view;root.inert=false;
 let board,busy=false,dirty=false;
 const pending=new WeakMap();
 const current=()=>view===active;
 const say=text=>{
  if(!current())return;
  const status=root.querySelector(".care-status");
  if(status){status.textContent=text;status.scrollIntoView({block:"nearest"});}
 };
 async function rpc(p_action,p_data={}){
  const {data,error}=await supabase.rpc("care_desk",{p_action,p_data});
  if(error)throw error;
  return data;
 }
 function draw(){
  if(!current()||!board)return;
  root.hidden=!owner&&!board.policy?.en&&!board.quantities&&!board.extras&&!board.cases.length&&!board.history?.length;
  root.innerHTML=content(board,owner);
  if(owner)document.getElementById("careBadge").textContent=board.cases.some(x=>["pending","approved"].includes(x.state))?" •":"";
  const item=root.querySelector('form[data-op="claim"] select[name="item"]');
  if(item){
   const expiry=()=>{
    const x=board.eligible.find(x=>x.id===item.value);
    item.form.elements.units.max=x.quantity;
    item.form.querySelector("[data-expiry]").textContent=t("Report by ","గడువు ")+date(x.expires)+" IST";
   };
   item.onchange=expiry;expiry();
  }
  dirty=false;
 }
 async function refresh(){
  const result=await rpc("board");
  if(!current()||result?.role!==(owner?"owner":"customer"))return;
  board=result;draw();
  if(!owner&&location.hash==="#care"&&!root.hidden){root.open=true;root.scrollIntoView({block:"start"});}
 }
 async function operate(fn){
  if(!current()||busy)return;
  busy=true;root.inert=true;
  try{await fn();}
  catch(e){
   if(!current())return;
   if(!board){
    root.hidden=false;root.innerHTML=`${owner?"":"<summary>"+t("Customer care","వినియోగదారుల సహాయం")+"</summary>"}<div class="care-status" role="status"></div><button type="button" class="button secondary" data-refresh>${t("Retry","మళ్ళీ ప్రయత్నించండి")}</button>`;
    say(t("Unable to load customer care. Check your sign-in and connection.","సమాచారం రాలేదు. కనెక్షన్ తనిఖీ చేయండి."));
   }else say(err(e));
  }finally{if(current())root.inert=false;busy=false;}
 }
 root.onclick=e=>{
  const button=e.target.closest("button");if(!button||!current())return;
  if(button.hasAttribute("data-refresh")&&(!dirty||confirm(t("Discard unsaved changes and refresh?","మార్పులను వదిలి మళ్లీ లోడ్ చేయాలా?"))))void operate(refresh);
  if(button.hasAttribute("data-support")||button.dataset.thread){
   if(button.dataset.thread)thread?.(button.dataset.thread);
   document.querySelector('[data-tab="support"]')?.click();
  }
 };
 root.oninput=e=>{
  const form=e.target.form;if(!form)return;
  dirty=true;pending.delete(form);form.querySelector("[data-quote]")?.replaceChildren();
 };
 root.onsubmit=e=>{
  e.preventDefault();
  const form=e.target,fields=form.elements;let op=form.dataset.op;
  const value=k=>fields.namedItem(k)?.value;
  const checked=k=>!!fields.namedItem(k)?.checked;
  const operation=e.submitter?.value;
  void operate(async()=>{
   if((await session())?.id!==uid||!current())throw Error(t("Account changed. Sign in again.","ఖాతా మారింది. మళ్లీ సైన్ ఇన్ చేయండి."));
   let data={revision:board.revision},success=t("Request sent for review.","అభ్యర్థన పంపబడింది.");
   if(op==="settings"){
    const {policy_en,policy_te}=Object.fromEntries(new FormData(form));
    if(checked("published")&&[policy_en,policy_te].some(s=>s.trim().length<10))throw Error("Enter the policy in English and Telugu before publishing.");
    data={...data,policy_en,policy_te,hours:+value("hours"),cutoff:value("cutoff")};
    for(const k of ["published","refunds","replacements","quantities","extras"])data[k]=checked(k);
    success="Customer care settings saved.";
   }else if(op==="claim"){
    data={...data,item:value("item"),units:+value("units"),remedy:value("remedy"),note:value("note")};
   }else if(op==="review"){
    const x=board.cases.find(x=>x.ticket===form.dataset.ticket);
    op=operation;
    if(!["approve","decline","complete"].includes(op))return;
    if(op==="approve"&&x.remedy==="refund"&&!(Number(value("amount"))>0))throw Error("Enter the approved refund amount.");
    data={ticket:x.ticket,revision:x.revision,amount:op==="approve"?+value("amount"):null,note:value("note"),confirmed:checked("confirmed")};
    success=op==="complete"?"Fulfilment recorded.":"Decision recorded.";
   }else{
    if(!isStoreHost())throw Error("Changes are closed in preview.");
    data.visit=form.dataset.visit;data.quantity=+value("quantity");
    if(op==="pack"){
     const visit=board.visits.find(x=>x.id===data.visit);
     const item=visit.packs.find(x=>x.id===form.dataset.item);
     data.item=item.id;data.item_revision=item.revision;
     success=t("Tomorrow’s packing list has been updated.","రేపటి ప్యాక్‌ల జాబితా మార్చబడింది.");
    }else if(op==="extra"){
     data.variant=value("variant");data.slot=value("slot");data.method=value("method");
     success=t("Separate order submitted for approval.","వేరే ఆర్డర్ ఆమోదం కోసం పంపబడింది.");
    }else return;
    if(operation!=="confirm"){
     const quote=await rpc("quote_"+op,data);
     if(!current())return;
     pending.set(form,{quote});
     const target=form.querySelector("[data-quote]");
     target.innerHTML=quoteHtml(quote,op==="extra");target.scrollIntoView({block:"nearest"});return;
    }
    data.quote=pending.get(form)?.quote;
    if(!data.quote)throw Error(t("Review changes first.","ముందుగా మార్పులు చూడండి."));
   }
   const req=pending.get(form)||{};
   const str=JSON.stringify({op,data});
   if(req.str!==str){req.str=str;req.request=crypto.randomUUID();}
   pending.set(form,req);
   const result=await rpc(op,{...data,request:req.request});
   if(!current())return;
   if(result?.order)success+=" #"+result.order.slice(0,8);
   if(op==="claim")success+=" "+t("Follow up under Freshness requests.","వివరాల కోసం అభ్యర్థనలను చూడండి.");
   try{await refresh();}catch{form.remove();success+=" "+t("Saved. Refresh to see current details.","భద్రపరిచాం. మళ్లీ లోడ్ చేయండి.");}
   say(success);
  });
 };
 view.redraw=()=>{if(!busy&&!dirty)draw();};
 void operate(refresh);
}
window.addEventListener("farm:language",()=>active?.redraw?.());
window.addEventListener("hashchange",()=>{
 const root=document.getElementById("care");
 if(root&&!root.hidden&&location.hash==="#care"){root.open=true;root.scrollIntoView({block:"start"});}
});

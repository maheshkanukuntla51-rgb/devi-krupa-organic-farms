import {supabase,esc,err,money,todayIndia} from "./farm-core.js";
import {wheelSegments,giftStatus,rewardSource} from "./reward-wheel.js?v=20261228j";
const el=id=>document.getElementById(id),val=id=>el(id).value.trim(),num=id=>Number(val(id));
let config=null,prizes=[],gifts=[],referrals=[],orders=[],profiles=new Map(),editing=null,busy=false,page=0;
const status=(id,text,failed=false)=>{el(id).textContent=text;el(id).className=failed?"error":"muted sm";};
async function rpc(name,args={}){const r=await supabase.rpc(name,args);if(r.error)throw r.error;return r.data;}
async function all(query){const rows=[];for(let i=0;;i+=200){const r=await query().range(i,i+199);if(r.error)throw r.error;rows.push(...(r.data||[]));if((r.data||[]).length<200)return rows;}}
async function related(table,fields,key,ids){const rows=[];const unique=[...new Set(ids.filter(Boolean))];for(let i=0;i<unique.length;i+=80)rows.push(...await all(()=>supabase.from(table).select(fields).in(key,unique.slice(i,i+80)).order(key)));return rows;}
function name(id){const p=profiles.get(id);return p?[p.first_name,p.last_name].filter(Boolean).join(" ")||id.slice(0,8):String(id||"").slice(0,8);}
function lock(on){
 el("occasionControls").inert=on||!config;
 busy=on;el("rewardProgramFields").disabled=on||!config;el("prizeFields").disabled=on||!config;el("dailyAssignFields").disabled=on||!config;
 el("advancedRewardRefresh").disabled=on;el("prizeList").inert=el("giftQueue").inert=el("referralReviewList").inert=on;
 el("referralPrevious").disabled=on||page===0;el("referralNext").disabled=on||referrals.length<50;
 if(!on&&config)prizeKind();
}
function prizeKind(){const credit=val("prizeKind")==="credit";el("prizeCreditRow").classList.toggle("hide",!credit);el("prizeCredit").required=credit;el("prizeCredit").disabled=!credit;el("prizeKind").disabled=!!editing||busy||!config;}
function edit(p=null){
 editing=p;el("prizeForm").reset();el("prizeFormTitle").textContent=p?"Edit reward prize":"Add a reward prize";
 el("prizeLabel").value=p?.label||"";el("prizeKind").value=p?.kind||"gift";el("prizeCredit").value=p?.credit_amount||"";
 el("prizeWeight").value=p?.weight??1;el("prizeRemaining").value=p?.remaining??0;el("prizeEnabled").checked=!!p?.enabled;el("prizeWheel").checked=!!p?.wheel;prizeKind();
}
const fieldMap=[["rewardSpinEnabled","spin_enabled"],["rewardDailyEnabled","daily_enabled"],["rewardMembershipEnabled","membership_enabled"],["rewardReferralEnabled","referral_enabled"]];
const numberMap=[["rewardStreak","streak_days"],["rewardSilver","silver_days"],["rewardGold","gold_days"],["rewardReferrer","referrer_amount"],["rewardReferee","referee_amount"],["rewardRefMinimum","referral_minimum"],["rewardRefPersonal","referral_personal"],["rewardRefTotal","referral_total"]];
function fillConfig(){
 for(const [id,key] of fieldMap)el(id).checked=config[key]===true;
 for(const [id,key] of numberMap)el(id).value=config[key];
 el("rewardDailyPrize").replaceChildren(new Option("Choose a gift",""),...prizes.filter(p=>p.kind==="gift").map(p=>new Option(p.label+" · "+p.remaining+" available"+(!p.enabled?" · disabled":""),p.id)));
 el("rewardDailyPrize").value=config.daily_prize||"";
}
function orderLabel(o){return String(o.id).slice(0,8)+" · "+o.delivery_date+" · "+(o.area||"Delivery area")+" · "+String(o.status).replaceAll("_"," ");}
const upcoming=o=>["accepted","payment_verified","assigned"].includes(o.status)&&["verified","cash_due"].includes(o.payment_status)&&o.delivery_date>=todayIndia();
function draw(){
 const wheel=wheelSegments(prizes.filter(p=>p.enabled&&p.wheel&&Number(p.remaining)>0));const byId=new Map(wheel.map(p=>[p.id,p]));
 el("rewardSummary").innerHTML=[["Active wheel prizes",wheel.length],["Gifts awaiting handover",gifts.filter(g=>!g.fulfilled_at).length],["Referral requests on page",referrals.filter(r=>r.status==="pending").length]].map(([n,v])=>'<div class="stat"><span>'+esc(n)+'</span><b>'+v+'</b></div>').join("");
 el("prizeList").innerHTML=prizes.map(p=>'<div class="item reward-admin-item"><div><b>'+esc(p.label)+'</b><p>'+esc(p.kind==="credit"?money(p.credit_amount)+" plan credit":"Physical gift")+' · '+esc(p.remaining)+' available · '+(p.enabled?"Enabled":"Disabled")+'</p><p class="muted sm">'+(p.wheel?"Wheel weight "+p.weight+(byId.has(p.id)?" · "+byId.get(p.id).percent.toLocaleString("en-IN",{maximumFractionDigits:2})+"% among available prizes":" · not currently available"):"Not on wheel")+'</p></div><button type="button" class="button secondary" data-prize-edit="'+esc(p.id)+'">Edit</button></div>').join("")||'<p class="muted">No reward prizes yet. Add your own gifts or non-cash plan credits.</p>';
 const tomorrow=new Date(Date.parse(todayIndia()+"T00:00:00Z")+86400000).toISOString().slice(0,10);
 const near=orders.filter(o=>o.status==="assigned"&&upcoming(o)&&o.delivery_date<=tomorrow);
 el("dailyAssignOrder").replaceChildren(new Option("Select an assigned delivery",""),...near.map(o=>new Option(name(o.user_id)+" · "+orderLabel(o),o.id)));
 el("giftQueue").innerHTML=gifts.map(g=>{
  const attached=orders.find(o=>o.id===g.fulfillment_order),canAttach=!g.fulfilled_at&&(!g.fulfillment_order||["not_delivered","rejected"].includes(attached?.status)),
   choices=orders.filter(o=>o.user_id===g.user_id&&upcoming(o)&&o.id!==g.fulfillment_order);
  return '<article class="reward-admin-card"><b>'+esc(g.label)+'</b><p>'+esc(name(g.user_id))+' · '+esc(rewardSource[g.source]||"Gift")+' · '+esc(g.earned_day)+'</p><span class="tag">'+esc(giftStatus(g))+'</span>'+(attached?'<p class="muted sm">'+esc(orderLabel(attached))+'</p>':"")+
   (!g.fulfilled_at&&attached?.status==="delivered"?'<div class="actions"><button type="button" class="button" data-gift-confirm="'+esc(g.id)+'">Confirm gift handed over</button></div>':"")+
   (canAttach&&choices.length?'<div class="form"><label class="field">Upcoming delivery<select data-gift-order="'+esc(g.id)+'"><option value="">Choose order</option>'+choices.map(o=>'<option value="'+esc(o.id)+'">'+esc(orderLabel(o))+'</option>').join("")+'</select></label><button type="button" class="button secondary" data-gift-attach="'+esc(g.id)+'">Attach gift</button></div>':canAttach?'<p class="muted sm">Awaiting an eligible upcoming delivery.</p>':"")+'</article>';
 }).join("")||'<p class="muted">No gifts reserved yet.</p>';
 el("referralReviewList").innerHTML=referrals.map(r=>'<article class="reward-admin-card"><b>'+esc(name(r.referrer))+' referred '+esc(name(r.referee))+'</b><p class="muted sm">Code '+esc(r.referral_code)+' · '+esc(r.status)+'</p><p>'+esc(money(r.referrer_amount))+' inviter credit · '+esc(money(r.referee_amount))+' welcome credit<br>Minimum eligible products '+esc(money(r.minimum_products))+'</p><p>'+ (r.qualifying_candidate?"Qualifying order "+esc(r.qualifying_candidate.slice(0,8)):"No verified qualifying delivery yet")+'</p>'+
  (r.status==="pending"?'<div class="actions"><button class="button" type="button" data-referral-approve="'+esc(r.id)+'" '+(r.qualifying_candidate?"":"disabled")+'>Approve credits</button><button class="button secondary" type="button" data-referral-reject="'+esc(r.id)+'">Reject</button></div>':"")+'</article>').join("")||'<p class="muted">No referral requests on this page.</p>';
 el("referralPage").textContent="Page "+(page+1);
}
export async function refreshAdvancedRewards(){
 if(busy)return;config=null;lock(true);status("advancedRewardStatus","Loading saved rewards…");
 try{
  const [r,p,g,h,refs,upcomingOrders,occasions]=await Promise.all([
   supabase.from("reward_program").select("*").eq("id",1).maybeSingle(),
   all(()=>supabase.from("reward_prizes").select("*").order("created_at").order("id")),
   all(()=>supabase.from("reward_awards").select("*").eq("kind","gift").is("fulfilled_at",null).order("created_at").order("id")),
   supabase.from("reward_awards").select("*").eq("kind","gift").not("fulfilled_at","is",null).order("fulfilled_at",{ascending:false}).limit(30),
   rpc("owner_reward_referrals",{p_offset:page*50}),
   all(()=>supabase.from("orders").select("id,user_id,area,delivery_date,status,payment_status").in("status",["accepted","payment_verified","assigned"]).gte("delivery_date",todayIndia()).order("delivery_date").order("id")),
   rpc("owner_occasion_offers").catch(()=>null)
  ]);
  if(r.error)throw r.error;if(h.error)throw h.error;if(!r.data?.revision)throw Error("Advanced rewards database upgrade is not available.");
  prizes=p;gifts=[...g,...(h.data||[])];referrals=refs||[];
  const linked=await related("orders","id,user_id,area,delivery_date,status,payment_status","id",gifts.map(g=>g.fulfillment_order));
  orders=[...new Map([...upcomingOrders,...linked].map(o=>[o.id,o])).values()];
  const people=await related("profiles","id,first_name,last_name","id",[...gifts.map(g=>g.user_id),...referrals.flatMap(r=>[r.referrer,r.referee]),...orders.map(o=>o.user_id)]);
  profiles=new Map(people.map(p=>[p.id,p]));config=r.data;fillConfig();edit();draw();drawOccasions(occasions);status("advancedRewardStatus","Saved reward settings loaded.");
 }catch(e){config=null;prizes=[];gifts=[];referrals=[];for(const id of ["prizeList","giftQueue","referralReviewList","rewardSummary","occasionControls","occasionDeskStatus"])el(id).replaceChildren();status("advancedRewardStatus",err(e)+" Refresh to retry.",true);}
 finally{lock(false);}
}
async function action(name,args,text){
 if(busy||!config)return;lock(true);status("advancedRewardStatus","Saving…");let ok=false;
 try{await rpc(name,args);ok=true;}
 catch(e){config=null;status("advancedRewardStatus",err(e)+" Refresh before retrying.",true);}
 finally{lock(false);}
 if(ok){await refreshAdvancedRewards();if(config)status("advancedRewardStatus",text);}
}
async function saveProgram(e){
 e.preventDefault();if(!config||busy)return;
 const arg={p_spin:el("rewardSpinEnabled").checked,p_daily:el("rewardDailyEnabled").checked,p_membership:el("rewardMembershipEnabled").checked,p_referral:el("rewardReferralEnabled").checked,p_streak:num("rewardStreak"),p_daily_prize:val("rewardDailyPrize")||null,p_silver:num("rewardSilver"),p_gold:num("rewardGold"),p_referrer:num("rewardReferrer"),p_referee:num("rewardReferee"),p_minimum:num("rewardRefMinimum"),p_personal:num("rewardRefPersonal"),p_total:num("rewardRefTotal"),p_revision:config.revision};
 if(!confirm("Save changes to the advanced rewards program? Existing earned rewards and reserved gifts remain valid."))return;
 await action("owner_set_reward_program",arg,"Reward program saved and confirmed.");
}
async function savePrize(e){
 e.preventDefault();if(!config||busy)return;
 const kind=val("prizeKind"),args={p_id:editing?.id||crypto.randomUUID(),p_label:val("prizeLabel"),p_kind:kind,p_credit:kind==="credit"?num("prizeCredit"):0,p_weight:num("prizeWeight"),p_remaining:num("prizeRemaining"),p_enabled:el("prizeEnabled").checked,p_wheel:el("prizeWheel").checked,p_revision:config.revision};
 if(!confirm("Save this prize with "+args.p_remaining+" remaining awards? Previously reserved gifts and earned credits will not change."))return;
 await action("owner_save_reward_prize",args,"Reward prize saved and confirmed.");
}
export function initAdvancedRewards(){
 el("advancedRewardRefresh").onclick=()=>refreshAdvancedRewards();el("rewardProgramForm").onsubmit=saveProgram;el("prizeForm").onsubmit=savePrize;el("prizeKind").onchange=prizeKind;el("prizeCancel").onclick=()=>edit();
 el("prizeList").onclick=e=>{const id=e.target.closest("[data-prize-edit]")?.dataset.prizeEdit;if(id&&!busy){edit(prizes.find(p=>p.id===id));el("prizeForm").scrollIntoView({block:"start"});}};
 el("dailyAssignForm").onsubmit=e=>{e.preventDefault();const order=val("dailyAssignOrder");if(order&&confirm("Check the customer's verified streak and reserve one daily gift if eligible?"))void action("owner_reserve_daily_reward",{p_order:order},"Daily gift reserved on delivery.");};
 el("giftQueue").onclick=e=>{
  const b=e.target.closest("button");if(!b||busy)return;
  if(b.dataset.giftAttach){const id=b.dataset.giftAttach,order=el("giftQueue").querySelector('[data-gift-order="'+id+'"]')?.value;
   if(order&&confirm("Attach this already reserved free gift to the selected customer delivery?"))void action("owner_attach_reward_gift",{p_award:id,p_order:order},"Gift attached to delivery.");}
  if(b.dataset.giftConfirm&&confirm("Confirm that this free gift was actually handed over to the customer?"))void action("owner_confirm_reward_gift",{p_award:b.dataset.giftConfirm},"Gift handover recorded.");
 };
 el("referralReviewList").onclick=e=>{const b=e.target.closest("button");if(!b||busy)return;const id=b.dataset.referralApprove||b.dataset.referralReject;if(!id)return;const approve=!!b.dataset.referralApprove;
  if(confirm(approve?"Confirm you reviewed the referral and actual qualifying order. Award the saved non-cash credits to both customers?":"Reject this referral? No credits will be awarded."))void action("owner_review_referral",{p_id:id,p_approve:approve},approve?"Referral credits recorded.":"Referral rejected.");
 };
 el("referralPrevious").onclick=()=>{if(page>0&&!busy){page--;void refreshAdvancedRewards();}};
 el("referralNext").onclick=()=>{if(referrals.length===50&&!busy){page++;void refreshAdvancedRewards();}};
}

function drawOccasions(data){
 const root=el("occasionControls"),physical=prizes.filter(p=>p.kind==="gift");
 status("occasionDeskStatus","");
 if(!Array.isArray(data?.offers)){
  root.replaceChildren();status("occasionDeskStatus","Gift settings could not load. Refresh saved rewards to retry.",true);return;
 }
 const assigned=orders.filter(o=>o.status==="assigned"&&upcoming(o));
 root.innerHTML='<div class="occasion-grid">'+data.offers.map(row=>{
  const gift=physical.find(p=>p.id===row.prize_id);
  const state=!row.enabled?"Off":!gift?.enabled?"Prize disabled":!gift.remaining?"Out of stock":"On";
  return `<form class="form reward-admin-card" data-offer="${esc(row.occasion)}">
   <h3>${esc(rewardSource[row.occasion])} <span class="tag">${state}</span></h3>
   <p class="muted sm">${Number(row.enrolled)} dates saved · ${Number(row.upcoming)} in the next 30 days with this gift selected<br>${Number(row.pending)} pending · ${Number(row.handed)} handed over</p>
   <label class="field payment-check"><input type="checkbox" name="enabled" ${row.enabled?"checked":""}> Enable ${esc(row.occasion)} gifts</label>
   <label class="field">Physical gift<select name="prize"><option value="">Choose a gift</option>${physical.map(p=>`<option value="${esc(p.id)}" ${row.prize_id===p.id?"selected":""}>${esc(p.label)} · ${Number(p.remaining)} available${p.enabled?"":" · disabled"}</option>`).join("")}</select></label>
   <label class="field">Delivery window in days, including the occasion<input type="number" name="days" required min="1" max="31" step="1" value="${Number(row.days)}"></label>
   <label class="field">Greeting in My Account<input type="text" name="greeting" maxlength="160" value="${esc(row.greeting)}"></label>
   <div><button class="button" type="submit">Save ${esc(row.occasion)} offer</button></div>
   <span role="status" class="sm" data-result></span>
  </form>`;
 }).join("")+'</div>'+
 (assigned.length?`<form id="occasionCheck" class="form"><h3>Check an assigned delivery</h3>
  <p class="muted sm">Use this after restocking or a late sign-up. Only eligible gifts that have yet to be reserved will be added.</p>
  <label class="field">Delivery<select required name="order"><option value="">Select a delivery</option>${assigned.map(o=>`<option value="${esc(o.id)}">${esc(name(o.user_id)+" · "+orderLabel(o))}</option>`).join("")}</select></label>
  <div><button type="submit" class="button secondary">Check &amp; reserve gifts</button></div><span role="status" data-result></span></form>`:"")+
 `<details><summary>Recent offer changes</summary><ul>${(data.changes||[]).map(c=>`<li>${esc(new Date(c.updated_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}))} IST · ${esc(rewardSource[c.occasion])} · ${c.enabled?"On":"Off"} · ${esc(c.gift||"No gift selected")} · ${Number(c.days)} days</li>`).join("")||"<li>No changes yet.</li>"}</ul></details>`;
 for(const form of root.querySelectorAll("[data-offer]")){
  const row=data.offers.find(x=>x.occasion===form.dataset.offer),f=form.elements;
  form.dataset.revision=row.revision;
  form.onsubmit=async e=>{
   e.preventDefault();
   const p=physical.find(item=>item.id===f.prize.value);
   if(f.enabled.checked&&!p?.enabled){
    const message=form.querySelector("[data-result]");message.textContent="Choose an enabled physical gift first.";message.className="error";f.prize.focus();return;
   }
   const prompt=f.enabled.checked?"Enable "+row.occasion+" gifts with "+p.label+" for "+f.days.value+" days?"+(p.remaining?"":" Stock is empty. Restock before the first delivery."):"Save the "+row.occasion+" offer as off? Existing reservations will remain.";
   if(!confirm(prompt))return;
   await occasionAction(form,"owner_save_occasion",{p_occasion:row.occasion,p_enabled:f.enabled.checked,p_prize:p?.id||null,p_days:Number(f.days.value),p_greeting:f.greeting.value.trim(),p_revision:row.revision},rewardSource[row.occasion]+" settings saved.");
  };
 }
 if(assigned.length)el("occasionCheck").onsubmit=e=>{
  e.preventDefault();const form=e.currentTarget;
  if(confirm("Reserve all eligible birthday and anniversary gifts for this delivery?"))void occasionAction(form,"owner_check_occasion_gifts",{p_order:form.elements.order.value},"New gifts reserved. See gift packing below.");
 };
}
async function occasionAction(form,method,args,success){
 if(busy||!config)return;
 const message=form.querySelector("[data-result]"),selector=form.id?"#occasionCheck":'[data-offer="'+form.dataset.offer+'"]';
 message.textContent="Saving…";lock(true);
 try{await rpc(method,args);}
 catch(e){message.textContent=err(e);message.className="error";return;}
 finally{lock(false);}
 const other=Array.from(el("occasionControls").querySelectorAll("[data-offer]")).find(x=>x!==form);
 await refreshAdvancedRewards();
 if(other&&form.dataset.offer){
  const updated=el("occasionControls").querySelector('[data-offer="'+other.dataset.offer+'"]');
  if(updated&&updated.dataset.revision===other.dataset.revision){
   for(const key of ["prize","days","greeting"])updated.elements[key].value=other.elements[key].value;
   updated.elements.enabled.checked=other.elements.enabled.checked;
  }
 }
 const result=el("occasionControls").querySelector(selector+" [data-result]");
 if(result){result.className="notice";result.textContent=success;}
 else status("occasionDeskStatus",success+" Refresh saved rewards for the latest settings.");
}

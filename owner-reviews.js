import {supabase,esc,$,err} from "./farm-core.js";
const reasons=["Personal details","Off topic","Spam or advertising","Abusive content","Needs clarification"];
const time=t=>new Date(t).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"})+" IST";
let state="pending",offset=0,loading=false,config;
function busy(on){
 loading=on;$("#reviewActions").inert=on;$("#loadReviews").disabled=on;
 $("#reviewActions").setAttribute("aria-busy",String(on));
}
function say(text,error=false){
 const note=$("#reviewStatus");note.className=error?"error":"notice";note.textContent=text;
}
function render(data){
 config=data.settings;
 $("#reviewEnabled").checked=config.enabled;$("#reviewPublic").checked=config.published;
 for(const btn of document.querySelectorAll("[data-review-state]")){
  const tab=btn.dataset.reviewState;btn.setAttribute("aria-pressed",String(tab===state));
  btn.classList.toggle("secondary",tab!==state);btn.textContent=tab[0].toUpperCase()+tab.slice(1)+" ("+data.counts[tab]+")";
 }
 const list=$("#moderationQueue");
 list.innerHTML=data.items.map((row,i)=>'<article class="moderation-card"><h3>'+esc(row.product)+'</h3>'+
  '<p class="muted sm">'+esc(time(row.revised_at))+(row.active?"":" · Product hidden")+'</p><strong>★ '+esc(row.rating)+' / 5</strong>'+
  '<p class="review-copy" dir="auto">'+esc(row.body)+'</p>'+(row.reason?'<p>Reason · '+esc(row.reason)+'</p>':'')+
  '<div class="actions">'+(state==="approved"?"":'<button type="button" class="button" data-approve="'+i+'">Approve</button>')+
  (state==="hidden"?"":'<label class="field">Reason for hiding<select required><option value="">Choose a reason</option>'+
   reasons.map(s=>'<option>'+esc(s)+'</option>').join("")+'</select></label><button type="button" class="button secondary" data-hide-review="'+i+'">Hide</button>')+
  '</div></article>').join("")||'<p>No '+state+' reviews on this page.</p>';
 list.onclick=e=>{
  const btn=e.target.closest("button");if(!btn||loading)return;
  const approve=btn.hasAttribute("data-approve"),row=data.items[Number(btn.dataset.approve??btn.dataset.hideReview)];
  const select=btn.closest("article").querySelector("select");
  if(!approve&&!select.reportValidity())return;
  const prompt=approve?(config.published&&row.active?"Approve and publish this review?":"Approve this review for publication when public reviews and the product are visible?"):
   "Hide the review and share the selected reason with the customer?";
  if(confirm(prompt))update("moderate_review",{p_id:row.id,p_revision:row.revision,p_approve:approve,p_reason:approve?null:select.value},approve?"Review approved.":"Review hidden.");
 };
 $("#reviewPrev").disabled=offset===0;
 $("#reviewNext").disabled=offset+data.items.length>=data.counts[state];
 $("#reviewRange").textContent=data.items.length?(offset+1)+"–"+(offset+data.items.length)+" of "+data.counts[state]:"";
 $("#reviewLog").innerHTML=data.history.map(x=>'<li>'+esc(time(x.occurred_at))+' · '+esc(x.action==="settings"?
   "Accepting "+(x.accepting?"on":"off")+" · Public "+(x.published?"on":"off"):
   (x.product||"Removed product")+" · "+x.action+(x.reason?" · "+x.reason:""))+'</li>').join("")||"<li>No changes yet.</li>";
}
async function refresh(notice=""){
 const r=await supabase.rpc("review_dashboard",{p_state:state,p_offset:offset});
 if(r.error||!r.data?.settings)throw r.error||Error("Review settings are unavailable.");
 if(!r.data.items.length&&offset>0){offset=Math.max(0,offset-10);return refresh(notice);}
 render(r.data);$("#reviewActions").classList.remove("hide");
 say(notice||"Only approved reviews on active products can appear publicly.");
}
async function update(rpc,args,notice){
 if(loading)return;
 busy(true);say(rpc?"Saving…":"Loading reviews…");
 try{
  if(rpc){const r=await supabase.rpc(rpc,args);if(r.error)throw r.error;}
  await refresh(notice);
 }catch(e){$("#reviewActions").classList.add("hide");say(err(e)+" Refresh to confirm the latest state.",true);}
 finally{busy(false);if(rpc)$("#reviewStatus").scrollIntoView({block:"nearest"});}
}
export function refreshReviews(){return update();}
export function initReviews(){
 $("#loadReviews").onclick=refreshReviews;
 for(const btn of document.querySelectorAll("[data-review-state]"))btn.onclick=()=>{state=btn.dataset.reviewState;offset=0;refreshReviews();};
 $("#reviewPrev").onclick=()=>{offset=Math.max(0,offset-10);refreshReviews();};
 $("#reviewNext").onclick=()=>{offset+=10;refreshReviews();};
 $("#reviewSettings").onsubmit=e=>{
  e.preventDefault();
  const p_enabled=$("#reviewEnabled").checked,p_public=$("#reviewPublic").checked;
  if(confirm("Accept reviews: "+(p_enabled?"on":"off")+". Display approved reviews: "+(p_public?"on":"off")+". Save these settings?"))
   update("owner_review_settings",{p_revision:config.revision,p_enabled,p_public},"Review settings saved.");
 };
}

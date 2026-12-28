import {supabase,esc,err,money} from "./farm-core.js";
import {wheelSegments,wheelBackground,winningRotation,giftStatus,rewardSource} from "./reward-wheel.js?v=20261228j";
const el=id=>document.getElementById(id);
let user=null,epoch=0,data=null,busy=false,rotation=0,segments=[],requestKey=null,spinPreview=null,onBalance=()=>{};
const copyText=s=>navigator.clipboard?.writeText(s)||Promise.reject(Error("Clipboard not available"));
function status(text,fail=false){el("customerRewardStatus").textContent=text;el("customerRewardStatus").className=fail?"error":"muted sm";}
function wheelStatus(a){return a.kind==="credit"?a.label+" · "+money(a.credit_amount)+" plan credit":a.label+" · free gift reserved";}
function active(){return data&&(data.spin_enabled||data.daily_enabled||data.membership_enabled||data.referral_enabled||data.incoming_referral||data.referral_code||data.today_spin||data.awards?.length);}
function controls(){
 el("rewardSpin").disabled=busy||!data?.spin_enabled||!segments.length||!!data?.today_spin;
 el("rewardRefresh").disabled=busy;el("referralGenerate").disabled=busy||!data?.referral_enabled;
 el("referralApply").disabled=busy||!data?.can_enter_referral;el("referralCodeInput").disabled=busy||!data?.can_enter_referral;
}
function render(){
 el("customerRewards").classList.toggle("hide",!active());if(!data)return;
 el("customerRewardBalance").textContent=money(data.available_reward||0)+" available toward your next eligible 30- or 90-day prepaid plan.";
 el("rewardWheelArea").classList.toggle("hide",!data.spin_enabled&&!data.today_spin);
 segments=data.today_spin&&spinPreview?spinPreview:wheelSegments(data.prizes);el("rewardWheel").style.background=wheelBackground(segments);
 el("rewardOddsCaption").textContent=data.today_spin&&spinPreview?"Prize odds shown at your spin; available stock may have changed.":"Current prize odds; stock can change before a spin.";
 el("rewardLegend").innerHTML=segments.map(s=>'<li><span class="wheel-swatch" style="background:'+s.color+'"></span><span>'+esc(s.label)+(s.kind==="credit"?" · "+esc(money(s.credit_amount))+" plan credit":" · gift")+'</span><b>'+s.percent.toLocaleString("en-IN",{maximumFractionDigits:2})+'%</b></li>').join("")||'<li>No prizes available right now.</li>';
 el("rewardSpinResult").textContent=data.today_spin?"Today's reward: "+wheelStatus(data.today_spin):!data.spin_enabled?"Spins are paused.":segments.length?"One free spin per India calendar day. No purchase or payment required.":"No available reward stock. Check again later.";
 el("rewardMember").classList.toggle("hide",!data.membership_enabled);
 if(data.membership_enabled){
  const n=Number(data.delivery_days)||0,silver=Number(data.silver_days),gold=Number(data.gold_days),target=n<silver?silver:gold;
  el("rewardTier").textContent=data.membership+" member";el("rewardMemberProgress").max=target;el("rewardMemberProgress").value=Math.min(n,target);
  el("rewardMemberDetail").textContent=n+" verified delivery day"+(n===1?"":"s")+" · "+(n>=gold?"Gold level reached":Math.max(0,target-n)+" more to "+(n<silver?"Silver":"Gold"))+". Membership recognises regular deliveries; no automatic price discount.";
 }
 el("rewardDaily").classList.toggle("hide",!data.daily_enabled);
 if(data.daily_enabled){
  el("rewardDailyTitle").textContent=data.daily_label||"Daily gift currently unavailable";
  el("rewardDailyDetail").textContent="After "+data.streak_days+" consecutive verified delivery days, we may add this free gift to your next assigned delivery for today or tomorrow while stock lasts. "+
   (data.daily_eligible?"Your current streak qualifies; the gift will be reserved only when assigned.":"Your current streak has not qualified for a new gift, or today's gift is already reserved.");
 }
 el("rewardReferral").classList.toggle("hide",!data.referral_enabled&&!data.referral_code&&!data.incoming_referral);
 el("referralTerms").textContent=data.referral_enabled?"Invite a new customer before their first order. "+money(data.referrer_amount)+" for you and "+money(data.referee_amount)+" for them after a verified delivered one-time purchase with at least "+money(data.minimum)+" in eligible products and owner review. Limits apply; credits are for prepaid plans.":"New referral requests are paused. Recorded referrals remain visible.";
 el("referralGenerate").classList.toggle("hide",!data.referral_enabled||!!data.referral_code);
 el("referralShare").classList.toggle("hide",!data.referral_code);el("myReferralCode").textContent=data.referral_code||"";
 el("referralCounts").textContent=data.referral_code?Number(data.pending_referrals||0)+" pending · "+Number(data.approved_referrals||0)+" approved":"";
 const r=data.incoming_referral;el("incomingReferral").textContent=r?"Referral "+r.status+" · "+money(r.credit)+" welcome credit"+(r.status==="pending"?" after qualifying purchase and owner review":"")+".":"";
 el("referralApplyForm").classList.toggle("hide",!data.can_enter_referral);
 el("rewardHistory").innerHTML=(data.awards||[]).map(a=>'<div class="item reward-award"><div><b>'+esc(a.label)+'</b><p class="muted sm">'+esc(rewardSource[a.source]||"Reward")+' · '+esc(a.earned_day)+'</p></div><span class="tag">'+esc(a.kind==="credit"?money(a.credit_amount)+" plan credit":giftStatus(a))+'</span></div>').join("")||'<p class="muted">No rewards earned yet.</p>';
 controls();
}
async function rpc(name,args={}){
 const {data:result,error}=await supabase.rpc(name,args);if(error)throw error;return result;
}
export function stopCustomerRewards(){
 user=null;epoch++;data=null;busy=false;requestKey=null;spinPreview=null;rotation=0;segments=[];el("rewardWheel").style.transform="rotate(0deg)";el("customerRewards").classList.add("hide");
 el("rewardHistory").replaceChildren();el("myReferralCode").textContent="";el("rewardSpinResult").textContent="";el("referralCodeInput").value="";
}
export async function startCustomerRewards(id,callback=()=>{}){
 if(!id){stopCustomerRewards();return;}if(user!==id){stopCustomerRewards();user=id;}
 onBalance=callback;await refresh();
}
async function refresh(notice=""){
 if(!user||busy)return;const ticket=epoch;busy=true;controls();status("Checking your rewards…");
 try{const fresh=await rpc("customer_reward_overview");if(ticket!==epoch)return;if(data?.today&&fresh.today!==data.today){spinPreview=null;requestKey=null;rotation=0;el("rewardWheel").style.transform="rotate(0deg)";}data=fresh;render();status(notice||"");}
 catch(e){if(ticket!==epoch)return;if(data)status("Unable to refresh rewards. Retry before claiming. "+err(e),true);else el("customerRewards").classList.add("hide");data=null;segments=[];}
 finally{if(ticket===epoch){busy=false;controls();}}
}
async function spin(){
 if(busy||!data?.spin_enabled||data.today_spin||!segments.length)return;
 const ticket=epoch,preview=segments.slice(),version=data.wheel_version;
 busy=true;requestKey??=crypto.randomUUID();controls();status("Confirming your free spin…");let note="";
 try{
  const a=await rpc("spin_customer_reward",{p_request:requestKey,p_version:version});if(ticket!==epoch)return;
  if(!a?.id)throw Error("No reward confirmation received.");
  // Never draw a prize on the client; animate only to the server's immutable winning record.
  const winner=preview.find(s=>s.id===a.prize_id);
  if(winner){rotation=winningRotation(rotation,winner);el("rewardWheel").style.transform="rotate("+rotation+"deg)";
   if(!matchMedia("(prefers-reduced-motion: reduce)").matches)await new Promise(resolve=>setTimeout(resolve,2400));}
  if(ticket!==epoch)return;
  if(winner)spinPreview=preview;data.today_spin=a;requestKey=null;render();note="Reward saved: "+wheelStatus(a)+".";
  if(a.kind==="credit")void Promise.resolve(onBalance()).catch(()=>{});
 }catch(e){if(ticket===epoch)note=err(e)+" Checking the saved result before another attempt.";}
 finally{if(ticket===epoch){busy=false;await refresh(note);}}
}
async function referralAction(name,args){
 if(busy||!data)return;const ticket=epoch;busy=true;controls();status("Saving referral…");let note="";
 try{await rpc(name,args);if(ticket!==epoch)return;note=name==="get_customer_referral_code"?"Your code is ready to share.":"Referral recorded. Owner review follows a qualifying delivery.";el("referralCodeInput").value="";}
 catch(e){note=err(e);}
 finally{if(ticket===epoch){busy=false;await refresh(note);}}
}
export function initCustomerRewards(){
 el("rewardRefresh").onclick=()=>refresh();
 el("inboxItems").addEventListener("click",async e=>{
  if(!e.target.closest('a[href="#customerRewards"]')||!user||busy)return;
  await refresh();
  if(user&&active())el("customerRewards").scrollIntoView({block:"start"});
 });
 el("rewardSpin").onclick=spin;
 el("referralGenerate").onclick=()=>referralAction("get_customer_referral_code",{});
 el("referralCopy").onclick=async()=>{if(!data?.referral_code)return;try{await copyText(data.referral_code);status("Referral code copied.");}catch{status("Select and copy the displayed code.");}};
 el("referralApplyForm").onsubmit=e=>{e.preventDefault();if(!data?.can_enter_referral)return;const code=el("referralCodeInput").value.trim().toUpperCase();if(!/^[0-9A-F]{12}$/.test(code)){status("Enter the 12-character referral code.",true);return;}
  if(confirm("Record this referral before your first order? Credit is awarded only after a qualifying delivery and owner approval."))void referralAction("apply_customer_referral",{p_code:code,p_version:data.revision});};
 window.addEventListener("focus",()=>{if(user&&!busy)void refresh();});
}

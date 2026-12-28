import {supabase,$,esc} from "./farm-core.js";

const titles=new Map(Object.entries({
 occasion_gift:"Celebration gift",support_ticket:"Private support",product_review:"Product review",back_in_stock:"Back in stock",registration:"Registration saved",launch_invitation:"Confirm your interest",interest:"Response saved",
 store_open:"Ordering opened",order_requested:"Request received",order_accepted:"Order accepted",
 order_rejected:"Order declined",payment_confirmed:"Bill confirmed",payment_review:"Payment needs attention",
 scheduled:"Delivery scheduled",on_route:"Out for delivery",completed:"Delivered",missed:"Delivery missed",
 trial_ending:"Trial ending",renewal:"Plan ending"
}));
const pageSize=10;
let account="",offset=0,unread=false,rows=[],timer,version=0,busy=false,polling=false;

export function supportLink(number){
 const digits=String(number??"").trim().replace(/[ ()+-]/g,"");
 const india=digits.replace(/^(?:91|0)(?=[6-9]\d{9}$)/,"");
 return /^[6-9]\d{9}$/.test(india)?"https://wa.me/91"+india:"";
}
export function inboxSupport(number){
 const a=$("#inboxSupport"),url=supportLink(number);
 a.classList.toggle("hide",!url);
 if(url)a.href=url;else a.removeAttribute("href");
}
function destination(row){
 if(row.kind==="occasion_gift")return ["#customerRewards","View gift"];
 if(row.kind==="support_ticket")return /^[0-9a-f-]{36}$/i.test(row.related_id||"")?["#support-"+row.related_id,"View conversation"]:null;
 if(row.kind==="product_review")return ["#reviews","My product reviews"];
 if(row.kind==="back_in_stock")return ["./?pack="+encodeURIComponent(row.related_id||"")+"#products","Check current availability"];
 if(row.kind==="launch_invitation")return ["register.html#registeredBefore","Respond to invitation"];
 if(["registration","interest","store_open"].includes(row.kind))return ["#savedInterest","Saved interest"];
 if(["trial_ending","renewal"].includes(row.kind))return ["#subscriptions","Review plans"];
 const id=row.related_id;
 if(!id||!titles.has(row.kind))return null;
 const target=document.getElementById("record-"+id);
 if(!target)return null;
 return ["#record-"+encodeURIComponent(id),target.closest("#subscriptions")?"View plan":"View order"];
}
function card(row){
 const link=destination(row);
 const date=new Date(row.created_at).toLocaleString("en-IN",{day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit",timeZone:"Asia/Kolkata"});
 return '<article class="inbox-entry'+(!row.read_at?' is-new':'')+'">'+
  '<div class="inbox-line"><strong>'+esc(titles.get(row.kind)||"Farm update")+'</strong><time datetime="'+esc(row.created_at)+'">'+esc(date)+' IST</time></div>'+
  '<p>'+esc(row.message)+'</p><div class="actions">'+
  (link?'<a href="'+esc(link[0])+'">'+esc(link[1])+'</a>':'')+
  (row.read_at?'<span class="sm muted">Read</span>':'<button class="inbox-read" type="button" data-seen="'+esc(row.id)+'">Mark as read</button>')+'</div></article>';
}
function draw(data){
 rows=data.items;
 $("#inboxBadge").textContent=data.unread+" unread";
 $("#inboxBadge").classList.toggle("is-new",data.unread>0);
 $("#inboxFilter").setAttribute("aria-pressed",String(unread));
 $("#inboxFilter").textContent=unread?"Show all":"Unread only";
 $("#inboxRead").classList.toggle("hide",!rows.some(r=>!r.read_at));
 const html=rows.map(card).join("");
 const list=$("#inboxItems");
 if(list.innerHTML!==html)list.innerHTML=html;
 $("#inboxCount").textContent=rows.length?(offset+1)+"–"+(offset+rows.length)+" of "+data.total:
  unread?"You're all caught up.":"No updates yet. Registration, payment and delivery updates will appear here.";
 $("#inboxOlder").classList.toggle("hide",offset+rows.length>=data.total);
 $("#inboxNewer").classList.toggle("hide",offset===0);
}
async function load({read=[],start=offset,filter=unread,quiet=false}={}){
 if(!account||(busy&&(!polling||quiet)))return;
 // A customer action takes priority over a background request.
 const seq=++version,root=$("#updates"),status=$("#inboxStatus");
 busy=true;polling=quiet;
 if(!quiet){
  root.setAttribute("aria-busy","true");
  root.querySelectorAll("button").forEach(b=>b.disabled=true);
  status.textContent=read.length?"Saving…":"Checking for updates…";
 }
 try{
  const request=async index=>{
   const {data,error}=await supabase.rpc("customer_inbox",{p_account:account,p_read:read,p_unread:filter,p_offset:index});
   if(error||!Array.isArray(data?.items))throw error||Error("Inbox unavailable");
   return data;
  };
  let data=await request(start);
  if(seq!==version)return;
  if(start&&!data.items.length){
   start=Math.max(0,Math.floor((data.total-1)/pageSize)*pageSize);data=await request(start);
   if(seq!==version)return;
  }
  offset=start;unread=filter;draw(data);
  status.textContent="";
 }catch{
  if(seq!==version)return;
  if(!rows.length)$("#inboxBadge").textContent="Check again";
  status.textContent=read.length?"Could not confirm the change. Refresh to check.":"Updates unavailable. Please refresh to try again.";
 }finally{
  if(seq===version){
   root.removeAttribute("aria-busy");root.querySelectorAll("button").forEach(b=>b.disabled=false);
   busy=false;polling=false;
  }
 }
}
function check(){
 if(account&&!document.hidden&&!offset&&!unread&&!$("#inboxItems").contains(document.activeElement))void load({quiet:true});
}
export function startInbox(id){
 clearInterval(timer);version++;account=id||"";rows=[];busy=false;polling=false;offset=0;unread=false;
 $("#inboxItems").replaceChildren();
 $("#inboxCount").textContent="";$("#inboxStatus").textContent="";
 $("#inboxBadge").textContent="Checking…";inboxSupport(null);
 const root=$("#updates");
 root.removeAttribute("aria-busy");
 $("#inboxFilter").textContent="Unread only";$("#inboxFilter").setAttribute("aria-pressed","false");
 root.open=!!account&&location.hash==="#updates";
 root.querySelectorAll("button").forEach(b=>b.disabled=false);
 for(const key of ["inboxNewer","inboxOlder","inboxRead"])$("#"+key).classList.add("hide");
 if(!account)return;
 $("#inboxRefresh").onclick=()=>load({start:0});
 $("#inboxFilter").onclick=()=>load({start:0,filter:!unread});
 $("#inboxRead").onclick=()=>load({read:rows.filter(r=>!r.read_at).map(r=>r.id)});
 $("#inboxItems").onclick=e=>{
  const id=e.target.closest("[data-seen]")?.dataset.seen;
  if(id&&rows.some(r=>r.id===id&&!r.read_at))void load({read:[id]});
 };
 $("#inboxNewer").onclick=()=>load({start:Math.max(0,offset-pageSize)});
 $("#inboxOlder").onclick=()=>load({start:offset+pageSize});
 root.ontoggle=()=>{if(root.open&&!busy)void load();};
 void load();
 timer=setInterval(check,60000);
}
document.addEventListener("visibilitychange",check);

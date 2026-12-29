import {esc,todayIndia,money,supabase} from "./farm-core.js";
import {api,t,area,choose,btn,form,field,values,num,report,names,textNames,printBlock} from "./service-ui.js";
let epoch=0,active;
const root=document.getElementById("myServices");
const title=f=>t(names[f],textNames[f]);
const pending=()=>t("Request only. No payment or confirmed order.","ఇది అభ్యర్థన మాత్రమే. చెల్లింపు లేదా ఆర్డర్ నిర్ధారణ లేదు.");
function section(f,c,s){
 const sent=s.requests.find(x=>x.feature===f&&x.detail.rev===c.rev);
 const note=area("note",t("Instructions (optional)","సూచనలు (ఐచ్ఛికం)"),s.preferences?.note||"",'maxlength="200"');
 if(f==="preferences")return form(f,choose("mode",t("Delivery preference","డెలివరీ ఎంపిక"),[["Doorstep",t("Leave at doorstep","తలుపు వద్ద వదలండి")],["Ring bell",t("Ring bell","బెల్ కొట్టండి")],["Call first",t("Call before delivery","ముందుగా కాల్ చేయండి")]],s.preferences?.mode)+note,t("Save for future assignments","భవిష్యత్ డెలివరీలకు సేవ్ చేయండి"))+'<p>'+t("Only the driver assigned to an active delivery sees the saved instructions. Changes apply before assignment.","కేటాయించిన సిబ్బందికి మాత్రమే సూచనలు కనిపిస్తాయి.")+'</p>';
 if(f==="statement")return form(f,field("month",title(f),"month",todayIndia().slice(0,7),'required max="'+todayIndia().slice(0,7)+'"'),t("View statement","ఖాతా చూడండి"))+'<div data-result></div>';
 if(f==="survey")return sent?t("Thank you for your feedback.","మీ అభిప్రాయానికి ధన్యవాదాలు."):form(f,c.questions.map((q,i)=>choose("rating"+i,q,[1,2,3,4,5])).join("")+area("feedback",t("Feedback (optional)","అభిప్రాయం"),"",'maxlength="500"')+choose("consent",t("Optional private survey · 1 poor, 5 excellent","ఐచ్ఛిక సర్వే · 1 సరిగా లేదు, 5 చాలా బాగుంది"),[["yes",t("I agree to share with the farm","నా అభిప్రాయం పంచుకుంటాను")]]),t("Send feedback","సమర్పించండి"));
 if(sent)return t("See your requests below.","క్రింద మీ అభ్యర్థన చూడండి.");
 return `<p><b>${esc(t(c.title,c.te||c.title))}</b> · ${esc(c.day)}</p><p>${esc(pending())}</p>
 ${f==="visit"?"":'<p>'+esc(money(c.price))+' / '+t('pack','ప్యాక్')+' · '+esc(c.saving)+'% '+t('potential savings','సాధ్యమైన పొదుపు')+'</p>'}
 ${f==="group"?esc(c.participants)+" / "+esc(c.min)+t(" households needed"," కుటుంబాలు అవసరం"):""}
 ${form(f,num("qty",f==="visit"?t("Visitors","సందర్శకులు"):t("Packs","ప్యాక్‌లు"),["bulk","season"].includes(f)?c.min:1,["bulk","season"].includes(f)?c.min:1,1,1000)+area("note",t("Optional note","గమనిక"),"",'maxlength="200"'),t("Send request","అభ్యర్థన పంపండి"))}`;
}
export async function accountServices(uid,focus="",status=""){
 const token=++epoch;active=uid;root.hidden=true;root.replaceChildren();if(!uid)return;
 const s=await api("account");
 if(token!==epoch||!s?.features)return;
 const history=s.requests.filter(x=>x.feature!=="survey");
 if(!Object.keys(s.features).length&&!history.length)return;
 root.hidden=false;
 root.innerHTML=`<div class="card"><h2>${t("Farm services","వ్యవసాయ సేవలు")}</h2><div role="status">${esc(status)}</div>
 ${Object.entries(s.features).map(([f,c])=>`<details ${focus===f?"open":""}><summary>${esc(title(f))}</summary>${section(f,c,s)}</details>`).join("")}
 ${history.length?"<h3>"+t("Your requests","మీ అభ్యర్థనలు")+"</h3>":""}
 ${history.map(x=>`<p>${esc(x.detail.title)} × ${esc(x.detail.qty)} · ${esc(x.day)} · ${esc(x.state)} ${x.detail.estimate!=null?esc(money(x.detail.estimate)):""} ${x.state==="requested"?btn(t("Cancel","రద్దు"),"cancel",'data-id="'+esc(x.id)+'"'):""}</p>`).join("")}</div>`;
 const message=root.querySelector('[role=status]');
 async function act(b,fn){
  b.disabled=true;try{await fn()}catch(e){if(token===epoch){message.textContent=e.message;message.scrollIntoView({block:"nearest"})}}finally{b.disabled=false}
 }
 root.onsubmit=e=>{
  e.preventDefault();const el=e.target,f=el.dataset.do,data=values(el);
  act(e.submitter||el.querySelector("button"),async()=>{
   if(f==="statement"){
    const r=await api("summary",{feature:f,day:data.month+"-01"});
    if(token===epoch)root.querySelector("[data-result]").innerHTML=report(r,data.month,false);return;
   }
   if(f==="survey")data.ratings=s.features.survey.questions.map((_,i)=>Number(data["rating"+i]));
   await api("request",{feature:f,data,rev:s.features[f].rev});
   if(token===epoch)await accountServices(uid,f,t("Saved.","సేవ్ అయింది."));
  });
 };
 root.onclick=e=>{
  const b=e.target.closest("button[data-action]");if(!b)return;
  if(b.dataset.action==="print")printBlock(root.querySelector(".svc-report"));
  if(b.dataset.action==="cancel")act(b,async()=>{await api("cancel",{id:b.dataset.id});if(token===epoch)await accountServices(uid)});
 };
}
window.addEventListener("farm:language",()=>{if(active)accountServices(active).catch(()=>{})});
supabase.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_OUT"||active&&session?.user?.id!==active)void accountServices(null)});

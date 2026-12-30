import {supabase,esc,readSettings} from "./farm-core.js";
import {storeIsOpen} from "./store-host.js";
const topics={
 start:["Getting started","ప్రారంభం"],farm:["Products & packaging","ఉత్పత్తులు, ప్యాకింగ్"],
 delivery:["Delivery","డెలివరీ"],plans:["Subscriptions","పథకాలు"],
 pay:["Payments & GST","చెల్లింపులు, జీఎస్‌టీ"],help:["Customer care","సహాయం"]
};
const options=(te,value)=>Object.entries(topics).map(([id,n])=>
 `<option value="${id}" ${id===value?"selected":""}>${n[+te]}</option>`).join("");
function questions(list,te){
 return list.map(item=>`<details class="farm-answer"><summary>${esc(te?item.qt:item.q)}</summary><p>${esc(te?item.at:item.a)}</p></details>`).join("");
}
export async function customerFAQ(root){
 const [res,settings]=await Promise.all([supabase.rpc("customer_faq"),readSettings().catch(()=>null)]);
 if(res.error||!Array.isArray(res.data)||!res.data.length)return;
 const list=res.data;
 let search="",group="";
 function render(){
  const te=document.documentElement.lang==="te",t=(en,local)=>te?local:en;
  const status=!settings?"":storeIsOpen(settings)?t("Ordering is open for available packs.","అందుబాటులో ఉన్న ప్యాక్‌లను ఆర్డర్ చేయవచ్చు."):
   t("Orders and payments are closed.","ఆర్డర్లు, చెల్లింపులు ప్రస్తుతం నిలిపివేశాం.");
  root.lang=te?"te":"en";
  root.innerHTML=`<div class="container faq-layout"><div class="faq-intro">
   <div class="eyebrow">${t("CUSTOMER CARE","వినియోగదారుల సహాయం")}</div>
   <h2 id="faqTitle">${t("Frequently asked questions","తరచూ అడిగే ప్రశ్నలు")}</h2>
   <p>${status}</p>
   <div class="faq-actions">${settings?.registration_open?`<a class="button" href="register.html">${t("Register","నమోదు")}</a>`:""}
   <a href="#contact">${t("Contact the farm","ఫారాన్ని సంప్రదించండి")}</a></div></div>
   <div><div class="faq-tools"><input type="search" maxlength="120" aria-label="${t("Search FAQs","ప్రశ్నలను వెతకండి")}" placeholder="${t("Search questions and answers","ప్రశ్నలు, జవాబులు వెతకండి")}">
   <select aria-label="${t("Topic","విషయం")}"><option value="">${t("All topics","అన్ని విషయాలు")}</option>${options(te,group)}</select></div>
   <small role="status"></small><div class="faq-list"></div></div></div>`;
  const input=root.querySelector("input"),filter=root.querySelector("select");
  input.value=search;
  for(const o of [...filter.options])if(o.value&&!list.some(i=>i.group===o.value))o.remove();
  function results(){
   search=input.value;group=filter.value;
   const words=search.toLowerCase().normalize().trim().split(/\s+/);
   // Match both the standalone Telugu word for milk and its form in "milk test".
   const terms=words.map(w=>w==="పాలు"?"పాల":w);
   const matches=list.filter(i=>(!group||i.group===group)&&terms.every(w=>
    [i.q,i.a,i.qt,i.at,...(topics[i.group]||[])].join(" ").toLowerCase().normalize().includes(w)));
   root.querySelector("small").textContent=matches.length?t(matches.length+" of "+list.length+" questions",list.length+" ప్రశ్నల్లో "+matches.length+" కనిపిస్తున్నాయి"):
    t("No matches. Try another word or choose All topics.","ఫలితాలు లేవు. మరో పదం లేదా అన్ని విషయాలు ఎంచుకోండి.");
   root.querySelector(".faq-list").innerHTML=questions(matches,te);
  }
  input.oninput=filter.onchange=results;results();
  document.querySelectorAll("[data-faq-link]").forEach(a=>{a.hidden=false;a.textContent=t("FAQs","ప్రశ్నలు");});
 }
 render();root.hidden=false;
 window.addEventListener("farm:language",render);
 if(location.hash==="#faq")root.scrollIntoView();
}

export function ownerFAQ(panel){
 let state,items=[],active=0,dirty=false,busy=false,te=false,session=0;
 const root=panel.querySelector(".faq-body"),note=panel.querySelector("[role=status]"),find=s=>root.querySelector(s);
 const actions=(id,text,disabled=false)=>`<button class="button secondary" type="button" data-faq="${id}" ${disabled?"disabled":""}>${text}</button>`;
 const label=x=>x.q||x.qt||"Untitled question";
 function preview(){
  const visible=items.filter(x=>x.show);
  find(".faq-preview").lang=te?"te":"en";
  find(".faq-preview").innerHTML=questions(visible,te)||"No visible questions.";
 }
 function paint(){
  const i=items[active];
  root.innerHTML=`<p><b>${state.enabled?"FAQs enabled":"FAQs hidden"}</b> · ${state.published.length} published · ${items.length} in editor</p>
    <div class="faq-actions">${actions("switch",state.enabled?"Hide all FAQs":"Show published FAQs") + actions("read","Reload saved draft")}</div>
    <p class="muted">Save a private draft at any time. Publishing replaces the public list with all checked questions in the order below. The visibility switch keeps your draft private.</p>
    <div class="faq-actions">${actions("new","Add question",items.length>=60)+actions("up","Move up",!active)+actions("down","Move down",active>=items.length-1)+actions("remove","Delete question",!i)}</div>
    ${!i?"":`<label class="field">Choose question<select data-pick>${items.map((x,j)=>`<option value="${j}" ${active===j?"selected":""}>${j+1}. ${x.show?"":"(Hidden) "}${esc(label(x))}</option>`).join("")}</select></label>
    <label class="field">Topic<select data-field="group">${options(false,i.group)}</select></label>
    <label><input type="checkbox" data-field="show" ${i.show?"checked":""}> Include when publishing</label>
    <div class="faq-fields">${[["","English"],["t","తెలుగు"]].map(([k,lang])=>`<div lang="${k?"te":"en"}">
    <label class="field">${lang} · Question<input data-field="q${k}" maxlength="160" value="${esc(i["q"+k])}"></label>
    <label class="field">${lang} · Answer<textarea data-field="a${k}" rows="6" maxlength="1000">${esc(i["a"+k])}</textarea></label></div>`).join("")}</div>`}
    <div class="faq-actions">${actions("save","Save private draft")+actions("publish","Publish changes")}</div>
    <h3>Preview</h3>${actions("language",te?"Preview in English":"తెలుగులో చూడండి")}<div class="faq-preview"></div>`;
  preview();
 }
 async function request(op){
  busy=true;root.disabled=true;note.textContent=op==="read"?"Loading…":"Saving…";
  const token=session;
  try{
   const {data,error}=await supabase.rpc("owner_faq",{op,expected:state?.revision||null,items:["save","publish"].includes(op)?items:null});
   if(token!==session)return;
   if(error||!data?.revision)throw Error(error?.message||"FAQ settings are unavailable.");
   state=data;
   if(op!=="hide"&&op!=="show"){items=data.draft;active=Math.min(active,Math.max(0,items.length-1));dirty=false;}
   paint();
   note.textContent=({read:"",save:"Private draft saved.",publish:data.enabled?"FAQs published. Refresh the shop to review.":"Changes published. FAQs remain hidden.",hide:"FAQs hidden.",show:"Published FAQs are visible."})[op];
  }catch(e){
   if(token!==session)return;
   note.textContent=e.message||"Could not confirm. Reload before trying again.";
   if(!state)root.innerHTML=actions("read","Retry");
  }finally{busy=false;root.disabled=false;}
 }
 panel.addEventListener("toggle",()=>{if(panel.open&&!state&&!busy)void request("read");});
 if(panel.open)void request("read");
 root.oninput=e=>{
  const k=e.target.dataset.field;
  if(!k||busy)return;
  const i=items[active];i[k]=k==="show"?e.target.checked:e.target.value;
  find("[data-pick]").selectedOptions[0].textContent=(active+1)+". "+(i.show?"":"(Hidden) ")+label(i);
  dirty=true;note.textContent="Unsaved edits.";preview();
 };
 root.onchange=e=>{if(e.target.hasAttribute("data-pick")){active=Number(e.target.value);paint();}};
 root.onclick=e=>{
  const cmd=e.target.closest("[data-faq]")?.dataset.faq;
  if(!cmd||busy)return;
  if(cmd==="read"&&dirty&&!confirm("Discard unsaved changes?"))return;
  if(cmd==="switch"){void request(state.enabled?"hide":"show");return;}
  if(cmd==="publish"&&!confirm("Publish "+items.filter(i=>i.show).length+" visible questions and remove other questions from the public list?"))return;
  if(["publish","save","read"].includes(cmd)){void request(cmd);return;}
  if(cmd==="language"){te=!te;paint();return;}
  if(cmd==="new"){active=items.length;items.push({group:"start",show:false,q:"",a:"",qt:"",at:""});}
  else if(cmd==="remove"){
   if(!confirm("Remove this question from the draft? Publish changes to update the shop."))return;
   items.splice(active,1);active=Math.max(0,Math.min(active,items.length-1));
  }else{
   const to=active+(cmd==="up"?-1:1);
   if(!items[to])return;
   [items[active],items[to]]=[items[to],items[active]];active=to;
  }
  dirty=true;note.textContent="Unsaved edits.";paint();if(cmd==="new")find('[data-field="q"]').focus();
 };
 supabase.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT"){session++;state=null;items=[];root.replaceChildren();note.textContent="";}});
}

const section=document.getElementById("faq");
if(section)customerFAQ(section).catch(()=>{});

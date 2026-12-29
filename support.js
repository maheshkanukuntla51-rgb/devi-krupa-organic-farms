import {supabase,session,esc,err,$} from "./farm-core.js";

// Never persist conversations in local storage or put message text in URLs.
let active;
const ticketHash=()=>/^#support-([0-9a-f-]{36})$/i.exec(location.hash)?.[1];
export function clearSupport(){
 active=null;
 const root=$("#supportPanel");
 if(root){root.replaceChildren();root.removeAttribute("inert");}
 $("#support")?.classList.add("hide");
}
export function supportSessionChanged(id){
 if(active&&active.uid!==id)clearSupport();
}
export function openCareTicket(ticket){
 if(active?.owner&&!active.busy)active.navigate(ticket);
}
export function refreshSupport(){
 if(active?.owner&&!active.busy&&!active.hasDraft())return active.refresh();
}
export function supportHash(){
 if(active&&!active.owner&&(ticketHash()||location.hash==="#support"))active.navigate(ticketHash());
}
export function startSupport(uid,owner=false){
 clearSupport();
 const root=$("#supportPanel"),shell=owner?$("#tab-support"):$("#support");
 if(!root||!shell)return;
 let lang="en";
 if(!owner)try{lang=localStorage.getItem("dko_language")||"en";}catch{}
 const t=(en,te,hi)=>window.farmLanguage?.label(en,te,hi)??(lang==="te"?te:lang==="hi"?hi:en);
 const title=t("Complaints & feedback","ఫిర్యాదులు, అభిప్రాయాలు","शिकायतें और सुझाव");
 const types={complaint:t("Complaint","ఫిర్యాదు","शिकायत"),feedback:t("Feedback","అభిప్రాయం","सुझाव")};
 const topics={quality:t("Product quality","ఉత్పత్తి నాణ్యత","उत्पाद की गुणवत्ता"),safety:t("Food safety","ఆహార భద్రత","खाद्य सुरक्षा"),
  delivery:t("Delivery","డెలివరీ","डिलीवरी"),payment:t("Payment or refund","చెల్లింపు లేదా రీఫండ్","भुगतान या रिफ़ंड"),
  subscription:t("Subscription","సబ్‌స్క్రిప్షన్","सदस्यता"),website:t("Website or account","వెబ్‌సైట్ లేదా ఖాతా","वेबसाइट या खाता"),other:t("Other","ఇతర","अन्य")};
 const states={open:t("Awaiting farm reply","ఫారం సమాధానం కోసం","फ़ार्म के जवाब का इंतज़ार"),progress:t("In progress","పరిష్కారం జరుగుతోంది","कार्य जारी है"),
  waiting:t("Awaiting customer","వినియోగదారు సమాధానం కోసం","ग्राहक के जवाब का इंतज़ार"),resolved:t("Resolved","పరిష్కరించబడింది","हल हो गया")};
 const refreshLabel=t("Refresh","రిఫ్రెష్","फिर लोड करें"),back=t("All tickets","అన్ని టికెట్లు","सभी टिकट");
 const privacy=t("Private conversation with the farm. Never include passwords, OTPs, PINs or bank details.",
  "ఈ సందేశాలు మీకు, ఫారానికి మాత్రమే కనిపిస్తాయి. పాస్‌వర్డ్, OTP, PIN లేదా బ్యాంకు వివరాలు రాయవద్దు.",
  "यह बातचीत आपके और फ़ार्म के बीच निजी है। पासवर्ड, OTP, PIN या बैंक की जानकारी न लिखें।");
 const actions={new:t("Submitted","పంపబడింది","दर्ज किया गया"),reply:t("Follow-up","మరో సందేశం","अगला संदेश"),reopen:t("Reopened","మళ్లీ తెరిచారు","फिर खोला गया"),...states};
 const time=value=>new Date(value).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"})+" IST";
 const options=values=>Object.entries(values).map(([k,v])=>'<option value="'+esc(k)+'">'+esc(v)+'</option>').join("");
 const button=(id,label,primary=false)=>'<button type="button" id="'+id+'" class="button'+(primary?'':' secondary')+'">'+esc(label)+'</button>';
 const field=(label,control)=>'<label class="field">'+esc(label)+control+'</label>';
 const pill=state=>'<span class="case-status case-'+state+'">'+esc(states[state])+'</span>';
 const meta=item=>'#'+esc(item.ref)+' · '+esc(types[item.kind])+' · '+esc(topics[item.topic])+(item.rating?' · ★ '+item.rating+'/5':'');
 let config=null,offset=0,filters={p_state:"all",p_kind:"all",p_topic:"all",p_ref:""},currentId=null;
 const view=active={owner,uid,busy:false,hasDraft:()=>!!root.querySelector("textarea")?.value.trim(),refresh:()=>open(currentId),navigate:id=>{if(discard())open(id);}};
 root.innerHTML='<div class="case-heading"><strong>'+esc(owner?title:t("Private support","వ్యక్తిగత సహాయం","निजी सहायता"))+'</strong>'+button("supportRefresh",refreshLabel)+'</div>'+
  '<p id="supportNotice" role="status" aria-live="polite"></p><div id="supportView"></div>';
 const pane=$("#supportView"),notice=$("#supportNotice");
 function say(message,bad=false){
  notice.className=bad?"error":"case-notice";notice.textContent=message;
 }
 function showPanel(){
  if(owner)return;
  shell.classList.remove("hide");
  shell.querySelector("summary").textContent=title;
  if(location.hash==="#support"||ticketHash())shell.open=true;
 }
 async function rpc(name,args){
  const r=await supabase.rpc(name,args);
  if(r.error)throw r.error;
  return r.data;
 }
 async function run(task){
  if(view.busy||view!==active)return;
  view.busy=true;root.setAttribute("aria-busy","true");pane.inert=true;$("#supportRefresh").disabled=true;say("…");
  try{await task();}
  catch(e){
   if(active!==view)return;
   if(!owner&&/verified customer account/i.test(err(e))){clearSupport();return;}
   showPanel();say(err(e)+" "+t("Refresh to check the latest status.","తాజా స్థితి కోసం రిఫ్రెష్ చేయండి.","ताज़ा स्थिति के लिए फिर लोड करें।"),true);
   if(currentId&&!pane.childElementCount){pane.innerHTML=button("caseBack",back);$("#caseBack").onclick=goBack;}
   if(owner||shell.open)notice.scrollIntoView({block:"nearest"});
  }finally{
   if(active===view){view.busy=false;root.setAttribute("aria-busy","false");pane.inert=false;$("#supportRefresh").disabled=false;}
  }
 }
 async function checkAccount(){
  if((await session())?.id!==uid||active!==view)throw Error("Account changed. Sign in again.");
 }
 function discard(){
  return !view.hasDraft()||confirm(t("Discard your unsent message?","పంపని సందేశాన్ని తొలగించాలా?","बिना भेजा संदेश हटाएँ?"));
 }
 function goBack(){
  if(!discard())return;
  if(!owner&&ticketHash())history.replaceState(history.state,"",location.pathname+location.search+"#support");
  open();
 }
 function open(id){
  return run(async()=>{
   currentId=id||null;
   if(id)await thread(id);else await queue();
   if(active===view&&(!owner&&shell.open||owner&&shell.offsetParent))root.scrollIntoView({block:"nearest"});
  });
 }
 $("#supportRefresh").onclick=()=>{if(discard())open(currentId);};
 async function queue(){
  const data=await rpc("support_queue",{p_owner:owner,...filters,p_offset:offset});
  if(active!==view)return;
  if(!data?.counts)throw Error("Support is temporarily unavailable.");
  config=data;
  if(!owner&&!data.has_history&&!data.complaints&&!data.feedback){shell.classList.add("hide");say("");return;}
  showPanel();say("");
  const total=data.counts[filters.p_state==="all"?"total":filters.p_state];
  if(total>0&&offset>=total){offset=0;return queue();}
  if(!owner&&data.counts.waiting&&filters.p_kind==="all"&&filters.p_topic==="all"&&!filters.p_ref)shell.querySelector("summary").textContent=title+" · "+data.counts.waiting+" "+t("need your reply","మీ సమాధానం అవసరం","जवाब दें");
  if(owner&&filters.p_kind==="all"&&filters.p_topic==="all"&&!filters.p_ref){
   const badge=$("#supportBadge");badge.textContent=data.counts.open?" ("+data.counts.open+")":"";
  }
  const controls=owner?'<details class="case-settings" '+(!data.has_history?'open':'')+'><summary>New ticket settings</summary>'+
   '<form id="supportSettings" class="form"><label class="field payment-check"><input type="checkbox" id="allowComplaints" '+(data.complaints?'checked':'')+'>Accept new complaints</label>'+
   '<label class="field payment-check"><input type="checkbox" id="allowFeedback" '+(data.feedback?'checked':'')+'>Accept private feedback</label>'+
   '<small>Pausing intake leaves replies, resolutions and reopening available. No feedback is published.</small>'+
   '<div><button class="button">Save support settings</button></div></form>'+
   '<details><summary>Recent setting changes</summary><ul>'+data.changes.map(x=>'<li>'+esc(time(x.changed_at))+' · Complaints '+(x.complaints?"on":"off")+' · Feedback '+(x.feedback?"on":"off")+'</li>').join("")+'</ul></details></details>':
   '<p class="muted sm">'+esc(privacy)+'</p><div class="actions">'+
    (data.complaints?button("newComplaint",t("Report a problem","సమస్యను తెలియజేయండి","शिकायत दर्ज करें"),true):"")+
    (data.feedback?button("newFeedback",t("Give feedback","అభిప్రాయం పంపండి","सुझाव दें")):"")+
    (!data.complaints&&!data.feedback?'<small>'+esc(t("New tickets are paused. You can still reply here.","కొత్త టికెట్లు నిలిపివేశారు. మీరు సమాధానం ఇవ్వవచ్చు.","नए टिकट बंद हैं। आप जवाब दे सकते हैं।"))+'</small>':"")+'</div>';
  pane.innerHTML=controls+'<div class="case-metrics">'+Object.entries(states).map(([state,label])=>
   '<button type="button" data-state="'+state+'" aria-pressed="'+(filters.p_state===state)+'"><b>'+data.counts[state]+'</b><span>'+esc(label)+'</span></button>').join("")+'</div>'+
   '<form id="ticketFilters" class="case-filters">'+
   field(t("Type","రకం","प्रकार"),'<select name="p_kind">'+options({all:t("All types","అన్ని రకాలు","सभी प्रकार"),...types})+'</select>')+
   field(t("Topic","విషయం","विषय"),'<select name="p_topic">'+options({all:t("All topics","అన్ని విషయాలు","सभी विषय"),...topics})+'</select>')+
   field(t("Ticket number","టికెట్ సంఖ్య","टिकट नंबर"),'<input name="p_ref" inputmode="numeric" maxlength="18" pattern="[0-9]*" placeholder="123">')+
   '<div class="actions"><button class="button secondary">'+esc(t("Filter","వడపోత","छाँटें"))+'</button>'+button("resetTickets",t("Reset","తీసివేయి","रीसेट"))+'</div></form>'+
   '<div class="case-list">'+data.items.map(item=>'<button type="button" class="case-row" data-ticket="'+esc(item.id)+'">'+
    '<span class="case-line"><small>'+meta(item)+'</small>'+pill(item.state)+'</span><b dir="auto">'+esc(item.subject)+'</b><small>'+esc(time(item.updated_at))+'</small></button>').join("")+
   (data.items.length?'':'<p class="muted">'+esc(t("No tickets to show.","టికెట్లు లేవు.","कोई टिकट नहीं है।"))+'</p>')+'</div>'+
   (total>10?'<div class="actions">'+button("prevTickets",t("Previous","మునుపటి","पिछला"))+'<span>'+(offset+1)+'–'+(offset+data.items.length)+' / '+total+'</span>'+button("nextTickets",t("Next","తదుపరి","अगला"))+'</div>':"");
  if(owner)$("#supportSettings").onsubmit=saveSettings;
  else{
   if(data.complaints)$("#newComplaint").onclick=()=>compose("complaint");
   if(data.feedback)$("#newFeedback").onclick=()=>compose("feedback");
  }
  if(!owner&&!data.has_history){
   pane.querySelector(".case-metrics").remove();
   $("#ticketFilters").remove();
   pane.querySelector(".case-list p").textContent=t("Your private conversations will appear here.","మీ వ్యక్తిగత సంభాషణలు ఇక్కడ కనిపిస్తాయి.","आपकी निजी बातचीत यहाँ दिखाई देगी।");
   return;
  }
  const form=$("#ticketFilters");
  for(const key of ["p_kind","p_topic","p_ref"])form.elements[key].value=filters[key];
  form.onsubmit=e=>{e.preventDefault();filters={...filters,...Object.fromEntries(new FormData(form))};offset=0;open();};
  $("#resetTickets").onclick=()=>{filters={p_state:"all",p_kind:"all",p_topic:"all",p_ref:""};offset=0;open();};
  for(const b of pane.querySelectorAll("[data-state]"))b.onclick=()=>{filters.p_state=filters.p_state===b.dataset.state?"all":b.dataset.state;form.requestSubmit();};
  for(const b of pane.querySelectorAll("[data-ticket]"))b.onclick=()=>open(b.dataset.ticket);
  if(total>10){
   $("#prevTickets").disabled=!offset;$("#nextTickets").disabled=offset+10>=total;
   $("#prevTickets").onclick=()=>{offset-=10;open();};$("#nextTickets").onclick=()=>{offset+=10;open();};
  }
 }
 function saveSettings(e){
  e.preventDefault();
  const args={p_revision:config.revision,p_complaints:$("#allowComplaints").checked,p_feedback:$("#allowFeedback").checked};
  if(!confirm("Save new ticket settings? Customers can always follow up on existing tickets."))return;
  run(async()=>{
   await checkAccount();await rpc("owner_support_settings",args);
   if(active!==view)return;
   await queue();say("Support settings saved.");
  });
 }
 function compose(kind){
  const orders=config.orders||[];
  say("");
  pane.innerHTML=button("caseBack",back)+'<h3>'+esc(types[kind])+'</h3><form class="form" id="ticketForm">'+
   field(t("Topic","విషయం","विषय"),'<select id="caseTopic" required><option value="">'+esc(t("Choose a topic","విషయం ఎంచుకోండి","विषय चुनें"))+'</option>'+options(topics)+'</select>')+
   (orders.length?field(t("Order (optional, latest 50)","ఆర్డర్ (ఐచ్ఛికం)","ऑर्डर (वैकल्पिक)"),'<select id="caseOrder"><option value="">'+esc(t("No linked order","ఆర్డర్ లేకుండా","बिना ऑर्डर"))+'</option>'+
     orders.map(o=>'<option value="'+esc(o.id)+'">#'+esc(o.id.slice(0,8))+' · '+esc(o.delivery_date||o.created_at.slice(0,10))+'</option>').join("")+'</select>'):"")+
   (kind==="feedback"?field(t("Experience rating (optional)","రేటింగ్ (ఐచ్ఛికం)","रेटिंग (वैकल्पिक)"),'<select id="caseRating"><option value="">—</option>'+[5,4,3,2,1].map(n=>'<option value="'+n+'">'+n+' / 5 · '+"★".repeat(n)+'</option>').join("")+'</select>'):"")+
   field(t("Subject","శీర్షిక","शीर्षक"),'<input id="caseSubject" dir="auto" maxlength="100" required>')+
   editor(t("Send privately","వ్యక్తిగతంగా పంపండి","निजी तौर पर भेजें"))+'</form>';
  $("#caseBack").onclick=goBack;
  bindForm(null,kind);
  $("#caseTopic").focus();
 }
 function editor(label){
  return field(t("Message","సందేశం","संदेश"),'<textarea id="caseBody" maxlength="2000" dir="auto" rows="5" required aria-describedby="casePrivacy"></textarea>')+
   '<small id="casePrivacy" class="muted">'+esc(privacy)+' · <span id="caseChars">0</span> / 2000</small>'+
   '<div><button class="button" type="submit" id="caseSend">'+esc(label)+'</button></div>';
 }
 function bindForm(ticket,kind){
  let key="",last="";
  const input=$("#caseBody");
  input.oninput=()=>{$("#caseChars").textContent=input.value.length;input.setCustomValidity("");};
  $("#ticketForm").onsubmit=e=>{
   e.preventDefault();
   const body=input.value.trim();
   if(!body){input.setCustomValidity(t("Enter a message.","సందేశం రాయండి.","संदेश लिखें।"));input.reportValidity();return;}
   const action=!ticket?"new":owner?$("#caseAction").value:ticket.state==="resolved"?"reopen":"reply";
   if(action==="resolved"&&!confirm("Send this resolution to the customer? This does not issue a refund, credit or replacement."))return;
   const args={p_owner:owner,p_ticket:ticket?.id??null,p_revision:ticket?.revision??null,p_action:action,p_body:body,
    p_details:ticket?null:{kind,topic:$("#caseTopic").value,order_id:$("#caseOrder")?.value||null,
      rating:Number($("#caseRating")?.value)||null,subject:$("#caseSubject").value.trim()}};
   const fingerprint=JSON.stringify(args);
   if(last!==fingerprint){key=crypto.randomUUID();last=fingerprint;}
   run(async()=>{
    await checkAccount();
    const id=await rpc("support_post",{...args,p_key:key});
    if(active!==view)return;
    currentId=id;
    if(owner&&ticket?.state==="open"){
     const badge=$("#supportBadge"),n=Number(badge.textContent.replace(/[^0-9]/g,""));
     badge.textContent=n>1?" ("+(n-1)+")":"";
    }
    pane.replaceChildren();
    await thread(id);
    if(active!==view)return;
    say(action==="resolved"?"Resolution sent.":t("Message sent.","సందేశం పంపబడింది.","संदेश भेज दिया गया।"));
    notice.scrollIntoView({block:"nearest"});
   });
  };
 }
 function bubbles(rows){
  return [...rows].reverse().map(m=>'<article class="case-bubble '+(m.from_owner===owner?'case-self':'')+'">'+
   '<strong>'+esc(m.from_owner?t("Farm team","ఫారం బృందం","फ़ार्म टीम"):t("Customer","వినియోగదారు","ग्राहक"))+'</strong> · '+esc(actions[m.action])+
   '<p dir="auto">'+esc(m.body)+'</p><small>'+esc(time(m.sent_at))+'</small></article>').join("");
 }
 async function thread(id){
  const get=before=>rpc("support_thread",{p_owner:owner,p_ticket:id,p_before:before});
  const data=await get(null);
  if(active!==view)return;
  if(!data?.messages)throw Error("Ticket unavailable.");
  showPanel();say("");
  const closed=data.state==="resolved";
  const action=owner?field("After sending",'<select id="caseAction">'+options({progress:"Keep in progress",waiting:"Request customer reply",resolved:"Resolve with this message"})+'</select>'):"";
  const reply=owner?"Send update":closed?t("Reopen and send","మళ్లీ తెరిచి పంపండి","फिर खोलें और भेजें"):t("Send reply","సమాధానం పంపండి","जवाब भेजें");
  pane.innerHTML=button("caseBack",back)+'<div class="case-line"><strong>'+meta(data)+'</strong>'+pill(data.state)+'</div>'+
   '<h3 dir="auto">'+esc(data.subject)+'</h3>'+
   (data.customer?'<p>'+esc(data.customer)+'</p>':'')+
   (data.order_id?'<div class="actions"><span>'+esc(t("Order","ఆర్డర్","ऑर्डर"))+' #'+esc(data.order_id.slice(0,8))+'</span>'+(owner?button("caseOpenOrder","Find order"):"")+'</div>':'')+
   button("olderCases",t("Earlier messages","పాత సందేశాలు","पिछले संदेश"))+
   '<div class="case-messages" tabindex="0" aria-label="'+esc(title)+'">'+bubbles(data.messages.slice(0,30))+'</div>'+
   (owner&&closed?'<p class="case-notice">Resolved. The customer can reopen this conversation.</p>':
    '<form id="ticketForm" class="form">'+action+
    (owner?'<small>Customers receive your message and status in My Account. Record refunds or replacements separately.</small>':closed?'<small>'+esc(t("Still need help? Explain what remains unresolved.","సమస్య ఇంకా ఉంటే వివరాలు రాయండి.","मदद चाहिए? बताएं कि क्या बाकी है।"))+'</small>':'')+
    editor(reply)+'</form>');
  $("#caseBack").onclick=goBack;
  if(owner&&data.order_id)$("#caseOpenOrder").onclick=()=>{
   if(!discard())return;
   $("#orderSearch").value=data.order_id;$("#orderStatus").selectedIndex=0;$("#orderDate").value="";
   $('[data-tab="orders"]').click();
  };
  const list=pane.querySelector(".case-messages"),older=$("#olderCases");
  list.scrollTop=list.scrollHeight;
  let previous=data.messages[29]?.id;
  older.hidden=data.messages.length<=30;
  older.onclick=()=>run(async()=>{
   const result=await get(previous);
   if(active!==view)return;
   const height=list.scrollHeight;
   list.insertAdjacentHTML("afterbegin",bubbles(result.messages.slice(0,30)));
   list.scrollTop+=list.scrollHeight-height;
   previous=result.messages[29]?.id;older.hidden=result.messages.length<=30;say("");
  });
  if(!(owner&&closed))bindForm(data);
 }
 return open(owner?null:ticketHash());
}

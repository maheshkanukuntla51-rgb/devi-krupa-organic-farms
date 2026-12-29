import {supabase,esc,money,todayIndia,readableDate} from "./farm-core.js";
import {allRows} from "./owner-suppliers.js?v=20261229g";
import {workbook} from "./workbook.js?v=20261227j";
import {shiftDate} from "./plan-billing.js?v=20261229e";
import {productionRows,lossSummary,movementSheet} from "./farm-planning.js?v=20261229h";

const get=id=>document.getElementById(id);
const root=()=>get("tab-farm");
let te=false,tab="batches",date=shiftDate(todayIndia(),1),query="",state="",reason="",from="",to="";
let config=null,batches=[],events=[],packs=[],materials=[],moves=[],plans=[],labels=[],view=[];
let version=0,busy=false,active=false,alertVersion=0,lastDay="";
try{te=(localStorage.getItem("dko_farm_lang")||localStorage.getItem("dko_language"))==="te";}catch{}
const t=(en,local)=>te?local:en;
const day=d=>!d?"—":te?new Date(d+"T12:00:00+05:30").toLocaleDateString("te-IN",{dateStyle:"medium",timeZone:"Asia/Kolkata"}):readableDate(d);
const button=(action,text,id="",style="button secondary")=>`<button type="button" data-farm="${action}" data-key="${esc(id)}" class="${style}">${esc(text)}</button>`;
const option=(v,k,selected)=>`<option value="${esc(v)}" ${v===selected?"selected":""}>${esc(k)}</option>`;
const options=(map,selected)=>Object.entries(map).map(([v,k])=>option(v,k,selected)).join("");
const field=(key,title,val="",attrs="",type="text")=>`<label class="field">${title}<input type="${type}" name="${key}" value="${esc(val)}" ${attrs}></label>`;
const select=(name,title,menu,attrs="")=>`<label class="field">${title}<select name="${name}" ${attrs}>${menu}</select></label>`;
const check=(name,title,attrs="")=>`<label class="fo-check"><input type="checkbox" name="${name}" ${attrs}><span>${title}</span></label>`;
const count=(key,title,value=0,min=0)=>field(key,title,value,'required inputmode="numeric" step="1" min="'+min+'" max="100000000"',"number");
const pair=(a,b)=>'<div class="rule-pair">'+a+b+'</div>';
const note=()=>field("note",t("Notes","గమనికలు"),"","maxlength=280");
const reasons=()=>({expired:t("Expired","గడువు ముగిసింది"),spoiled:t("Spoiled","పాడైంది"),damaged:t("Damaged","దెబ్బతింది"),missing:t("Missing","కనిపించలేదు"),
 customer_return:t("Customer return · discarded","కస్టమర్ తిరస్కరణ · తొలగించాం"),supplier_return:t("Returned to supplier","సరఫరాదారుకు తిరిగి ఇచ్చాం"),
 used:t("Already sold or used","అమ్మినవి లేదా వాడినవి"),other:t("Other loss","ఇతర నష్టం")});
const kinds=()=>({receive:t("Received","అందింది"),use:t("Used","వాడినవి"),damage:t("Damaged","నష్టం"),adjust_up:t("Correction (+)","సవరణ (+)"),adjust_down:t("Correction (−)","సవరణ (−)")});
const states=()=>({expired:t("Expired","గడువు ముగిసింది"),today:t("Expires today","ఈ రోజే గడువు"),soon:t("Expiring soon","త్వరలో గడువు"),later:t("Later","తర్వాత"),undated:t("No date","తేదీ లేదు"),closed:t("Reconciled","లెక్క పూర్తయింది")});
const titles=()=>({batches:t("Batches & expiry","బ్యాచ్‌లు, గడువు"),loss:t("Wastage log","నష్టాల నమోదు"),packaging:t("Packaging","ప్యాకేజింగ్"),production:t("Production & demand","ఉత్పత్తి, డిమాండ్"),controls:t("Settings","సెట్టింగ్‌లు")});
const switches=()=>({enabled:t("Expiry alerts & wastage","గడువు హెచ్చరికలు, నష్టం"),qr_enabled:t("Public QR labels","పబ్లిక్ క్యూఆర్ లేబుళ్లు"),packaging_enabled:t("Packaging inventory","ప్యాకేజింగ్ నిల్వ"),production_enabled:t("Daily production","రోజువారీ ఉత్పత్తి"),forecast_enabled:t("Demand forecast","డిమాండ్ అంచనా")});
const packMenu=(selected,tracked=false)=>packs.filter(p=>!tracked||p.remaining!=null).map(p=>option(p.id,p.name,selected)).join("");
const find=(rows,id)=>rows.find(x=>x.id===id);
const match=(...labels)=>!query||labels.some(l=>String(l||"").toLowerCase().includes(query.trim().toLowerCase()));
const empty=msg=>'<div class="sd-empty">'+msg+'</div>';
const hint=msg=>'<p class="sd-text">'+msg+'</p>';
const pill=(msg,warn)=>'<span class="fo-pill '+(warn?"fo-warn":"")+'">'+esc(msg)+'</span>';
const metrics=values=>'<div class="sd-metrics">'+values.map(([label,n,css=""])=>`<div class="sd-metric ${css}">${label}<strong>${esc(n)}</strong></div>`).join("")+'</div>';
const batchText=b=>b.item+" · "+b.unit+" · "+(b.batch||"#"+b.position);
const batchKeys=b=>({batch_id:b.id,batch_revision:b.revision,variant_id:b.variant_id,stock_revision:b.stock_revision});
function status(msg,failed=false){
 const node=get("foStatus");if(node){node.className=failed?"error":"sd-status";node.textContent=msg;}
}
function reset(){
 active=false;version++;alertVersion++;busy=false;config=null;
 batches=[];events=[];packs=[];materials=[];moves=[];plans=[];labels=[];view=[];
 query=state=reason=from=to="";tab="batches";
 get("foDialog")?.close();root().replaceChildren();get("expiryAlert").classList.add("hide");get("expiryText").textContent="";
}
export async function refreshExpiryAlert(){
 if(!active)return;
 const stamp=++alertVersion;
 try{
  const r=await supabase.from("expiry_overview").select("id",{count:"exact",head:true}).eq("notify",true);
  if(!active||stamp!==alertVersion)return;
  if(r.error)throw r.error;
  get("expiryText").textContent=r.count+" "+t("batches need an expiry check. Verify stock before dispatch.","బ్యాచ్‌ల గడువు చూడాలి. పంపే ముందు నిల్వ తనిఖీ చేయండి.");
  get("expiryAlert").classList.toggle("hide",!r.count);
 }catch{
  if(stamp!==alertVersion||!active)return;
  get("expiryText").textContent=t("Expiry status unavailable. Check batches before dispatch.","గడువు సమాచారం అందలేదు. పంపే ముందు బ్యాచ్‌లు తనిఖీ చేయండి.");
  get("expiryAlert").classList.remove("hide");
 }
}
export function startFarm(){
 active=true;lastDay=todayIndia();void refreshExpiryAlert();
 const checkDay=()=>{
  if(!active||document.hidden)return;
  if(lastDay!==todayIndia()){
   lastDay=todayIndia();
   if(!root().classList.contains("hide"))void refreshFarm();
   void refreshExpiryAlert();
  }
 };
 setInterval(checkDay,60000);
 document.addEventListener("visibilitychange",()=>{if(active&&!document.hidden){checkDay();void refreshExpiryAlert();}});
}
const rows=(table,key="id",fields="*")=>allRows(()=>supabase.from(table).select(fields).order(key));
export async function refreshFarm(saved=false){
 if(!active||busy||get("foDialog")?.open)return;
 const stamp=++version;
 busy=true;config=null;draw();status(t("Checking farm records…","వివరాలు చూస్తున్నాం…"));
 try{
  const result=await supabase.from("expiry_settings").select("*").eq("id",1).maybeSingle();
  if(result.error||!result.data)throw Error();
  const c=result.data;
  const needPacks=c.enabled||c.qr_enabled||c.packaging_enabled||c.production_enabled||c.forecast_enabled;
  const planOn=c.production_enabled||c.forecast_enabled;
  const [lots,changes,qr,materialsData,packLog,products,variants,counts,target,demand]=await Promise.all([
   rows("expiry_overview"),rows("waste_log"),rows("farm_labels","batch_id"),rows("packaging_items"),rows("packaging_moves"),
   needPacks?rows("products","id","id,name_en,name_te"):[],needPacks?rows("variants","id","id,size,product_id"):[],
   needPacks?rows("pack_inventory","variant_id","variant_id,remaining"):[],
   planOn?allRows(()=>supabase.from("farm_plans").select("*").eq("plan_date",date).order("variant_id")):[],
   planOn?supabase.rpc("farm_demand",{p_date:date}):{data:[]}
  ]);
  if(stamp!==version)return;
  if(demand.error||!Array.isArray(demand.data))throw Error();
  const names=new Map(products.map(p=>[p.id,p.name_en])),stock=new Map(counts.map(p=>[p.variant_id,p.remaining]));
  packs=variants.map(v=>({id:v.id,name:(names.get(v.product_id)||"—")+" · "+v.size,remaining:stock.get(v.id)})).sort((a,b)=>a.name.localeCompare(b.name));
  plans=productionRows(packs,demand.data,target,c.forecast_enabled);
  batches=lots.sort((a,b)=>Number(a.state==="closed")-Number(b.state==="closed")||(a.expires_on||"9999").localeCompare(b.expires_on||"9999")||a.item.localeCompare(b.item));
  labels=qr.filter(l=>!l.withdrawn_at);
  events=changes.sort((a,b)=>b.event_day.localeCompare(a.event_day)||b.recorded_at.localeCompare(a.recorded_at));
  materials=materialsData.sort((a,b)=>Number(b.balance<=b.reorder_at)-Number(a.balance<=a.reorder_at)||a.name.localeCompare(b.name));
  moves=packLog.sort((a,b)=>b.recorded_at.localeCompare(a.recorded_at));
  config=c;draw();void refreshExpiryAlert();
  if(saved)status(t("Changes saved.","సేవ్ అయింది."));
 }catch{
  if(stamp!==version)return;
  config=null;draw();status(saved?t("Saved. Refresh to check the updated records.","సేవ్ అయింది. రిఫ్రెష్ చేయండి."):t("Unable to load farm records. Check your sign-in and refresh.","వివరాలు అందలేదు. లాగిన్ తనిఖీ చేసి రిఫ్రెష్ చేయండి."),true);
 }finally{if(version===stamp)busy=false;}
}
function draw(){
 const node=root();node.lang=te?"te":"en";
 node.innerHTML=`<div class="sd-head"><div><h2>${t("Farm operations","వ్యవసాయ నిర్వహణ")}</h2>
 ${hint(t("Stock, batches and daily preparation · India time","నిల్వ, బ్యాచ్‌లు, రోజువారీ ఉత్పత్తి · భారత సమయం"))}</div>
 <div class="actions"><select id="foLanguage" aria-label="Language / భాష">${option("en","English")+option("te","తెలుగు",te?"te":"")}</select>
 ${button("refresh",t("Refresh","రిఫ్రెష్"))}</div></div>
 <div id="foStatus" role="status"></div><dialog id="foDialog" aria-labelledby="foTitle"></dialog>`;
 if(!config)return;
 const urgent=batches.filter(b=>b.state==="expired"||b.state==="today").length;
 node.insertAdjacentHTML("beforeend",`<div class="sd-stack">
 ${metrics([[t("Expired or due today","నేడు లేదా గత గడువు"),urgent,urgent?"sd-late":""],[t("Next","తదుపరి")+" "+config.alert_days+t(" days"," రోజులు"),batches.filter(b=>b.state==="soon").length],
 [t("No expiry date","తేదీ లేదు"),batches.filter(b=>b.state==="undated").length],[t("Packaging low","ప్యాకేజింగ్ తక్కువ"),materials.filter(m=>m.balance<=m.reorder_at).length,"sd-total"]])}
 <div class="fo-tabs">${Object.entries(titles()).map(([k,title])=>button("tab",title,k,tab===k?"button":"button secondary")).join("")}</div>
 <div id="foMain" class="sd-stack"></div></div>`);
 section();
}
function off(msg){return `<div class="sd-row sd-empty"><span>${msg}</span>${button("tab",t("Settings","సెట్టింగ్‌లు"),"controls")}</div>`;}
function section(){
 const c=config;
 let intro="",tools="",filters="";
 const toolsBtn=(op,msg)=>button(op,msg,"","button");
 if(tab==="controls"){
  get("foMain").innerHTML=`<section class="card sd-stack"><h3>${t("Owner controls","యజమాని నియంత్రణలు")}</h3>
   ${hint(t("Pausing keeps history. QR pages are private until you publish a specific label.","మార్పులు ఆపినా చరిత్ర ఉంటుంది. మీరు లేబుల్ ప్రచురించిన తర్వాతే క్యూఆర్ వివరాలు కనిపిస్తాయి."))}
   ${Object.entries(switches()).map(([key,title])=>`<div class="sd-line"><div><b>${title}</b>
    ${key==="enabled"?hint(t("Warning period · ","హెచ్చరిక వ్యవధి · ")+c.alert_days+t(" days"," రోజులు")):""}</div>
    ${key==="enabled"?button("days",t("Edit days","రోజులు మార్చండి")):""}
    ${button("toggle",c[key]?t("Pause","ఆపండి"):t("Enable","ప్రారంభించండి"),key,c[key]?"button secondary":"button")}</div>`).join("")}</section>`;return;
 }
 if(tab==="batches"){
  if(!c.enabled)intro=off(t("Expiry alerts and wastage entries are paused.","గడువు హెచ్చరికలు, నష్టం నమోదు ఆపివేశారు."));
  if(c.enabled||c.qr_enabled)tools=toolsBtn("add",t("+ Farm batch","+ బ్యాచ్"));
  filters=select("state",t("Expiry","గడువు"),options({"":t("All batches","అన్నీ"),review:t("Needs review","తనిఖీ అవసరం"),...states()},state));
  intro+=hint(t("Check quantities on site. Outstanding batch quantities include items already sold until you reconcile them. Expiry warnings do not remove stock.","నిల్వను ప్రత్యక్షంగా తనిఖీ చేయండి. లెక్క సరిచేసే వరకు అమ్మినవి కూడా మిగిలిన సంఖ్యలో ఉంటాయి. హెచ్చరికలు నిల్వ తగ్గించవు."));
 }else if(tab==="loss"){
  if(!c.enabled)intro=off(t("Read only. Enable expiry tracking to record losses.","చూడటానికి మాత్రమే. గడువు నమోదు ప్రారంభించండి."));
  else tools=toolsBtn("tab-batches",t("Record from a batch","బ్యాచ్ నుండి నమోదు"));
  filters=select("reason",t("Reason","కారణం"),options({"":t("All reasons","అన్నీ"),...reasons()},reason))+field("from",t("From","నుండి"),from,"","date")+field("to",t("Through","వరకు"),to,"","date");
 }else if(tab==="packaging"){
  if(c.packaging_enabled)tools=toolsBtn("material",t("+ Add material","+ సామగ్రి"));
  else intro=off(t("Packaging changes are paused.","ప్యాకేజింగ్ మార్పులు నిలిపివేశారు."));
  intro+=hint(t("Track bottles, caps, bags and boxes separately from products and customer bottle deposits.","ఉత్పత్తులు, డిపాజిట్లకు వేరుగా సీసాలు, మూతలు, సంచులు లెక్కించండి."));
 }else{
  if(!c.production_enabled||!c.forecast_enabled)intro=off(!c.production_enabled?t("Production planning is paused.","ఉత్పత్తి ప్రణాళిక ఆపివేశారు."):t("Demand forecasting is paused.","డిమాండ్ అంచనా ఆపివేశారు."));
  if(c.production_enabled)tools=toolsBtn("plan",t("+ Set a plan","+ ప్రణాళిక"));
  filters=field("date",t("Delivery date","డెలివరీ తేదీ"),date,'min="'+shiftDate(todayIndia(),-365)+'" max="'+shiftDate(todayIndia(),90)+'" required',"date");
  intro+=hint(t("Confirmed packs include subscriptions and delivered visits. Pending requests are separate. Planning never changes stock.","నిర్ధారిత ప్యాకెట్లలో చందాలు, డెలివరీలు ఉంటాయి. పెండింగ్ అభ్యర్థనలు వేరు. ప్రణాళిక నిల్వ మార్చదు."));
  if(c.forecast_enabled)intro+=hint(t("Estimate = scheduled subscriptions + the larger of confirmed direct orders or the rounded-up average of direct deliveries on the last four matching weekdays. Quiet weeks count as zero. No sales history means no extra estimate.","అంచనా = చందాలు + నిర్ధారిత ఆర్డర్లు లేదా గత నాలుగు అదే వారపు రోజుల ప్రత్యక్ష డెలివరీల సగటులో పెద్దది. చరిత్ర లేనప్పుడు అదనపు అంచనా లేదు."));
 }
 get("foMain").innerHTML=`${intro}<div class="sd-row"><h3>${titles()[tab]}</h3><div class="actions">${tools}${button("export",t("Download Excel","ఎక్సెల్ డౌన్‌లోడ్"))}</div></div>
 <div class="fo-filters" id="foFilters">${field("search",t("Search","శోధన"),query,"autocomplete=off","search")}${filters}${button("clear",t("Clear","క్లియర్"),"","sd-tiny")}</div>
 <div class="sd-stack" id="foResults"></div>`;
 renderRows();
}

function renderRows(){
 const c=config;let top="",cards="";
 const lotMap=new Map(batches.map(b=>[b.id,b]));
 if(tab==="batches"){
  view=batches.filter(b=>(!state||state===b.state||state==="review"&&["expired","today","soon"].includes(b.state))&&match(b.item,b.unit,b.batch,b.source));
  cards=view.map(b=>{
   const label=labels.find(l=>l.batch_id===b.id);
   return `<section class="card sd-stack"><div class="sd-row"><div><h3>${esc(batchText(b))}</h3>
    ${hint(esc(b.source)+" · "+day(b.received_on))}</div>
    ${pill(states()[b.state]+" · "+day(b.expires_on),["expired","today","soon"].includes(b.state))}</div>
    <div class="fo-facts"><span>${t("Received","అందినవి")} <b>${Number(b.quantity)}</b></span>
    <span>${t("To reconcile","లెక్క చూడాల్సినవి")} <b>${Number(b.left_qty)}</b></span>
    <span>${t("Free across batches","అన్ని బ్యాచ్‌లలో అందుబాటులో")} <b>${b.free_packs??"—"}</b></span>
    <span>${t("Unit cost","ధర")} <b>${b.unit_price==null?"—":money(b.unit_price)}</b></span></div>
    <div class="actions">
     ${c.enabled&&b.left_qty>0?button("record",t("Record movement","మార్పు నమోదు"),b.id,"button"):""}
     ${c.enabled||c.qr_enabled?button("edit",t("Edit batch & date","బ్యాచ్, తేదీ మార్చు"),b.id):""}
     ${c.qr_enabled&&label?button("qr",t("View QR label","QR లేబుల్"),b.id):""}
     ${c.qr_enabled&&!label&&b.left_qty>0&&b.batch&&b.expires_on>=b.local_day?button("publish",t("Publish QR","QR ప్రచురించు"),b.id):""}
     ${label?button("withdraw",t("Withdraw QR","QR ఉపసంహరించు"),b.id,"sd-tiny sd-danger"):""}
    </div></section>`;
  }).join("");
 }else if(tab==="loss"){
  view=events.filter(e=>(!reason||reason===e.reason)&&(!from||e.event_day>=from)&&(!to||e.event_day<=to)&&match(lotMap.get(e.batch_id)?.item,e.batch,e.note,e.void_reason));
  const loss=lossSummary(view);
  top=empty(t("Estimated loss","అంచనా నష్టం")+" · <b>"+money(loss.amount)+"</b> · "+loss.count+t(" losses"," నష్టాలు")+(loss.unknown?" · "+loss.unknown+t(" without cost"," ధర తెలియదు"):""))+
   hint(t("Unit cost × quantity. No extra expense is posted to Reports. Corrections, supplier returns and sold or used stock are excluded.","ధర × పరిమాణం. నివేదికల్లో అదనపు ఖర్చు చేరదు. రద్దులు, సరఫరాదారుకు తిరిగిచ్చినవి, అమ్మినవి లేదా వాడినవి మినహాయింపు."));
  cards=view.map(e=>{
   const b=lotMap.get(e.batch_id);
   return `<section class="card sd-stack"><div class="sd-row"><h3>${esc(b?.item)} · ${esc(e.batch)} · ${Number(e.quantity)} ${esc(b?.unit)}</h3>
    ${pill(e.voided_at?t("Voided","రద్దు"):reasons()[e.reason],false)}</div>
    ${hint([day(e.event_day),reasons()[e.reason],e.estimated_loss==null?"":money(e.estimated_loss),esc(e.note)].filter(Boolean).join(" · "))}
    <div class="sd-row">${e.stock_taken?t("Free packs","అందుబాటులో")+" "+e.stock_before+" → "+(e.stock_before-e.stock_taken):t("No stock change","నిల్వ మారలేదు")}
    ${e.voided_at?hint(esc(e.void_reason)+" · "+t("Restored","తిరిగి చేర్చినవి")+" "+e.stock_restored):c.enabled&&b?button("void",t("Correct entry","నమోదు సవరణ"),e.id,"sd-tiny sd-danger"):""}</div></section>`;
  }).join("");
 }else if(tab==="packaging"){
  view=materials.filter(m=>match(m.name,m.unit,find(packs,m.variant_id)?.name));
  cards=view.map(m=>{
   const lines=moves.filter(x=>x.item_id===m.id);
   return `<section class="card sd-stack"><div class="sd-row"><h3>${esc(m.name)} · ${m.balance} ${esc(m.unit)}</h3>
   ${m.balance<=m.reorder_at?pill(t("Reorder","మళ్లీ కొనాలి"),true):""}</div>
   ${hint(t("Reorder at","కనిష్ఠ నిల్వ")+" "+m.reorder_at+(m.variant_id?" · "+esc(find(packs,m.variant_id)?.name):""))}
   ${c.packaging_enabled?'<div class="actions">'+button("movement",t("Receive or use","వచ్చినవి లేదా వాడినవి"),m.id,"button")+button("threshold",t("Edit minimum","కనిష్ఠం మార్చు"),m.id)+'</div>':""}
   <details><summary>${t("Movement history","మార్పుల చరిత్ర")} (${lines.length})</summary>
   ${lines.map(x=>`<div class="sd-line"><div>${kinds()[x.kind]} · ${x.quantity}
   ${hint(esc(new Date(x.recorded_at).toLocaleString(te?"te-IN":"en-IN",{timeZone:"Asia/Kolkata"}))+" "+esc(x.note))}</div><b>→ ${x.balance_after}</b></div>`).join("")}</details></section>`;
  }).join("");
 }else{
  view=plans.filter(p=>match(p.name));
  const sum=k=>view.reduce((n,p)=>n+p[k],0);
  top=empty(day(date)+" · "+sum("committed")+t(" confirmed"," నిర్ధారణ")+" · "+sum("pending")+t(" pending"," పెండింగ్")+
   (c.forecast_enabled?" · "+sum("suggested")+t(" estimated packs"," అంచనా ప్యాకెట్లు"):""));
  cards=view.map(p=>`<section class="card sd-stack"><div class="sd-row"><h3>${esc(p.name)}</h3>
    ${c.production_enabled?button("plan",p.plan?t("Edit plan","మార్చు"):t("Plan","ప్రణాళిక"),p.id):""}</div>
   <div class="fo-facts">${[[t("Subscriptions","చందాలు"),p.subs],[t("Direct","ప్రత్యక్షం"),p.direct],[t("Pending","పెండింగ్"),p.pending],[t("Delivered","అందించాం"),p.delivered],
     ...(c.forecast_enabled?[[t("Estimate","అంచనా"),p.suggested]]:[]),
     ...(c.production_enabled?[[t("Planned","లక్ష్యం"),p.plan?.planned??"—"],[t("Prepared","సిద్ధం"),p.plan?.prepared??"—"]]:[])].map(([k,v])=>`<span>${k} <b>${v}</b></span>`).join("")}</div>
   ${c.forecast_enabled?hint(p.samples?p.samples+t(" of 4 weeks with direct sales"," వారాల అమ్మకాలు (4లో)"):t("No matching sales history. Confirmed quantities only.","చరిత్ర లేదు. నిర్ధారిత లెక్క మాత్రమే.")):""}
   ${p.plan?hint(esc(p.plan.note)):""}</section>`).join("");
 }
 get("foResults").innerHTML=top+(cards||empty(t("No matching records.","సరిపోలే వివరాలు లేవు.")));
 root().querySelector('[data-farm="export"]').disabled=!view.length;
}
function download(){
 let sheets;
 if(tab==="loss")sheets=[["Movements",movementSheet(view,batches)]];
 if(tab==="batches")sheets=[["Batches",[["Item","Unit","Source","Batch","Received","Expiry","State","Quantity","To reconcile","Unit cost"],
 ...view.map(b=>[b.item,b.unit,b.source,b.batch,b.received_on,b.expires_on||"",b.state,Number(b.quantity),Number(b.left_qty),b.unit_price==null?"":Number(b.unit_price)])]]];
 if(tab==="production")sheets=[["Production",[["Date","Pack","Subscription","Direct","Pending","Delivered","Estimate","Weeks with sales","Planned","Prepared","Notes"],
 ...view.map(p=>[date,p.name,p.subs,p.direct,p.pending,p.delivered,config.forecast_enabled?p.suggested:"",config.forecast_enabled?p.samples:"",p.plan?.planned??"",p.plan?.prepared??"",p.plan?.note||""])]]];
 if(tab==="packaging"){
  const map=new Map(view.map(m=>[m.id,m.name]));
  sheets=[["Packaging",[["Material","Unit","Balance","Reorder at","Pack"],...view.map(m=>[m.name,m.unit,m.balance,m.reorder_at,find(packs,m.variant_id)?.name||""])]],
  ["History",[["Recorded (UTC)","Material","Reason","Quantity","New balance","Notes"],...moves.filter(m=>map.has(m.item_id)).map(m=>[m.recorded_at,map.get(m.item_id),m.kind,m.quantity,m.balance_after,m.note])]]];
 }
 const a=document.createElement("a"),url=URL.createObjectURL(workbook(sheets));
 a.href=url;a.download="Devi-Krupa-"+tab+"-"+(tab==="production"?date:todayIndia())+".xlsx";a.click();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function failure(e){
 const msg=e?.message||"";
 if(/changed|refresh|paused/i.test(msg))return t("Settings, stock or records changed. Close and refresh before retrying.","వివరాలు మారాయి. మూసి రిఫ్రెష్ చేయండి.");
 if(/insufficient/i.test(msg))return t("Insufficient available stock. Check the quantity.","నిల్వ సరిపోదు. పరిమాణం తనిఖీ చేయండి.");
 if(e?.code==="23505")return t("Duplicate record. Check the register before retrying.","ఇప్పటికే నమోదైంది. తనిఖీ చేయండి.");
 if(/expiry date/i.test(msg))return t("Check the expiry and event dates.","గడువు, నమోదు తేదీలు తనిఖీ చేయండి.");
 if(["23514","P0001","22003","22P02"].includes(e?.code))return t("Check the quantity, dates and required fields.","పరిమాణం, తేదీలు, వివరాలు తనిఖీ చేయండి.");
 return t("Save unconfirmed. Refresh and check the register before retrying.","నిర్ధారణ కాలేదు. మళ్లీ ప్రయత్నించే ముందు రిఫ్రెష్ చేయండి.");
}
async function save(op,body,form){
 if(busy||!config)return;
 const stamp=version,fs=form?.querySelector("fieldset"),error=get("foError");
 if(fs){fs.disabled=true;error.hidden=true;}else status(t("Saving…","సేవ్ అవుతోంది…"));
 busy=true;
 try{
  const name=["control","add","edit","record","void"].includes(op)?"manage_wastage":"farm_change";
  const r=await supabase.rpc(name,{p_action:op,p_data:{...body,revision:config.revision}});
  if(stamp!==version)return;
  if(r.error||!r.data)throw r.error||Error();
 }catch(e){
  if(stamp!==version)return;
  busy=false;
  if(fs){fs.disabled=false;error.hidden=false;error.textContent=failure(e);error.scrollIntoView({block:"nearest"});}
  else status(failure(e),true);
  return;
 }
 busy=false;
 get("foDialog").close();query=state=reason=from=to="";
 if(op==="record")tab="loss";
 await refreshFarm(true);
}
function modal(title,html,label,submit){
 const d=get("foDialog");
 d.innerHTML=`<form id="foForm" autocomplete="off"><fieldset class="sd-stack">
 <h2 id="foTitle">${esc(title)}</h2>${html}<div id="foError" role="alert" class="error" hidden></div>
 <div class="sd-footer">${button("cancel",t("Close","మూసివేయి"))}
 <button class="button" type="submit" id="foSubmit">${label}</button></div></fieldset></form>`;
 d.oncancel=e=>{if(busy)e.preventDefault();};
 const form=get("foForm");
 form.onsubmit=e=>{e.preventDefault();if(!busy)submit(Object.fromEntries(new FormData(form)),form);};
 d.showModal();d.scrollTop=0;return form.elements;
}
function batchForm(b){
 const today=todayIndia(),manual=!b,tracking=b?.purchase_id;
 const html=manual?hint(t("Only for stock without a purchase line. Registering a batch never adds packs to stock.","కొనుగోలు నమోదు లేని నిల్వకు మాత్రమే. బ్యాచ్ నమోదు నిల్వను పెంచదు."))+
 select("variant_id",t("Tracked pack","నిల్వ ప్యాక్"),option("",t("Loose item · record only","విడిగా · నమోదు మాత్రమే"))+packMenu("",true))+
 pair(field("item",t("Item","వస్తువు"),"","required maxlength=120"),field("unit",t("Unit","కొలత"),"","required maxlength=80"))+
 pair(field("quantity",t("Quantity","పరిమాణం"),"",'required min="0.001" max="100000000" step="0.001"',"number"),field("unit_price",t("Cost per unit (₹) · optional","ఒక్కొక్కటి ధర (₹)"),"",'min="0" max="9999999999.99" step="0.01"',"number"))+
 field("received_on",t("Produced or received","ఉత్పత్తి లేదా వచ్చిన తేదీ"),today,'required max="'+today+'"',"date"):
 empty(esc(batchText(b)))+hint(t("Changes apply to this register. A date or label change withdraws any published QR link.","మార్పులు ఇక్కడ మాత్రమే వర్తిస్తాయి. తేదీ లేదా పేరు మార్చితే QR లింక్ ఆగుతుంది."));
 const id=b?.id||crypto.randomUUID();
 const f=modal(manual?t("Add farm batch","కొత్త బ్యాచ్"):t("Edit batch","బ్యాచ్ మార్చు"),html+
 pair(field("batch",t("Batch code","బ్యాచ్ కోడ్"),b?.batch,(tracking?"":"required ")+"maxlength=80"),field("expires_on",t("Expiry date","గడువు తేదీ"),b?.expires_on,"","date")),
 t("Save","సేవ్"),(v,form)=>save(manual?"add":"edit",{...v,batch_id:id,batch_revision:b?.revision},form));
 if(manual){
  f.variant_id.onchange=()=>{
   const pack=!!f.variant_id.value;
   for(const el of [f.namedItem("item"),f.namedItem("unit")])el.parentElement.hidden=el.disabled=pack;
   f.quantity.min=f.quantity.step=pack?"1":"0.001";
  };
  f.received_on.oninput=()=>{f.expires_on.min=f.received_on.value;};
 }
 f.expires_on.min=b?.received_on||today;
}
function movement(b){
 const tracked=b.free_packs!=null,identity=crypto.randomUUID(),today=todayIndia();
 const f=modal(t("Record movement","మార్పు నమోదు"),empty(esc(batchText(b))+" · "+Number(b.left_qty)+" "+t("to reconcile","లెక్క చూడాలి"))+
 select("reason",t("Reason","కారణం"),option("",t("Select reason","కారణం ఎంచుకోండి"))+options(reasons()),"required")+
 pair(field("quantity",t("Counted quantity","లెక్కించిన పరిమాణం"),"",'required min="'+(b.variant_id?1:.001)+'" step="'+(b.variant_id?1:.001)+'" max="'+b.left_qty+'"',"number"),
 field("event_day",t("Date","తేదీ"),today,'required min="'+b.received_on+'" max="'+today+'"',"date"))+note()+
 (tracked?check("deduct",t("Remove these packs from available stock","అందుబాటు నిల్వ నుండి తీసివేయండి")):"")+
 '<div class="sd-contact" id="foEffect"></div>'+
 check("counted",t("I checked the physical quantity, previous entries and reserved orders.","నిల్వ, మునుపటి నమోదులు, రిజర్వ్ చేసిన ఆర్డర్లు తనిఖీ చేశాను."),"required"),
 t("Save movement","నమోదు చేయండి"),(v,form)=>{
  if(v.deduct&&!confirm(get("foEffect").textContent))return;
  save("record",{...v,...batchKeys(b),id:identity,counted:!!v.counted,deduct:!!v.deduct},form);
 });
 const review=()=>{
  const skip=["used","customer_return"].includes(f.reason.value),deduct=tracked&&!skip;
  if(tracked){
   if(!deduct)f.deduct.checked=false;
   f.deduct.disabled=!deduct;f.deduct.parentElement.hidden=!deduct;
  }
  f.note.required=f.reason.value==="other";
  const change=deduct&&f.deduct.checked;
  f.quantity.max=change?Math.min(b.left_qty,b.free_packs):b.left_qty;
  get("foEffect").textContent=change?t("Free packs","అందుబాటు ప్యాకెట్లు")+" · "+b.free_packs+" → "+(b.free_packs-Number(f.quantity.value)):
   t("Record only. Available stock will stay unchanged.","నమోదు మాత్రమే. నిల్వ మారదు.");
 };
 for(const el of [f.quantity,f.reason,f.deduct])if(el)el.oninput=review;
 review();
}
function correct(e){
 const b=find(batches,e.batch_id);
 const can=e.stock_taken>0&&b.free_packs!=null&&b.expires_on>todayIndia()&&e.expires_on>todayIndia()&&e.reason!=="expired";
 modal(t("Correct entry","నమోదు సవరణ"),empty(esc(batchText(b))+" · "+reasons()[e.reason]+" · "+Number(e.quantity))+
 field("reason",t("Reason for voiding","రద్దు కారణం"),"","required minlength=2 maxlength=240")+
 hint(t("The original stays in history. Removed packs stay off sale unless explicitly restored. Do not deduct them again.","మొదటి నమోదు చరిత్రలో ఉంటుంది. తిరిగి చేర్చకపోతే నిల్వ మారదు. మళ్లీ తీసివేయవద్దు."))+
 (can?check("restore",t("I verified these packs are safe to sell. Restore","తనిఖీ చేసి తిరిగి చేర్చండి")+" "+e.stock_taken):""),
 t("Void entry","రద్దు చేయండి"),(v,form)=>save("void",{...batchKeys(b),id:e.id,reason:v.reason,restore:!!v.restore,counted:!!v.restore},form));
}

function publish(b){
 const today=todayIndia();
 modal(t("Publish a batch label","QR లేబుల్ ప్రచురణ"),
 empty(esc(batchText(b))+" · "+t("Expiry","గడువు")+" "+day(b.expires_on))+
 field("origin",t("Public origin · farm or village","మూలం · ఫారం లేదా ఊరు"),"","required minlength=2 maxlength=160")+
 field("packed_on",t("Packed on","ప్యాక్ చేసిన తేదీ"),"",'required max="'+today+'"',"date")+
 hint(t("Use only public details. Anyone with the code can see this item, unit, batch, origin and both dates. Do not enter private addresses or unverified claims.","QR ఉన్నవారికి ఈ వస్తువు, కొలత, బ్యాచ్, మూలం, తేదీలు కనిపిస్తాయి. వ్యక్తిగత వివరాలు రాయవద్దు."))+
 check("approved",t("I verified these details and approve publication.","వివరాలు పరిశీలించి ప్రచురణకు ఆమోదిస్తున్నాను."),"required"),
 t("Publish QR","QR ప్రచురించు"),(v,form)=>save("publish",{...v,id:b.id,batch_revision:b.revision,approved:!!v.approved},form));
}
async function showLabel(b){
 const l=labels.find(x=>x.batch_id===b.id),stamp=version;
 const url=new URL("batch.html",location.href);url.hash=l.token;
 try{
  const {default:qrcode}=await import("./assets/vendor/qrcode-generator-2.0.4.js");
  if(!active||stamp!==version||get("foDialog").open)return;
  const code=qrcode(0,"M");code.addData(url.href);code.make();
  const qr=code.createSvgTag(6,24);
  modal(t("Batch label","బ్యాచ్ లేబుల్"),`<div id="foLabel"><b>Devi Krupa Organic Farms</b>${qr}
   <strong>${esc(batchText(b))}</strong><div>${esc(l.origin)}</div><span>${t("Packed","ప్యాకింగ్")} ${day(l.packed_on)}</span>
   <span>${t("Expiry","గడువు")} ${day(b.expires_on)}</span></div>
   <a href="${esc(url.href)}" target="_blank" rel="noopener">${t("Check customer view","కస్టమర్ పేజీ")}</a>
   ${hint(t("Check the hosting address before printing. A domain change requires reprinting labels or keeping this address available.","ముద్రణకు ముందు వెబ్ చిరునామా చూడండి. చిరునామా మారితే కొత్త లేబుల్ ముద్రించాలి."))}`,
   t("Print label","ముద్రించండి"),()=>window.print());
 }catch{status(t("Could not create the QR. Refresh to retry.","QR తయారు కాలేదు. రిఫ్రెష్ చేయండి."),true);}
}
function packaging(op,m){
 const id=m?.id||crypto.randomUUID(),move_id=crypto.randomUUID();
 const body=op==="material"?pair(field("name",t("Material","సామగ్రి"),"","required minlength=2 maxlength=100"),field("unit",t("Unit","కొలత"),"","required maxlength=40"))+
  select("variant_id",t("Related pack (optional)","సంబంధిత ప్యాక్"),option("",t("Any pack","ఏదైనా"))+packMenu())+
  hint(t("Starts at zero. Record receipts or an opening count after saving.","సున్నాతో మొదలు. సేవ్ చేసి వచ్చిన నిల్వ నమోదు చేయండి.")):empty(esc(m.name)+" · "+m.balance+" "+esc(m.unit));
 const f=modal(op==="material"?t("Add packaging","ప్యాకేజింగ్ చేర్చు"):t("Packaging","ప్యాకేజింగ్"),body+
  (op==="movement"?pair(select("kind",t("Movement","మార్పు"),option("",t("Choose","ఎంచుకోండి"))+options(kinds()),"required"),count("quantity",t("Units","యూనిట్లు"),"",1))+note()+hint(t("Explain corrections in Notes. This only changes packaging stock.","సవరణ కారణం రాయండి. ప్యాకేజింగ్ నిల్వ మాత్రమే మారుతుంది.")):
   count("reorder_at",t("Alert at or below","హెచ్చరిక పరిమితి"),m?.reorder_at||0)),
  t("Save","సేవ్"),(v,form)=>save(op,{...v,id,move_id,item_revision:m?.revision},form));
 if(op==="movement")f.kind.onchange=()=>{f.note.required=f.kind.value.startsWith("adjust");};
}
function planner(id){
 const f=modal(t("Production plan","ఉత్పత్తి ప్రణాళిక"),empty(day(date))+
  select("variant_id",t("Product & pack","వస్తువు, ప్యాక్"),option("",t("Select pack","ఎంచుకోండి"))+packMenu(id),"required")+
  '<div class="sd-text" id="foDemand"></div>'+pair(count("planned",t("Target packs","లక్ష్యం")),count("prepared",t("Prepared packs","సిద్ధమైనవి")))+note(),
  t("Save plan","సేవ్"),(v,form)=>save("plan",{...v,plan_date:date,plan_revision:find(plans,v.variant_id)?.plan?.revision},form));
 if(date>todayIndia())f.prepared.readOnly=true;
 f.variant_id.onchange=()=>{
  const p=find(plans,f.variant_id.value);
  f.planned.value=p?.plan?.planned??p?.suggested??0;
  f.prepared.value=p?.plan?.prepared||0;f.note.value=p?.plan?.note||"";
  get("foDemand").textContent=t("Confirmed","నిర్ధారణ")+" "+(p?.committed||0)+" · "+t("Pending","పెండింగ్")+" "+(p?.pending||0)+
   (config.forecast_enabled?" · "+t("Estimate","అంచనా")+" "+(p?.suggested||0):"");
 };
 f.variant_id.onchange();
}
function navigate(key){
 tab=key;query=state=reason=from=to="";draw();
}
function act(op,id){
 if(busy||!active)return;
 if(op==="refresh")return refreshFarm();
 if(!config)return;
 const b=find(batches,id);
 switch(op){
  case "tab":return navigate(id);
  case "tab-batches":return navigate("batches");
  case "clear":return navigate(tab);
  case "export":try{download();}catch{status(t("Download failed. Try a smaller selection.","డౌన్‌లోడ్ విఫలమైంది. తక్కువ వివరాలు ఎంచుకోండి."),true);}return;
  case "cancel":return get("foDialog").close();
  case "toggle":{
   const on=!config[id];
   if(!on&&!confirm(switches()[id]+" · "+t("Pause this feature? Records stay saved.","ఆపాలా? వివరాలు అలాగే ఉంటాయి.")))return;
   if(on&&id==="qr_enabled"&&labels.length&&!confirm(t("Previously published QR links will work again. Continue?","పాత QR లింకులు మళ్లీ పనిచేస్తాయి. కొనసాగించాలా?")))return;
   return id==="enabled"?save("control",{enabled:on,alert_days:config.alert_days}):save("toggle",{feature:id,enabled:on});
  }
  case "days":return modal(t("Expiry warning","గడువు హెచ్చరిక"),field("alert_days",t("Days in advance (1–90)","ఎన్ని రోజుల ముందు (1–90)"),config.alert_days,"required min=1 max=90 step=1","number"),t("Save","సేవ్"),(v,f)=>save("control",{enabled:config.enabled,...v},f));
  case "add":return batchForm();
  case "edit":return batchForm(b);
  case "record":return movement(b);
  case "void":return correct(find(events,id));
  case "publish":return publish(b);
  case "qr":return showLabel(b);
  case "withdraw":if(confirm(t("Disable this QR permanently?","ఈ QR శాశ్వతంగా ఆపాలా?")))return save("withdraw",{id,batch_revision:b.revision});return;
  case "plan":return planner(id);
  case "movement":case "threshold":case "material":return packaging(op,find(materials,id));
 }
}
export function initFarm(){
 supabase.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT")reset();});
 get("tab-purchases").addEventListener("farm-receipt",refreshExpiryAlert);
 get("expiryOpen").onclick=()=>{
  if(!active||busy)return;
  tab="batches";state="review";query="";
  document.querySelector('[data-tab="farm"]').click();
  root().scrollIntoView({block:"start"});
 };
 root().addEventListener("click",e=>{
  const el=e.target.closest("[data-farm]");
  if(el)act(el.dataset.farm,el.dataset.key);
 });
 root().addEventListener("input",e=>{
  const el=e.target;if(!el.closest("#foFilters")||!config||el.name==="date")return;
  if(el.name==="search")query=el.value;
  if(el.name==="state")state=el.value;
  if(el.name==="reason")reason=el.value;
  if(el.name==="from")from=el.value;
  if(el.name==="to")to=el.value;
  renderRows();
 });
 root().addEventListener("change",e=>{
  const el=e.target;
  if(el.id==="foLanguage"){
   te=el.value==="te";try{localStorage.setItem("dko_farm_lang",el.value);}catch{}
   if(!busy){draw();void refreshExpiryAlert();}
  }else if(el.name==="date"&&el.closest("#foFilters")){
   if(!el.value||!el.reportValidity()){el.value=date;return;}
   date=el.value;void refreshFarm();
  }
 });
}

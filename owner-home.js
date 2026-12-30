import {supabase,esc,fetchCatalog,validUpload} from "./farm-core.js";
import {groupedSections,expandGroups,changePosition,publishedCover} from "./shop-layout.js?v=20261229j";
import {villagePhoto} from "./village-photos.js?v=20261230d";
import {villageArt} from "./farm-art.js";

const root=document.getElementById("tab-homepage"),el=id=>document.getElementById(id);
let version=0,dirty=false,busy=false,catalog,stored,sections,cover,upload=null,localUrl="",selected,language="en",fileAttempt=0;
const product=id=>catalog.products.find(p=>p.id===id);
const button=(cmd,label,more="",active=true)=>`<button type="button" class="button secondary" data-home="${cmd}" ${more} ${active?"":"disabled"}>${esc(label)}</button>`;
const names=p=>language==="te"?(p.name_te||p.name_en):p.name_en;
function clearFile(){
 if(localUrl)URL.revokeObjectURL(localUrl);
 localUrl="";upload=null;fileAttempt++;
}
function discard(){
 version++;clearFile();root.replaceChildren();busy=dirty=false;catalog=stored=sections=null;
}
supabase.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT")discard();});
function note(text,bad=false){
 const n=el("homeStatus");if(!n)return;n.textContent=text;n.className=bad?"error":"muted";
}
function mark(){
 dirty=true;el("homePreview").hidden=true;el("homeSave").disabled=false;
 note("Draft changes. Preview or save when ready.");
}
function moveControls(i,n,scope,title){
 const unit=scope==="category"?"category":"product";
 return `<div class="hm-move">${button("up","↑",`data-scope="${scope}" data-index="${i}" aria-label="Move ${esc(title)} up"`,i>0)}
 <select aria-label="Position of ${unit} ${esc(title)}" data-position="${scope}" data-index="${i}">${Array.from({length:n},(_,k)=>`<option value="${k+1}" ${i===k?"selected":""}>${k+1}</option>`).join("")}</select>
 ${button("down","↓",`data-scope="${scope}" data-index="${i}" aria-label="Move ${esc(title)} down"`,i<n-1)}</div>`;
}
function orderEditor(){
 el("homeOrder").innerHTML=sections.map((s,i)=>`<div class="hm-row ${s.hidden?"hm-off":""}">
  <button type="button" class="hm-category" data-home="edit" data-id="${s.id}" aria-pressed="${s.id===selected}">${esc(s.en)} <small>${s.items.length} · ${s.hidden?"Hidden":s.hiddenParts?.length?"Partly hidden":"Shown"}</small></button>
  ${moveControls(i,sections.length,"category",s.en)}
  <label class="hm-tick"><input type="checkbox" data-visible="${s.id}" ${s.hidden?"":"checked"}> Show</label>
 </div>`).join("");
}
function thumb(p){
 const url=/^https:\/\/[^<>"']+$/i.test(p.image_url||"")?p.image_url:villagePhoto(p.name_en)||villageArt(p.name_en);
 return `<img width="50" height="50" loading="lazy" src="${esc(url)}" alt="">`;
}
function detailEditor(){
 const s=sections.find(s=>s.id===selected);if(!s)return;
 el("homeDetail").innerHTML=`<h3>Category details</h3>
 <label class="field">English name<input required maxlength="80" id="homeEn" value="${esc(s.en)}"></label>
 <label class="field">తెలుగు పేరు<input lang="te" required maxlength="80" id="homeTe" value="${esc(s.te)}"></label>
 <p class="muted">Set the order for all products. Inactive products stay off the homepage.</p>
 ${s.items.map((id,i)=>{const p=product(id);return `<div class="hm-row">${thumb(p)}<b>${esc(p.name_en)}${p.active?"":" · inactive"}</b>${moveControls(i,s.items.length,"product",p.name_en)}</div>`;}).join("")||"<p>No products in this category.</p>"}`;
}
function coverEditor(){
 const src=localUrl||publishedCover(supabase,cover);
 el("homeBanner").innerHTML=src?`<img src="${esc(src)}" alt="Homepage cover preview">`:"Plain green background";
}
function preview(){
 if(!valid())return;
 const area=el("homePreview"),src=localUrl||publishedCover(supabase,cover);
 const label=s=>esc(s[language]);
 const shown=sections.filter(s=>!s.hidden&&s.items.some(id=>product(id).active));
 area.hidden=false;
 area.innerHTML=`<div class="hm-row"><h3>Homepage preview</h3>${button("language",language==="en"?"తెలుగు":"English")}${button("close","Close")}</div>
 <div class="hm-preview-cover">${src?`<img src="${esc(src)}" alt="">`:""}<b>Devi Krupa Organic Farms</b></div>
 <div class="hm-strip">${shown.map(s=>`<span>${label(s)}</span>`).join("")}</div>
 ${shown.map(s=>`<h3>${label(s)}</h3><div class="hm-strip">${s.items.map(product).filter(p=>p.active&&!s.hiddenParts?.includes(p.category_id))
  .map(p=>`<figure>${thumb(p)}<figcaption>${esc(names(p))}</figcaption></figure>`).join("")}</div>`).join("")||"<p>All categories will be hidden.</p>"}`;
 area.scrollIntoView({block:"start"});
}
function valid(){
 const missing=sections.find(s=>!s.en.trim()||!s.te.trim());
 if(!missing)return true;
 selected=missing.id;orderEditor();detailEditor();note("Enter a name in both languages.",true);
 el(missing.en.trim()?"homeTe":"homeEn").focus();return false;
}
async function selectFile(input){
 const file=input.files?.[0];if(!file)return;
 const ticket=++fileAttempt;
 el("homeSave").disabled=true;
 try{
  validUpload(file,["image/jpeg","image/png","image/webp"]);
  const probe=new Image(),url=URL.createObjectURL(file);
  try{probe.src=url;await probe.decode();if(!probe.naturalWidth)throw Error();}finally{URL.revokeObjectURL(url);}
  if(fileAttempt!==ticket)return;
  clearFile();upload=file;localUrl=URL.createObjectURL(file);coverEditor();mark();
 }catch{
  if(ticket===fileAttempt){note("Choose a readable JPG, PNG or WebP image up to 5 MB.",true);el("homeSave").disabled=!dirty;}
 }finally{input.value="";}
}
async function publish(){
 if(!dirty||busy||!valid())return;
 const missing=sections.filter(s=>s.hidden&&!stored.hidden_ids.includes(s.id));
 if(missing.length&&!confirm("Hide "+missing.map(s=>s.en).join(", ")+" from new selections and bundles? Existing orders and paid deliveries will stay in place."))return;
 const stamp=version;
 busy=true;el("homeDraft").disabled=true;note("Saving homepage…");
 let next=cover;
 try{
  if(upload){
   const suffix={"image/jpeg":"jpg","image/webp":"webp","image/png":"png"}[upload.type];
   next=crypto.randomUUID()+"."+suffix;
   const u=await supabase.storage.from("homepage-covers").upload(next,upload,{contentType:upload.type,upsert:false,cacheControl:"3600"});
   if(u.error)throw Error("Cover upload failed. Check your connection and try again.");
  }
  if(stamp!==version)return;
  const body={sections:expandGroups(sections,catalog),cover:next,lists_enabled:el("homeLists").checked,reminders_enabled:el("homeReminders").checked};
  const {data,error}=await supabase.rpc("save_home",{p_revision:stored.revision,p_data:body});
  if(stamp!==version)return;
  if(error||!data){
   if(upload&&error?.code==="P0001")await supabase.storage.from("homepage-covers").remove([next]).catch(()=>{});
   throw Error("Unable to confirm changes. Reload saved settings before retrying.");
  }
  const old=stored.cover;
  clearFile();cover=next;stored={...body,revision:data,hidden_ids:body.sections.filter(s=>s.hidden).map(s=>s.id)};
  dirty=false;coverEditor();el("homeSave").disabled=true;note("Homepage saved. Refresh the shop to see your changes.");
  if(old!==next&&/^[a-f0-9-]{36}[.](webp|jpg|png)$/.test(old)){
   try{const r=await supabase.storage.from("homepage-covers").remove([old]);if(r.error)throw r.error;}
   catch{if(version===stamp)note("Homepage saved. The old cover may still be accessible at its previous URL.",true);}
  }
 }catch(e){if(stamp===version)note(e.message||"Save failed. Reload and check the homepage.",true);}
 finally{if(stamp===version){busy=false;el("homeDraft").disabled=false;}}
}
function move(scope,index,delta){
 const rows=scope==="category"?sections:sections.find(s=>s.id===selected).items;
 changePosition(rows,index,delta);mark();
 if(scope==="category")orderEditor();else detailEditor();
 root.querySelector(`[data-position="${scope}"][data-index="${index+delta}"]`)?.focus();
}
function paint(){
 root.innerHTML=`<fieldset id="homeDraft">
 <div class="hm-bar"><div class="hm-row"><h2>Homepage</h2>${button("reload","Reload") }${button("preview","Preview")}<button class="button" id="homeSave" type="button" data-home="publish" disabled>Save homepage</button></div>
 <div role="status" id="homeStatus">Changes stay private until you save.</div></div>
 <div class="hm-row"><p>Small card beside the farm video</p>${button("highlight","Milk test &amp; daily image")}</div>
 <div id="homePreview" class="card" hidden></div>
 <div class="hm-columns"><section class="card"><h3>Cover image</h3><div id="homeBanner"></div>
 <label class="field">Replace cover · JPG, PNG or WebP up to 5 MB<input type="file" id="homeUpload" accept="image/jpeg,image/png,image/webp"></label>
 <div class="actions">${button("default","Village cover")}${button("none","Remove cover")}</div></section>
 <section class="card"><h3>Customer tools</h3>
 <label class="hm-tick"><input type="checkbox" id="homeLists" ${stored.lists_enabled?"checked":""}> Smart grocery lists</label>
 <p>Customers can save pack quantities and see suggestions from their repeated purchases.</p>
 <label class="hm-tick"><input type="checkbox" id="homeReminders" ${stored.reminders_enabled?"checked":""}> Refill reminders</label>
 <p>Customers choose the interval for each pack. Reminders appear in the shop and account when signed in. Pausing keeps preferences. No automatic orders.</p></section></div>
 <section class="card"><div class="hm-row"><h3>Categories &amp; product order</h3>${button("reset","Reset layout")}</div>
 <p>Choose a category name to edit its products. Change positions with the arrows or number. Turning off Show also hides affected combos and family bundles from new orders.</p>
 <div class="hm-columns"><div id="homeOrder"></div><div id="homeDetail"></div></div></section>
 </fieldset>`;
 coverEditor();orderEditor();detailEditor();
}
export async function openHomeEditor(force=false){
 if(busy||(!force&&dirty))return;
 discard();const stamp=version;root.textContent="Loading homepage…";
 try{
  const [c,h]=await Promise.all([fetchCatalog(),supabase.from("home_controls").select("*").eq("id",1).single()]);
  if(stamp!==version)return;
  if(h.error||!h.data)throw Error();
  stored=h.data;catalog=c;sections=groupedSections(c,stored);cover=stored.cover;selected=sections[0]?.id;paint();
 }catch{if(stamp===version)root.innerHTML=`<p role="alert">Could not load the homepage settings.</p>${button("reload","Retry")}`;}
}
root.addEventListener("click",e=>{
 const b=e.target.closest("[data-home]");if(!b||busy)return;
 const cmd=b.dataset.home;
 if(cmd==="highlight"){el("openHighlight").click();return}
 if(cmd==="reload"){if(!dirty||confirm("Discard this draft and reload?"))void openHomeEditor(true);return;}
 if(!sections)return;
 if(cmd==="edit"){selected=Number(b.dataset.id);orderEditor();detailEditor();el("homeEn").focus();}
 if(cmd==="up"||cmd==="down")move(b.dataset.scope,Number(b.dataset.index),cmd==="up"?-1:1);
 if(cmd==="default"||cmd==="none"){clearFile();cover=cmd;coverEditor();mark();}
 if(cmd==="preview")preview();
 if(cmd==="close")el("homePreview").hidden=true;
 if(cmd==="language"){language=language==="en"?"te":"en";preview();}
 if(cmd==="publish")void publish();
 if(cmd==="reset"&&confirm("Restore the original order, names, visibility and village cover in this draft? Customer switches are unchanged.")){
  clearFile();cover="default";sections=groupedSections(catalog);orderEditor();detailEditor();coverEditor();mark();
 }
});
root.addEventListener("input",e=>{
 if(!["homeEn","homeTe"].includes(e.target.id))return;
 sections.find(s=>s.id===selected)[e.target.id==="homeTe"?"te":"en"]=e.target.value;
 mark();orderEditor();
});
root.addEventListener("change",e=>{
 const b=e.target;
 if(b.id==="homeUpload")void selectFile(b);
 if(b.dataset.position)move(b.dataset.position,Number(b.dataset.index),Number(b.value)-1-Number(b.dataset.index));
 if(b.dataset.visible){
  const group=sections.find(s=>s.id===Number(b.dataset.visible));group.hidden=!b.checked;group.hiddenParts=[];
  mark();orderEditor();
 }
 if(["homeLists","homeReminders"].includes(b.id))mark();
});

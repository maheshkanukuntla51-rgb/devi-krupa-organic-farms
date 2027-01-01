import {openHomeEditor} from "./owner-home.js?v=20261230g";
import {initFarm,startFarm,refreshFarm} from "./owner-farm.js?v=20261229h";
import {initPurchases,refreshPurchases} from "./owner-purchases.js?v=20261229h";
import {initSuppliers,refreshSuppliers} from "./owner-suppliers.js?v=20261229g";
import {initBottles,refreshBottles} from "./owner-bottles.js?v=20261229b";
import {initFamily,refreshFamily} from "./owner-family.js?v=20261230d";
import {indianMobile,supportLink} from "./whatsapp.js?v=20261228p";
import {startCare} from "./care.js?v=20261229m";
import {startSupport,refreshSupport,openCareTicket} from "./support.js?v=20261229m";
import {initReviews,refreshReviews} from "./owner-reviews.js?v=20261228h";
import {initCombos,refreshCombos} from "./owner-combos.js?v=20261230h";
import {initAdvancedRewards,refreshAdvancedRewards} from "./owner-advanced-rewards.js?v=20261228j";
import {initDocuments,refreshDocuments,refreshDocumentAlert} from "./owner-documents.js?v=20261229a";
import {initCharges,refreshCharges} from "./owner-charges.js?v=20261228c";
import {initControls,refreshControls} from "./owner-controls.js?v=20270102a";
import {startDesk} from "./team-desk.js?v=20261231e";
import {mountStaffAccess,watchPortalSession} from "./staff-access.js?v=20261231security";
import {ownerAccess,needsCode} from "./account-security.js?v=20261231security";
import {reports} from "./owner-books.js?v=20261229p";
import {orderLinks} from "./billing.js?v=20261228c";
import {cashDue} from "./dispatch.js?v=20261227k";
import {refreshDispatch} from "./owner-dispatch.js?v=20261227k";
import {mountAreaDesk} from "./area-desk.js?v=20270102a";
import {initRewards,loadRewards} from "./owner-rewards.js?v=20261228k";
import {initDeliveryRules,fillDeliveryRules,syncQuickFee} from "./owner-delivery.js?v=20261228c";
import {supabase,$,esc,requireRole,fetchCatalog,readSettings,message,err,validUpload,fileExt,downloadPrivate,registerLogout,setBusy,money,todayIndia,readableDate} from "./farm-core.js";
import {initTeam,refreshTeam} from "./owner-staff.js?v=20261231a";
import {villagePhoto,checkProductText,packagingNames,photoFor,setPackaging} from "./village-photos.js?v=20261230d";
import {isStoreHost} from "./store-host.js";
import {initLaunch,refreshLaunch,updateStoreStatus} from "./owner-launch.js?v=20270102a";
import {loadPaymentSettings,initPaymentSettings} from "./owner-payments.js?v=20261230f";
import {plans} from "./plan-billing.js";
let planMap=new Map();
let catalog={categories:[],products:[],variants:[]},selected=null,settings=null,regRows=[],visibleRegRows=[],regInterestMap=new Map(),profiles=[],orders=[],drivers=[],vehicles=[];
const S=id=>document.getElementById(id),val=id=>S(id)?.value?.trim()||"";
function resetAlert(){const a=S("message");a.className="hide";a.textContent="";}
function renderMetrics(a,b,c,d){S("metrics").innerHTML=[["Customers",a],["Registrations",b],["Orders",c],["Verified payments",money(d)]].map(x=>'<div class="stat"><span>'+x[0]+'</span><b>'+esc(x[1])+'</b></div>').join("");}
async function metrics(){const [a,b,c,d]=await Promise.all([supabase.from("profiles").select("id",{count:"exact",head:true}),supabase.from("registrations").select("id",{count:"exact",head:true}),supabase.from("orders").select("id",{count:"exact",head:true}),supabase.from("payments").select("amount").eq("status","verified")]);renderMetrics(a.count||0,b.count||0,c.count||0,(d.data||[]).reduce((sum,p)=>sum+Number(p.amount),0));}

function filteredProducts(){
 const search=val("productSearchOwner").toLowerCase();
 const visibility=val("productVisibility")||"all";
 return catalog.products.filter(p=>
  (visibility==="all"||(visibility==="active"?p.active:!p.active))&&
  (!search||(p.name_en+" "+(p.name_te||"")+" "+(p.description||"")).toLowerCase().includes(search))
 );
}
function renderProductList(){
 const c=S("productList"),visible=filteredProducts();
 S("productCountOwner").textContent=visible.length+" of "+catalog.products.length+" products shown";
 c.innerHTML=visible.map(p=>{
  const vs=catalog.variants.filter(v=>v.product_id===p.id);
  const priced=vs.filter(v=>v.price!==null).length;
  return '<div class="item"><span><b>'+esc(p.name_en)+'</b><br><small class="muted">'+
   (p.active?"Visible":"Hidden")+' · '+vs.length+' sizes · '+priced+' priced'+
   (p.requires_preferred_date?" · Preferred date required":"")+
   (p.image_url?" · Photo uploaded":" · Illustration")+
   '</small></span><button type="button" class="button secondary" data-edit="'+esc(p.id)+'">Edit</button></div>';
 }).join("")||'<p class="muted">No products match this filter.</p>';
 c.querySelectorAll("[data-edit]").forEach(x=>x.addEventListener("click",()=>editProduct(x.dataset.edit,true)));
}
function previewProductPhoto(url,alt){
 const slot=S("currentImage");
 slot.replaceChildren();
 const selectedProduct=catalog.products.find(p=>p.id===selected);
 const isIllustrative=!url;
 url=url||villagePhoto(selectedProduct?.name_en);
 if(!url){
  slot.textContent="No uploaded product photo. The public catalogue uses illustrative artwork for this product.";
  return;
 }
 const img=document.createElement("img");
 img.className="photo";
 img.style.cssText="width:180px;height:150px;object-fit:contain;background:#f4f7f1";
 img.src=url;
 img.alt=isIllustrative?(selectedProduct?.name_en||"Product")+" illustrative village photo":alt||"Current product photo";
 img.onerror=()=>{img.remove();slot.textContent="Photo could not be loaded. Replace or remove it below.";};
 slot.append(img);
 if(isIllustrative){const caption=document.createElement("p");caption.className="muted sm";caption.textContent="Current village-style illustration. Upload your actual product photo to replace it.";slot.append(caption);}
}
function editProduct(id,scrollToEditor=false){
 selected=id||null;
 const p=catalog.products.find(x=>x.id===id)||null;
 S("productTitle").textContent=p?"Edit product: "+p.name_en:"Add product";
 S("cat").innerHTML=catalog.categories.map(c=>'<option value="'+c.id+'">'+esc(c.name_en)+'</option>').join("");
 S("cat").value=p?.category_id||catalog.categories[0]?.id||"";
 S("nameEn").value=p?.name_en||"";
 S("nameTe").value=p?.name_te||"";
 S("description").value=p?.description||"";
 S("active").checked=p?.active??true;
 S("available").checked=p?.availability??false;
 S("requiresPreferredDate").checked=!!p?.requires_preferred_date;
 S("photo").value="";
 S("removePhoto").checked=false;
 S("removePhoto").disabled=!p?.image_url;
 S("newSize").value="";S("newPrice").value="";S("newAvailable").checked=false;
 S("deactivate").classList.toggle("hide",!p);
 previewProductPhoto(p?.image_url||null,p?.name_en+" photo");
 const variants=catalog.variants.filter(v=>v.product_id===id);
 S("variantEditor").innerHTML=variants.length?variants.map(v=>
  '<div class="item owner-variant-row" data-variant-id="'+esc(v.id)+'">'+
  '<label class="field">Pack size<input data-size type="text" required maxlength="80" value="'+esc(v.size)+'"></label>'+
  '<label class="field">Price (₹)<input type="number" step=".01" min="0" placeholder="Not priced" value="'+esc(v.price??"")+'" data-price></label>'+
  '<label class="field"><span>Show to customers (priced packs only)</span><input type="checkbox" '+(v.available?"checked":"")+' data-availability></label>'+
  '</div>').join(""):'<p class="muted">Add at least one size below to create the product.</p>';
 if(scrollToEditor)S("productForm").scrollIntoView({behavior:"smooth",block:"start"});
}

let harvestRow=null,harvestDay="",harvestBusy=false,harvestPicks=new Set(),harvestProducts=[];
function harvestCount(){
 const ready=harvestProducts.filter(p=>p.ready&&harvestPicks.has(p.id)).length;
 S("harvestCount").textContent=harvestPicks.size+" of 24 selected · "+ready+" currently available. Only available items with a priced pack and stock are featured.";
}
function harvestChoices(){
 const term=S("harvestSearch").value.trim().toLowerCase();
 const items=harvestProducts.filter(p=>p.title.toLowerCase().includes(term));
 S("harvestChoices").innerHTML=items.map(p=>'<label style="display:flex;align-items:center;gap:10px;min-height:46px;cursor:pointer"><input type="checkbox" style="width:20px;flex-shrink:0" value="'+esc(p.id)+'" '+(harvestPicks.has(p.id)?'checked':'')+'><span>'+esc(p.title)+(p.ready?'':' · unavailable')+'</span></label>').join("")||"No matching products.";
 harvestCount();
}
async function refreshHarvest(){
 if(harvestBusy)return;
 harvestBusy=true;harvestRow=null;S("harvestFields").disabled=true;S("harvestStatus").textContent="Checking today's catalogue…";
 try{
  const [row,c,stock]=await Promise.all([supabase.from("daily_harvest").select("*").eq("id",1).single(),fetchCatalog(),supabase.rpc("catalogue_stock")]);
  if(row.error||!row.data||stock.error||!stock.data)throw Error("Could not verify the harvest or stock. Refresh to retry.");
  harvestDay=todayIndia();harvestRow=row.data;
  const same=harvestRow.harvest_day===harvestDay;
  harvestProducts=c.products.filter(p=>p.active).map(p=>({id:String(p.id),title:[p.name_en,p.name_te].filter(Boolean).join(" · "),
   ready:p.availability&&(!p.requires_preferred_date||c.dates.some(d=>d.product_id===p.id&&d.available_on>=harvestDay))&&
    c.variants.some(v=>v.product_id===p.id&&v.price>0&&v.available&&(stock.data[v.id]??1)>0)}));
  harvestPicks=new Set(harvestProducts.filter(p=>same&&harvestRow.product_ids.includes(p.id)).map(p=>p.id));
  S("harvestSearch").value="";S("harvestVisible").checked=same&&harvestRow.enabled;
  harvestChoices();
  S("harvestStatus").textContent=harvestDay+" IST · "+(S("harvestVisible").checked?"Harvest display enabled":"Harvest hidden");
 }catch(e){S("harvestStatus").textContent=err(e);harvestRow=null;}
 finally{harvestBusy=false;S("harvestFields").disabled=!harvestRow;}
}
function initHarvest(){
 S("harvestReload").onclick=refreshHarvest;
 S("harvestSearch").oninput=harvestChoices;
 S("harvestClear").onclick=()=>{harvestPicks.clear();S("harvestVisible").checked=false;harvestChoices();};
 S("harvestChoices").onchange=e=>{
  if(e.target.checked){
   if(harvestPicks.size===24){e.target.checked=false;S("harvestCount").textContent="Choose at most 24 products.";return;}
   harvestPicks.add(e.target.value);
  }else harvestPicks.delete(e.target.value);
  harvestCount();
 };
 S("harvestForm").onsubmit=async e=>{
  e.preventDefault();if(!harvestRow||harvestBusy)return;
  const enabled=S("harvestVisible").checked,out=S("harvestStatus");
  if(enabled&&!harvestPicks.size){S("harvestCount").textContent="Choose a product or turn off the display.";return;}
  harvestBusy=true;S("harvestFields").disabled=true;
  try{
   if(harvestDay!==todayIndia())throw Error("Refresh and check the new date before saving.");
   const result=await supabase.from("daily_harvest").update({harvest_day:harvestDay,product_ids:[...harvestPicks],enabled}).eq("id",1)
    .eq("revision",harvestRow.revision).select("*").maybeSingle();
   if(result.error||!result.data)throw Error("Save could not be confirmed. Refresh and check today's selection.");
   harvestRow=result.data;out.textContent=harvestDay+" IST · "+(enabled?"Saved. Available products appear until midnight.":"Saved. Today's harvest is hidden.");
  }catch(ex){out.textContent=err(ex);harvestRow=null;}
  finally{harvestBusy=false;S("harvestFields").disabled=!harvestRow;out.scrollIntoView({block:"nearest"});}
 };
}

async function loadCatalog(){
 catalog=await fetchCatalog();
 renderProductList();
 editProduct(selected&&catalog.products.some(p=>p.id===selected)?selected:(catalog.products[0]?.id||null));
}
function numberOrNull(raw,label){
 if(raw==="")return null;
 const price=Number(raw);
 if(!Number.isFinite(price)||price<0||Math.abs(price*100-Math.round(price*100))>1e-7)
  throw Error(label+" must be a non-negative amount with at most two decimal places.");
 return price;
}
async function saveProduct(e){
 e.preventDefault();
 const btn=S("saveProduct");
 setBusy(btn,true);
 let uploadedPath=null;
 try{
  const current=catalog.products.find(x=>x.id===selected);
  const pendingFile=S("photo").files?.[0];
  if(pendingFile&&S("removePhoto").checked)throw Error("Choose either a new photo or Remove uploaded photo, not both.");
  const en=val("nameEn");
  if(!en)throw Error("Enter an English product name.");
  const payload={
   category_id:Number(val("cat")),name_en:en,name_te:val("nameTe"),
   description:val("description")||null,
   image_url:S("removePhoto").checked?null:current?.image_url||null,
   active:S("active").checked,
   availability:S("available").checked,
   requires_preferred_date:S("requiresPreferredDate").checked
  };
  const sizes=[...S("variantEditor").querySelectorAll("[data-variant-id]")].map(row=>{
   const name=row.querySelector("[data-size]").value.trim(),
    price=numberOrNull(row.querySelector("[data-price]").value,"Size price");
   if(!name)throw Error("Pack size cannot be empty.");
   return {id:row.dataset.variantId,size:name,price,
    available:price>0&&row.querySelector("[data-availability]").checked};
  });
  const newSize=val("newSize"),newPrice=numberOrNull(val("newPrice"),"New size price");
  if(!selected&&!newSize)throw Error("Choose a size for your new product.");
  if(!newSize&&newPrice!==null)throw Error("Enter a new size for the new price.");
  const allNames=[...sizes.map(x=>x.size.toLowerCase()),...(newSize?[newSize.toLowerCase()]:[])];
  checkProductText(en,payload.name_te,payload.description,...allNames);
  if(new Set(allNames).size!==allNames.length)throw Error("Each pack size must have a unique name.");
  if(pendingFile){
   validUpload(pendingFile,["image/jpeg","image/png","image/webp"]);
   uploadedPath=crypto.randomUUID()+"."+fileExt(pendingFile);
   const uploaded=await supabase.storage.from("product-images").upload(uploadedPath,pendingFile,
     {contentType:pendingFile.type,upsert:false});
   if(uploaded.error)throw uploaded.error;
   const url=supabase.storage.from("product-images").getPublicUrl(uploadedPath).data.publicUrl;
   if(!url)throw Error("The uploaded photo link could not be created.");
   payload.image_url=url;
  }
  // The database saves product metadata, edited sizes and a new size together or rolls back all changes.
  const response=await supabase.rpc("save_owner_catalog_product",{
   p_product_id:selected,p_product:payload,p_sizes:sizes,
   p_new_size:newSize||null,p_new_price:newPrice,
   p_new_available:newPrice>0&&S("newAvailable").checked
  });
  if(response.error)throw response.error;
  uploadedPath=null;
  selected=response.data;
  await loadCatalog();
  message("Product and all sizes saved together.");
 }catch(e){
  if(uploadedPath){
   const cleanup=await supabase.storage.from("product-images").remove([uploadedPath]);
   if(cleanup.error)console.warn("Unused product image needs manual cleanup",cleanup.error);
  }
  message("Product not saved: "+err(e),"error");
 }finally{setBusy(btn,false);}
}
async function deactivate(){if(!selected||!confirm("Hide this product from the public catalogue?"))return;const r=await supabase.from("products").update({active:false,availability:false}).eq("id",selected);if(r.error)message(err(r.error),"error");else{await loadCatalog();message("Product deactivated.");}}
function milkControls(s){
 const fields=S("extraMilkFields"),out=S("extraMilkStatus");
 if(typeof s.extra_milk_enabled!=="boolean"){fields.disabled=true;out.textContent="Extra milk settings unavailable. Refresh to retry.";return;}
 const ready=s.ordering_open&&s.one_time_requests_enabled;
 fields.disabled=false;
 S("extraMilkEnabled").checked=s.extra_milk_enabled;
 S("extraMilkLimit").value=s.extra_milk_limit;
 S("extraMilkNotice").value=s.extra_milk_notice_minutes;
 out.textContent=s.extra_milk_enabled?(ready?"Enabled for available packs and eligible slots on the production store.":"Enabled. Requests remain closed until one-time ordering opens."):"Extra milk requests are off.";
 S("extraMilkSettingsForm").onsubmit=async e=>{
  e.preventDefault();if(fields.disabled)return;
  const patch={extra_milk_enabled:S("extraMilkEnabled").checked,extra_milk_limit:S("extraMilkLimit").valueAsNumber,extra_milk_notice_minutes:S("extraMilkNotice").valueAsNumber};
  if(!confirm(patch.extra_milk_enabled?"Allow extra milk requests up to "+patch.extra_milk_limit+" packs per customer per day with "+patch.extra_milk_notice_minutes+" minutes’ notice?":"Pause extra milk requests? Existing orders will be preserved."))return;
  fields.disabled=true;
  try{
   const r=await supabase.from("settings").update(patch).eq("id",1)
    .eq("extra_milk_enabled",s.extra_milk_enabled).eq("extra_milk_limit",s.extra_milk_limit)
    .eq("extra_milk_notice_minutes",s.extra_milk_notice_minutes).select("extra_milk_enabled,extra_milk_limit,extra_milk_notice_minutes").maybeSingle();
   if(r.error||!r.data||Object.keys(patch).some(key=>r.data[key]!==patch[key]))throw Error("Settings changed");
   Object.assign(s,patch);milkControls(s);out.textContent="Saved. "+out.textContent;
  }catch{out.textContent="Save could not be confirmed. Refresh Owner Desk before trying again.";}
 };
}
function vacationControls(s){
 const button=S("allowResume"),status=S("resumeStatus");
 if(typeof s.vacation_resume_enabled!=="boolean"){
  button.disabled=true;status.textContent="Early-return settings could not be loaded.";return;
 }
 const was=s.vacation_resume_enabled;
 button.disabled=false;
 button.textContent=was?"Pause early returns":"Allow early returns";
 status.textContent=was?"Early returns enabled. Only verified future dates with enough credit can be restored.":"Early returns off. Vacation skips and existing credits remain available.";
 button.onclick=async()=>{
  if(!confirm(was?"Pause new early returns? Existing dates and credits stay unchanged.":"Allow customers to restore future skipped deliveries using available credit?"))return;
  button.disabled=true;
  try{
   const {data,error}=await supabase.from("settings").update({vacation_resume_enabled:!was}).eq("id",1).eq("vacation_resume_enabled",was).select("vacation_resume_enabled").maybeSingle();
   if(error||data?.vacation_resume_enabled!==!was)throw Error("Could not verify the saved setting.");
   s.vacation_resume_enabled=!was;
   vacationControls(s);
  }catch{status.textContent="Refresh Owner Desk to check the latest setting before trying again.";}
 };
}
function formSettings(s){milkControls(s);vacationControls(s);formMilkTest(s);S("tagline").value=s.tagline||"";S("phone").value=s.phone||"";S("businessEmail").value=s.email||"";S("target").value=s.registration_target||50;S("offerText").value=s.offer_text||"";updateStoreStatus(s.ordering_open);S("yearPrice").value=s.annual_price??"";S("monthDiscount").value=s.monthly_discount_pct??0;S("quarterDiscount").value=s.quarterly_discount_pct??0;S("registrationOpen").checked=!!s.registration_open;S("reconfirmationOpen").checked=!!s.launch_announced;}

const LOGO_BUCKET="product-images";
const LOGO_PREFIX="https://vtvephfhepofkqvvsjwz.supabase.co/storage/v1/object/public/product-images/branding/";
function ownedLogoPath(url){
 if(!url||!String(url).startsWith(LOGO_PREFIX))return null;
 try{const u=new URL(url);
  if(u.origin!=="https://vtvephfhepofkqvvsjwz.supabase.co"||u.search||u.hash)return null;
  const path=decodeURIComponent(u.pathname.slice(new URL(LOGO_PREFIX).pathname.length));
  if(!path||path.includes("/")||path.includes(".."))return null;
  return "branding/"+path;
 }catch(e){return null;}
}
function productLogoSettings(s){
 const button=S("productLogos"),enabled=s.product_logos_enabled;
 setPackaging(s);
 button.disabled=typeof enabled!=="boolean";
 button.textContent=button.disabled?"Photo setting unavailable":enabled?"Restore original photos":"Show packaging photos";
 const gallery=S("productLogoExamples");
 if(!gallery.childElementCount){
  gallery.innerHTML=packagingNames.map(key=>{
   const name=esc(key.replace(/\b\w/g,c=>c.toUpperCase()));
   return `<figure><figcaption>${name}</figcaption><div><img loading="lazy" alt="Original ${name}" src="${photoFor(key)}"><img loading="lazy" alt="Proposed ${name}" src="${photoFor(key,true)}"></div></figure>`;
  }).join("");
 }
 S("packMode").textContent=enabled?"Packaging photos are selected.":"Original photos are selected.";
}
S("productLogos").addEventListener("click",async()=>{
 const button=S("productLogos"),note=S("productLogoStatus"),current=settings?.product_logos_enabled;
 if(button.disabled||typeof current!=="boolean")return;
 if(!current&&!confirm("Show the reviewed packaging images to customers? Confirm that the labels and packaging match the products."))return;
 button.disabled=true;note.textContent="Saving…";
 try{
  const {data,error}=await supabase.from("settings").update({product_logos_enabled:!current})
   .eq("id",1).eq("product_logos_enabled",current).select("product_logos_enabled").maybeSingle();
  if(error||data?.product_logos_enabled!==!current)throw Error();
  settings.product_logos_enabled=data.product_logos_enabled;
  productLogoSettings(settings);
  note.textContent=(current?"Original photos restored.":"Packaging photos are visible.")+" Refresh the shop to see the change.";
 }catch{
  note.textContent="Could not confirm the change. Reload Site Settings before trying again.";
 }
});
function formLogo(s){
 productLogoSettings(s);
 const box=S("logoPreview");
 box.replaceChildren();
 const url=String(s.logo_url||"");
 if(url&&ownedLogoPath(url)){
  const img=document.createElement("img");img.src=url;img.alt="Current Devi Krupa logo";
  img.style.cssText="max-width:140px;max-height:100px;object-fit:contain;border-radius:9px";
  img.onerror=()=>{img.remove();box.append(document.createTextNode("Logo could not load. Upload a replacement."));};
  const label=document.createElement("span");label.textContent="Current logo on your website";
  box.append(img,label);
 }else{
  const img=new Image(90,90);img.src="./assets/install/icon-192.png";img.alt="Original Devi Krupa logo";
  box.append(img,document.createTextNode("Original Devi Krupa farm logo"));
 }
 S("logoFile").value="";
 S("resetLogo").disabled=!ownedLogoPath(url);
}
async function cleanupOwnedLogo(url){
 const path=ownedLogoPath(url);if(!path)return;
 const {error}=await supabase.storage.from(LOGO_BUCKET).remove([path]);
 if(error)console.warn("Old logo file was not removed",error);
}
async function saveLogo(e){
 e.preventDefault();
 const btn=S("saveLogo"),file=S("logoFile").files?.[0];
 setBusy(btn,true);let path=null;
 try{
  validUpload(file,["image/png","image/jpeg","image/webp"]);
  const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
  path="branding/"+crypto.randomUUID()+"."+ext;
  const uploaded=await supabase.storage.from(LOGO_BUCKET).upload(path,file,{contentType:file.type,cacheControl:"3600",upsert:false});
  if(uploaded.error)throw uploaded.error;
  const url=supabase.storage.from(LOGO_BUCKET).getPublicUrl(path).data?.publicUrl;
  if(!ownedLogoPath(url))throw Error("Could not verify the uploaded logo URL.");
  const old=settings?.logo_url||null;
  const changed=await supabase.from("settings").update({logo_url:url}).eq("id",1).select("id").single();
  if(changed.error)throw changed.error;
  path=null;
  settings=await readSettings();
  formLogo(settings);
  await cleanupOwnedLogo(old);
  message("Logo updated! Refresh the website to see your new brand image.");
 }catch(e){
  if(path)await supabase.storage.from(LOGO_BUCKET).remove([path]);
  message("Logo could not be saved: "+err(e),"error");
 }finally{setBusy(btn,false);}
}
async function resetLogo(){
 const old=settings?.logo_url;
 if(!old){message("The default logo is already in use.");return;}
 if(!confirm("Restore the original farm logo on the website?"))return;
 const btn=S("resetLogo");setBusy(btn,true);
 try{
  const changed=await supabase.from("settings").update({logo_url:null}).eq("id",1).select("id").single();
  if(changed.error)throw changed.error;
  settings=await readSettings();formLogo(settings);
  await cleanupOwnedLogo(old);
  message("Default Devi Krupa logo restored.");
 }catch(e){message(err(e),"error");}finally{setBusy(btn,false);S("resetLogo").disabled=!settings?.logo_url;}
}

const FARM_VIDEO_BUCKET="farm-videos";
const FARM_VIDEO_PREFIX="https://vtvephfhepofkqvvsjwz.supabase.co/storage/v1/object/public/farm-videos/";
function videoUrlValid(raw){
 try{
  const u=new URL(String(raw||""));
  if(u.protocol!=="https:"||u.username||u.password)return false;
  const host=u.hostname.toLowerCase(),segments=u.pathname.split("/").filter(Boolean);
  let id=null;
  if(host==="youtu.be"||host==="www.youtu.be")id=segments[0];
  else if(["youtube.com","www.youtube.com","m.youtube.com","youtube-nocookie.com","www.youtube-nocookie.com"].includes(host)){
   id=segments[0]==="watch"?u.searchParams.get("v"):["shorts","live","embed"].includes(segments[0])?segments[1]:null;
  }
  return (id&&/^[A-Za-z0-9_-]{11}$/.test(id))||/\.mp4$|\.webm$/i.test(u.pathname);
 }catch(e){return false;}
}
function ownedVideoPath(raw){
 if(!raw||!raw.startsWith(FARM_VIDEO_PREFIX))return null;
 try{
  const u=new URL(raw);
  if(u.origin!=="https://vtvephfhepofkqvvsjwz.supabase.co")return null;
  const suffix=decodeURIComponent(u.pathname.slice(new URL(FARM_VIDEO_PREFIX).pathname.length));
  return suffix&&!suffix.includes("..")&&!suffix.startsWith("/")?suffix:null;
 }catch(e){return null;}
}
async function maybeRemovePreviousVideo(previous,next){
 if(!previous||previous===next)return;
 const path=ownedVideoPath(previous);
 if(!path)return;
 const {error}=await supabase.storage.from(FARM_VIDEO_BUCKET).remove([path]);
 if(error)console.warn("Old uploaded video could not be removed",error);
}
function formVideo(s){
 const url=s.daily_video_url||"";
 S("dailyVideoTitle").value=s.daily_video_title||"Today at Our Farm";
 S("dailyVideoUrl").value=url;
 S("dailyVideoFile").value="";
 S("dailyVideoEnabled").checked=url?!!s.daily_video_enabled:true;
 const preview=S("dailyVideoPreview");
 preview.replaceChildren();
 if(url&&videoUrlValid(url)){
  const link=document.createElement("a");
  link.href=url;link.target="_blank";link.rel="noopener noreferrer";
  link.textContent="Open currently selected video";
  preview.append(link,document.createTextNode(s.daily_video_enabled?" · Showing on homepage":" · Hidden from homepage"));
  if(s.daily_video_updated_at){const date=new Date(s.daily_video_updated_at);if(!Number.isNaN(date.getTime()))preview.append(document.createTextNode(" · Updated "+date.toLocaleString("en-IN")));}
 }else{preview.textContent="No daily video selected yet.";}
}
async function saveDailyVideo(event){
 event.preventDefault();
 const b=S("saveDailyVideo");
 setBusy(b,true);
 let uploadedPath=null;
 try{
  const file=S("dailyVideoFile").files?.[0];
  let url=val("dailyVideoUrl");
  const oldUrl=settings?.daily_video_url||null;
  const title=val("dailyVideoTitle")||"Today at Our Farm";
  if(title.length>120)throw Error("Video heading must be 120 characters or shorter.");
  if(file){
   if(!["video/mp4","video/webm"].includes(file.type))throw Error("Use an MP4 or WebM video.");
   if(file.size<=0||file.size>25*1024*1024)throw Error("Video must be 25 MB or smaller. For larger videos, upload to YouTube and paste the link here.");
   uploadedPath=new Date().toISOString().slice(0,10)+"/"+crypto.randomUUID()+"."+(file.type==="video/mp4"?"mp4":"webm");
   const uploaded=await supabase.storage.from(FARM_VIDEO_BUCKET).upload(uploadedPath,file,{contentType:file.type,cacheControl:"3600",upsert:false});
   if(uploaded.error)throw uploaded.error;
   const publicUrl=supabase.storage.from(FARM_VIDEO_BUCKET).getPublicUrl(uploadedPath).data?.publicUrl;
   if(!publicUrl)throw Error("Video upload succeeded but the public link could not be created.");
   url=publicUrl;
  }
  if(url&&!videoUrlValid(url))throw Error("Use a valid YouTube video/Shorts URL or a public HTTPS MP4/WebM link.");
  if(S("dailyVideoEnabled").checked&&!url)throw Error("Upload a video or paste a YouTube link before turning on the player.");
  const payload={daily_video_url:url||null,daily_video_title:title,daily_video_enabled:!!(url&&S("dailyVideoEnabled").checked),daily_video_updated_at:new Date().toISOString()};
  const updated=await supabase.from("settings").update(payload).eq("id",1).select("id").single();
  if(updated.error)throw updated.error;
  settings=await readSettings();
  formVideo(settings);
  await maybeRemovePreviousVideo(oldUrl,url);
  message(payload.daily_video_enabled?"Daily video published! Refresh the homepage to watch it.":"Daily video saved and hidden from the homepage.");
 }catch(e){
  if(uploadedPath){
   const cleanup=await supabase.storage.from(FARM_VIDEO_BUCKET).remove([uploadedPath]);
   if(cleanup.error)console.warn("Unused uploaded video requires cleanup",cleanup.error);
  }
  message(err(e),"error");
 }finally{setBusy(b,false);}
}
async function removeDailyVideo(){
 if(!settings?.daily_video_url){message("No video is currently selected.");return;}
 if(!confirm("Remove the selected daily video from the homepage? An uploaded video file will also be deleted."))return;
 const btn=S("removeDailyVideo");
 setBusy(btn,true);
 try{
  const old=settings.daily_video_url;
  const changed=await supabase.from("settings").update({daily_video_url:null,daily_video_enabled:false,daily_video_title:"Today at Our Farm",daily_video_updated_at:null}).eq("id",1).select("id").single();
  if(changed.error)throw changed.error;
  settings=await readSettings();
  formVideo(settings);
  await maybeRemovePreviousVideo(old,null);
  message("Daily video removed from the website.");
 }catch(e){message(err(e),"error");}
 finally{setBusy(btn,false);}
}
// Save only the chat fields so a change here can never open orders or modify other settings.
function initWhatsAppSettings(initial){
 const form=S("whatsappForm"),fields=form.querySelector("fieldset"),input=S("whatsapp"),enabled=S("whatsappEnabled");
 const status=S("chatStatus"),test=S("chatTest");
 let saved=initial;
 function note(text,problem=false){status.className=problem?"error":"muted";status.textContent=text;}
 function preview(){
  const url=supportLink(input.value);
  test.classList.toggle("hide",!url);
  if(url)test.href=url;else test.removeAttribute("href");
  input.required=enabled.checked;
  const invalid=(enabled.checked||input.value.trim())&&!url;
  input.setCustomValidity(invalid?"Enter an Indian mobile number with 10 digits, optionally starting with +91.":"");
  return !invalid;
 }
 function fill(s){
  saved=s;
  if(typeof s?.whatsapp_enabled!=="boolean"){note("WhatsApp settings are unavailable. Reload the page to try again.",true);return;}
  input.value=s.whatsapp||"";enabled.checked=s.whatsapp_enabled;fields.disabled=false;preview();
  note(enabled.checked?"WhatsApp support is on.":"WhatsApp support is off.");
 }
 form.addEventListener("input",()=>note(preview()?"Unsaved changes. Save to update both customer pages.":input.validationMessage,!input.validity.valid));
 S("chatReload").onclick=async()=>{
  fields.disabled=true;
  try{fill(await readSettings());}
  catch{note("Could not reload. Check your connection and try again.",true);}
  finally{fields.disabled=false;}
 };
 form.addEventListener("submit",async e=>{
  e.preventDefault();
  if(fields.disabled||!preview()||!form.reportValidity())return;
  fields.disabled=true;note("Saving WhatsApp settings…");
  try{
   const contact=indianMobile(input.value)||null;
   const patch={whatsapp:input.value.trim()===(saved.whatsapp||"").trim()?saved.whatsapp:contact,whatsapp_enabled:enabled.checked};
   let request=supabase.from("settings").update(patch).eq("id",1).eq("whatsapp_enabled",saved.whatsapp_enabled);
   request=saved.whatsapp==null?request.is("whatsapp",null):request.eq("whatsapp",saved.whatsapp);
   const {data,error}=await request.select("whatsapp,whatsapp_enabled").maybeSingle();
   if(error)throw error;
   if(!data){note("Settings changed elsewhere or access was lost. Reload saved settings and review before saving.",true);return;}
   fill(data);
   note(data.whatsapp_enabled?"Saved. WhatsApp support is on.":"Saved. WhatsApp support is off.");
  }catch{note("Could not confirm the change. Reload saved settings before retrying.",true);}
  finally{fields.disabled=false;}
 });
 fill(initial);
}
async function saveSettings(e){e.preventDefault();const b=e.target.querySelector('button[type="submit"]');setBusy(b,true);try{const num=id=>val(id)===""?null:Number(val(id));
 const payload={tagline:val("tagline"),phone:val("phone")||null,email:val("businessEmail")||null,registration_target:Number(val("target")),offer_text:val("offerText")||null,annual_price:num("yearPrice"),monthly_discount_pct:num("monthDiscount"),quarterly_discount_pct:num("quarterDiscount"),registration_open:S("registrationOpen").checked,launch_announced:S("reconfirmationOpen").checked};const r=await supabase.from("settings").update(payload).eq("id",1);if(r.error)throw r.error;settings=await readSettings();formSettings(settings);message("Website settings saved.");}catch(e){message(err(e),"error");}finally{setBusy(b,false);}}

const DATE_PRODUCT_ORDER=["Mutton","Fish","Live Chicken"];
async function loadDateSchedule(){
 try{
  if(!catalog.products.length)catalog=await fetchCatalog();
  const [fetched,interests,schedules]=await Promise.all([
   supabase.from("store_delivery_dates").select("id,product_id,available_on").order("available_on",{ascending:true}),
   supabase.from("interest_lines").select("registration_id,variant_id,preferred_date"),
   supabase.from("products").select("id,preorder_weekdays,preorder_skips")
  ]);
  if(schedules.error)throw schedules.error;
  const rolling=new Map(schedules.data.filter(p=>Array.isArray(p.preorder_weekdays)).map(p=>[p.id,p]));

  if(fetched.error)throw fetched.error;
  if(interests.error)throw interests.error;
  catalog.dates=fetched.data||[];
  const variantMap=new Map(catalog.variants.map(v=>[v.id,v.product_id]));
  const customersByDate=new Map();
  for(const r of interests.data||[]){
   if(!r.preferred_date)continue;
   const key=variantMap.get(r.variant_id)+"|"+r.preferred_date;
   if(!customersByDate.has(key))customersByDate.set(key,new Set());
   customersByDate.get(key).add(r.registration_id);
  }
  const affectedCount=d=>customersByDate.get(d.product_id+"|"+d.available_on)?.size||0;
  const eligible=catalog.products.filter(p=>p.active&&p.requires_preferred_date)
   .sort((a,b)=>(DATE_PRODUCT_ORDER.indexOf(a.name_en)<0?99:DATE_PRODUCT_ORDER.indexOf(a.name_en))-
     (DATE_PRODUCT_ORDER.indexOf(b.name_en)<0?99:DATE_PRODUCT_ORDER.indexOf(b.name_en)));
  const field=S("dateProduct"),old=field.value;
  const manual=eligible.filter(p=>!rolling.has(p.id));
  S("preferredDateForm").hidden=!manual.length;
  S("preferredDateForm").classList.toggle("hide",!manual.length);
  field.innerHTML=manual.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name_en)+'</option>').join("");
  if(manual.some(p=>p.id===old))field.value=old;
  S("newPreferredDate").min=todayIndia();
  S("preferredDateList").innerHTML=eligible.length?eligible.map(p=>{
   const dates=catalog.dates.filter(d=>d.product_id===p.id);
   if(rolling.has(p.id)){
    const rule=rolling.get(p.id),skips=(rule.preorder_skips||[]).filter(date=>date>=todayIndia());
    const weekdays=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
    const entries=dates.map(d=>'<div class="ops-line"><span>'+esc(readableDate(d.available_on))+' · '+affectedCount(d)+' requests</span><button type="button" class="button secondary" data-skip="'+esc(d.available_on)+'">Skip date</button></div>').join("");
    return '<fieldset class="ops" data-rolling="'+esc(p.id)+'"><legend>'+esc(p.name_en)+' · next 28 days</legend><p>Weekdays repeat automatically. A skipped date affects new requests only.</p><div class="ops-checks">'+
     weekdays.map((name,i)=>'<label><input type="checkbox" data-day="'+(i+1)+'" '+(rule.preorder_weekdays.includes(i+1)?"checked":"")+'>'+name+'</label>').join("")+
     '</div><button type="button" data-days class="button">Save weekdays</button>'+entries+
     skips.map(date=>'<div class="ops-line"><span>Skipped · '+esc(readableDate(date))+'</span><button type="button" class="button secondary" data-restore="'+esc(date)+'">Remove skip</button></div>').join("")+'</fieldset>';
   }
   return '<h3 style="margin:16px 0 8px">'+esc(p.name_en)+'</h3>'+
     (dates.length?dates.map(d=>
       '<div class="item" style="flex-wrap:wrap"><span>'+esc(readableDate(d.available_on))+
       (d.available_on<todayIndia()?' · Past':'')+' · '+affectedCount(d)+' customer request(s)</span>'+
       '<label class="field" style="min-width:150px">Change date<input type="date" value="'+esc(d.available_on)+'" min="'+todayIndia()+'" data-edit-date="'+esc(d.id)+'"></label>'+
       '<button type="button" class="button secondary" data-change-date="'+esc(d.id)+'">Save change</button>'+
       '<button type="button" class="button secondary" data-remove-date="'+esc(d.id)+'">Remove</button></div>'
      ).join(""):'<p class="muted">No preferred dates published.</p>');
  }).join(""):'<p class="muted">Mark a product as requiring a preferred date under Products & Prices first.</p>';
  S("preferredDateList").querySelectorAll("[data-rolling] button").forEach(b=>b.addEventListener("click",async()=>{
   const root=b.closest("[data-rolling]"),rule=rolling.get(root.dataset.rolling);
   const days="days" in b.dataset ? Array.from(root.querySelectorAll("[data-day]:checked"),x=>Number(x.dataset.day)):rule.preorder_weekdays;
   if(!days.length){message("Select at least one weekday.","error");return;}
   const skips=new Set((rule.preorder_skips||[]).filter(date=>date>=todayIndia()));
   if(b.dataset.skip)skips.add(b.dataset.skip);
   if(b.dataset.restore)skips.delete(b.dataset.restore);
   const removed=catalog.dates.filter(row=>row.product_id===rule.id&&(skips.has(row.available_on)||!days.includes(new Date(row.available_on+"T00:00:00Z").getUTCDay()||7)));
   const affected=removed.reduce((n,row)=>n+affectedCount(row),0);
   if(!confirm("Update delivery dates for new requests? "+affected+" saved requests use removed dates. Existing orders and registration preferences will stay unchanged."))return;
   setBusy(b,true);
   try{
    const {error}=await supabase.rpc("set_delivery_weekdays",{p_product:rule.id,p_previous:rule.preorder_weekdays,p_old_skips:rule.preorder_skips,p_days:days,p_skips:[...skips].sort()});
    if(error)throw error;
    await loadDateSchedule();message("Customer delivery calendar updated.");
   }catch(e){message(err(e),"error");setBusy(b,false);}
  }));
  S("preferredDateList").querySelectorAll("[data-change-date]").forEach(b=>b.addEventListener("click",async()=>{
   const field=S("preferredDateList").querySelector('[data-edit-date="'+b.dataset.changeDate+'"]');
   const changed=field?.value;
   if(!changed||changed<todayIndia()){message("Select a date today or later.","error");return;}
   const item=catalog.dates.find(d=>d.id===b.dataset.changeDate);
   const impacted=item?affectedCount(item):0;
   if(!confirm("Change the published date? "+impacted+" saved customer registration(s) requested the original date. Their preferences will NOT be changed automatically."))return;
   setBusy(b,true);
   try{
    const res=await supabase.from("product_available_dates").update({available_on:changed}).eq("id",b.dataset.changeDate);
    if(res.error)throw res.error;
    await loadDateSchedule();
    message("Preferred date changed for customers.");
   }catch(e){message(err(e),"error");setBusy(b,false);}
  }));
  S("preferredDateList").querySelectorAll("[data-remove-date]").forEach(b=>b.addEventListener("click",async()=>{
   const item=catalog.dates.find(d=>d.id===b.dataset.removeDate);
   const impacted=item?affectedCount(item):0;
   if(!confirm("Remove this published date? "+impacted+" saved customer registration(s) requested it. Their preferences will NOT be changed automatically."))return;
   setBusy(b,true);
   try{
    const out=await supabase.from("product_available_dates").delete().eq("id",b.dataset.removeDate);
    if(out.error)throw out.error;
    await loadDateSchedule();
    message("Preferred date removed from the customer menu.");
   }catch(e){message(err(e),"error");setBusy(b,false);}
  }));
 }catch(e){message("Preferred dates could not load: "+err(e),"error");}
}
async function addPreferredDate(e){
 e.preventDefault();
 const btn=S("addPreferredDate");setBusy(btn,true);
 try{
  const product=S("dateProduct").value,date=val("newPreferredDate");
  if(!product||!date||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<todayIndia())throw Error("Choose a date today or later.");
  const row=await supabase.from("product_available_dates").insert({product_id:product,available_on:date});
  if(row.error)throw row.error;
  await loadDateSchedule();S("newPreferredDate").value="";
  message("Preferred date published. Customers can now select it for this product.");
 }catch(e){message("Date not saved: "+err(e),"error");}finally{setBusy(btn,false);}
}


const planLabel=p=>({trial_7:"7-day trial",monthly_30:"30-day plan",quarterly:"Quarterly",occasional:"Occasional"}[p]||"Not selected");
function registrationSearchText(r,p){
 const choices=(regInterestMap.get(r.id)||[]).map(x=>x.label).join(" ");
 return [p.first_name,p.last_name,p.email,p.phone,r.delivery_address,r.area,r.pin_code,
  r.response,r.comments,planLabel(r.plan_preference),choices].filter(Boolean).join(" ").toLowerCase();
}
function registrationEstimate(r){
 const items=regInterestMap.get(r.id)||[];
 if(!items.length||items.some(i=>i.linePaise===null))return {subtotal:null,plan:null};
 const subtotal=items.reduce((sum,i)=>sum+i.linePaise,0)/100;
 const days={trial_7:7,monthly_30:30,quarterly:90}[r.plan_preference];
 return {subtotal,plan:days&&!items.some(i=>i.dateRestricted)?Math.round(subtotal*100)*days/100:null};
}
function renderRegistrations(){
 const filter=val("registrationSearch").toLowerCase();
 const pmap=new Map(profiles.map(p=>[p.id,p]));
 visibleRegRows=regRows.filter(r=>!filter||registrationSearchText(r,pmap.get(r.user_id)||{}).includes(filter));
 const target=Number(settings?.registration_target||0);
 S("registrationStats").innerHTML='<p><b>'+visibleRegRows.length+'</b> of <b>'+regRows.length+
  '</b> pre-launch registrations shown'+(target?' · target <b>'+target+'</b>':'')+
  ' · <b>'+regRows.filter(r=>r.response==="interested").length+'</b> reconfirmed as interested</p>';
 const planCounts=new Map(),areaCounts=new Map();
 for(const r of visibleRegRows){
  const plan=planLabel(r.plan_preference),area=[r.area,r.pin_code].filter(Boolean).join(" / ")||"Unspecified";
  planCounts.set(plan,(planCounts.get(plan)||0)+1);
  areaCounts.set(area,(areaCounts.get(area)||0)+1);
 }
 const summary=(counts)=>Array.from(counts).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([name,count])=>esc(name)+" ("+count+")").join(" · ")||"None";
 S("registrationStats").innerHTML+='<p><b>Plan demand:</b> '+summary(planCounts)+'</p><p><b>Area / PIN demand:</b> '+summary(areaCounts)+'</p><p class="muted sm">Counts reflect visible registrations, not paid subscriptions or confirmed service areas.</p>';
 S("registrationTable").innerHTML=visibleRegRows.length?
  '<table><thead><tr><th>Customer</th><th>Area / PIN</th><th>Requested products and preferred dates</th><th>Plan preference</th><th>Current price estimate</th><th>Response</th><th>Attachments</th></tr></thead><tbody>'+
  visibleRegRows.map(r=>{
   const pr=pmap.get(r.user_id)||{};
   const interests=(regInterestMap.get(r.id)||[]).map(i=>i.label), estimate=registrationEstimate(r);
   return '<tr><td>'+esc([pr.first_name,pr.last_name].filter(Boolean).join(" "))+
    '<br>'+esc(pr.email||"")+'<br>'+esc(pr.phone||"")+
    '<br><small>'+esc(r.delivery_address)+'</small></td>'+
    '<td>'+esc(r.area)+'<br>'+esc(r.pin_code)+'</td>'+
    '<td>'+esc(interests.join(", ")||"None saved")+'</td>'+
    '<td>'+esc(planLabel(r.plan_preference))+'</td>'+
    '<td>'+esc(estimate.subtotal===null?"Unavailable":money(estimate.subtotal)+" per selected set")+(estimate.plan===null?"":'<br><small>'+esc(money(estimate.plan)+" if delivered daily")+'</small>')+'<br><small>Estimate only; not payable</small></td>'+
    '<td>'+esc(r.response||"Not reconfirmed")+'</td>'+
    '<td>'+(r.document_path?'<button type="button" class="button secondary sm" data-file="'+esc(r.document_path)+
    '" data-bucket="registration-documents">Document</button>':"No document required")+
    (r.location_path?'<br><button type="button" class="button secondary sm" data-file="'+esc(r.location_path)+
      '" data-bucket="location-files">Location</button>':"")+
    (r.maps_url?'<br><a target="_blank" rel="noopener noreferrer" href="'+esc(r.maps_url)+'">Google Maps</a>':"")+
    '</td></tr>';
  }).join("")+'</tbody></table>':'<p class="muted">No matching customer registrations.</p>';
 S("exportRegistrations").disabled=!visibleRegRows.length;
 S("registrationTable").querySelectorAll("[data-file]").forEach(b=>b.addEventListener("click",async()=>{
  try{await downloadPrivate(b.dataset.bucket,b.dataset.file);}catch(e){message(err(e),"error");}
 }));
}
async function loadRegistrations(){
 try{
  S("loadRegistrations").disabled=true;
  const [reg,p,lines,vs]=await Promise.all([
   supabase.from("registrations").select("*").order("registered_at",{ascending:false}),
   supabase.from("profiles").select("id,first_name,last_name,email,phone"),
   supabase.from("interest_lines").select("registration_id,variant_id,quantity,preferred_date"),
   supabase.from("variants").select("id,product_id,size,price,available")
  ]);
  for(const r of [reg,p,lines,vs])if(r.error)throw r.error;
  regRows=reg.data||[];
  profiles=p.data||[];
  regInterestMap=new Map();
  const variants=new Map((vs.data||[]).map(v=>[v.id,v]));
  const products=new Map(catalog.products.map(p=>[p.id,p]));
  for(const l of lines.data||[]){
   const v=variants.get(l.variant_id),p=products.get(v?.product_id);
   const name=p?.name_en||"Product";
   const label=name+" / "+(v?.size||"Size unavailable")+" × "+l.quantity+
    (l.preferred_date?" · Preferred "+readableDate(l.preferred_date):"");
   const list=regInterestMap.get(l.registration_id)||[];
   list.push({label,product:name,size:v?.size||"",quantity:l.quantity,date:l.preferred_date||"",dateRestricted:!p||!!p.requires_preferred_date||!!l.preferred_date,linePaise:v?.available&&p?.active&&Number(v.price)>0&&Number(l.quantity)>0?Math.round(Number(v.price)*100)*Number(l.quantity):null});
   regInterestMap.set(l.registration_id,list);
  }
  renderRegistrations();
 }catch(e){
  S("exportRegistrations").disabled=true;
  message("Could not load customer registrations: "+err(e),"error");
 }finally{S("loadRegistrations").disabled=false;}
}
function safeCell(value){
 let s=String(value??"").replace(/"/g,'""');
 if(/^[\s]*[=+\-@]/.test(s))s="'"+s;
 return '"'+s+'"';
}
function exportCSV(){
 if(!visibleRegRows.length)return;
 const header=["Name","Email","Phone","Address","Area","PIN","Products and sizes","Preferred dates","Plan preference","Current selected set estimate INR","Conditional daily plan estimate INR","Response","Registered"];
 const pmap=new Map(profiles.map(p=>[p.id,p]));
 const rows=visibleRegRows.map(r=>{
  const p=pmap.get(r.user_id)||{},interest=regInterestMap.get(r.id)||[];
  return [[p.first_name,p.last_name].filter(Boolean).join(" "),p.email,p.phone,
   r.delivery_address,r.area,r.pin_code,
   interest.map(i=>i.product+" / "+i.size+" × "+i.quantity).join("; "),
   interest.filter(i=>i.date).map(i=>i.product+" / "+i.size+": "+i.date).join("; "),
   planLabel(r.plan_preference),registrationEstimate(r).subtotal??"",registrationEstimate(r).plan??"",r.response||"Not reconfirmed",r.registered_at];
 });
 const content="\uFEFF"+[header,...rows].map(row=>row.map(safeCell).join(",")).join("\r\n");
 const blob=new Blob([content],{type:"text/csv;charset=utf-8"});
 const a=document.createElement("a");
 a.href=URL.createObjectURL(blob);
 a.download="devi-krupa-prelaunch-interest-"+todayIndia()+".csv";
 a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
let orderPayments=[],orderProfiles=[],orderLines=[],issuedInstructions=[],orderGifts=[],orderBusy=false;
const assignmentStates=["accepted","payment_verified","assigned","not_delivered"];
const deliveryStatus=s=>String(s||"").replaceAll("_"," ");
const personName=p=>p?[p.first_name,p.last_name].filter(Boolean).join(" ")||p.email||p.id.slice(0,8):"Unknown account";
async function orderRows(query){const rows=[];for(let i=0;;i+=200){const r=await query().range(i,i+199);if(r.error)throw r.error;rows.push(...(r.data||[]));if((r.data||[]).length<200)return rows;}}
async function loadOrders(){
 if(!isStoreHost()){S("ordersTable").textContent="Please use the published production site to manage orders, payments and deliveries.";return;}
 if(orderBusy)return;orderBusy=true;S("loadOrders").disabled=true;
 S("cashHandover").classList.add("hide");S("cashHandover").replaceChildren();
 S("ordersTable").textContent="Loading orders…";
 try{const [a,b,vs,rs,ps,ls,is,progress,gifts]=await Promise.all([
 orderRows(()=>supabase.from("orders").select("*").order("created_at",{ascending:false}).order("id")),
 orderRows(()=>supabase.from("payments").select("*").order("id")),
 orderRows(()=>supabase.from("vehicles").select("*").order("plate_number").order("id")),
 orderRows(()=>supabase.from("user_roles").select("user_id,role").eq("role","delivery").order("user_id")),
 orderRows(()=>supabase.from("profiles").select("id,email,first_name,last_name,phone").order("id")),
 orderRows(()=>supabase.from("packing_items").select("id,order_id,product_name,size,quantity,billed_quantity,unit_price,line_total").order("id")),
 orderRows(()=>supabase.from("order_payment_instructions").select("order_id,method,account_holder,bank_name,account_number,ifsc,upi_id").order("order_id")),
 orderRows(()=>supabase.from("plan_progress").select("*").order("id")),
 orderRows(()=>supabase.from("reward_awards").select("id,source,label,fulfillment_order,fulfilled_at").eq("kind","gift").order("id")).catch(()=>[])
 ]);planMap=new Map(progress.map(s=>[s.id,s]));orders=a;orderPayments=b;vehicles=vs;drivers=rs;orderProfiles=ps;orderLines=ls;issuedInstructions=is;orderGifts=gifts;drawCashHandover();renderOrders();
 }catch(e){orders=[];orderPayments=[];S("ordersTable").textContent="Unable to load orders. Refresh to try again.";S("orderMetrics").textContent="";S("orderCount").textContent="";message(err(e),"error");}
 finally{orderBusy=false;S("loadOrders").disabled=false;}
}
function creditedVisit(o){
 const p=planMap.get(o.subscription_id);
 return !!p && (p.skipped_days?.includes(o.plan_day)||(p.phase==="expired"&&o.status!=="delivered"));
}
function drawCashHandover(){
 const root=S("cashHandover"),drivers=new Map();
 for(const o of orders){
  if(!cashDue(o)||o.status!=="delivered")continue;
  if(!drivers.has(o.driver_id))drivers.set(o.driver_id,[]);
  drivers.get(o.driver_id).push(o);
 }
 root.classList.toggle("hide",!drivers.size);
 if(!drivers.size){root.replaceChildren();return;}
 const total=rows=>money(rows.reduce((sum,o)=>sum+Math.round(Number(o.total_amount)*100),0)/100);
 root.innerHTML='<h3>Cash awaiting handover · '+esc(total([...drivers.values()].flat()))+'</h3>'+
  '<p class="muted">All drivers and dates. Count the cash and confirm each order only after the driver hands it to you.</p>'+
  [...drivers].map(([id,rows])=>{
   const driver=personName(orderProfiles.find(p=>p.id===id));
   return '<details class="cash-driver"><summary>'+esc(driver)+' · '+esc(total(rows))+' · '+rows.length+' to confirm</summary>'+
    rows.map(o=>'<form data-handover="'+esc(o.id)+'" class="cash-entry"><span><b>Order '+esc(o.id.slice(0,8))+' · '+esc(money(o.total_amount))+'</b><br>'+
     esc(o.area)+' · '+esc(new Date(o.delivered_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}))+' IST</span>'+
     '<label class="field">Cash received (₹)<input type="number" name="amount" min="0.01" step="0.01" inputmode="decimal" autocomplete="off" required></label>'+
     '<button type="submit" class="button">Confirm handover</button></form>').join("")+'</details>';
  }).join("");
 root.querySelectorAll("[data-handover]").forEach(form=>form.onsubmit=async e=>{
  e.preventDefault();
  if(orderBusy||!isStoreHost())return;
  const o=orders.find(o=>o.id===form.dataset.handover),amount=form.elements.amount.value;
  if(!o||!cashDue(o)||o.status!=="delivered"||Number(amount)!==Number(o.total_amount)){
   message("The cash must match the full order amount. Check with the driver before confirming.","error");return;
  }
  const driver=personName(orderProfiles.find(p=>p.id===o.driver_id));
  if(!confirm("Confirm you received "+money(o.total_amount)+" from "+driver+" for order "+o.id.slice(0,8)+"? This marks the cash payment verified."))return;
  orderBusy=true;root.inert=true;S("loadOrders").disabled=true;
  try{
   const {error}=await supabase.rpc("confirm_cash_handover",{p_order:o.id,p_driver:o.driver_id,p_amount:amount});
   if(error)throw error;
   message("Cash handover verified. The receipt and business accounts have been updated.");
  }catch(e){message(err(e)+" Refresh before trying again.","error");return;}
  finally{orderBusy=false;root.inert=false;S("loadOrders").disabled=false;}
  await Promise.all([loadOrders(),metrics()]);
 });
}
function renderOrders(){
 const query=val("orderSearch").toLowerCase(),status=val("orderStatus"),date=val("orderDate");
 const getUser=id=>orderProfiles.find(p=>p.id===id);
 S("milkPending").textContent=orders.filter(o=>o.extra_milk_units>0&&o.status==="pending_review").length+" awaiting review";
 const visible=orders.filter(o=>(!S("milkOrdersOnly").checked||o.extra_milk_units>0)&&(!status||status==="all"||o.status===status)&&(!date||o.delivery_date===date)&&(!query||[o.id,o.area,o.pin_code,o.delivery_address,personName(getUser(o.user_id)),getUser(o.user_id)?.phone,personName(getUser(o.driver_id))].filter(Boolean).join(" ").toLowerCase().includes(query)));
 const stats=[["Ready / retry",orders.filter(o=>!creditedVisit(o)&&assignmentStates.includes(o.status)&&o.status!=="assigned"&&(["verified","paid_cash"].includes(o.payment_status)||cashDue(o))&&(!o.subscription_id||["scheduled","active"].includes(planMap.get(o.subscription_id)?.phase))).length],["Assigned",orders.filter(o=>!creditedVisit(o)&&o.status==="assigned").length],["Out for delivery",orders.filter(o=>o.status==="out_for_delivery").length],["Delivered",orders.filter(o=>o.status==="delivered").length]];
 S("orderMetrics").innerHTML=stats.map(([t,n])=>'<div class="stat"><span>'+esc(t)+'</span><b>'+n+'</b></div>').join("");
 S("orderCount").textContent=visible.length+" of "+orders.length+" orders";
 S("ordersTable").innerHTML=visible.length?'<table class="owner-orders"><thead><tr><th>Order / status</th><th>Customer / schedule</th><th>Payment</th><th>Driver & vehicle</th><th>Actions</th></tr></thead><tbody>'+visible.map(o=>{
 const plan=planMap.get(o.subscription_id),included=o.plan_day>1;
 const term=plan?'<p><b>'+esc(plans[plan.plan])+' · day '+esc(o.plan_day)+'</b><br>'+esc(plan.phase)+' · '+esc(plan.deliveries)+' deliveries · '+(plan.interval_days===7?'weekly · '+esc(plan.family_label||"Family Essentials"):plan.interval_days===2?'alternate days':'daily')+'<br>'+esc(readableDate(plan.start_date))+' – '+esc(readableDate(plan.end_date))+'</p>'+(included?'Prepaid under '+esc(plan.invoice_id.slice(0,8)):'Quantities per delivery · full plan discount '+esc(money(plan.discount_amount))+' · credit applied '+esc(money(plan.applied_credit))+' · credit earned '+esc(money(plan.earned_credit))+
 (plan.reward_used?' · loyalty applied '+esc(money(plan.reward_used)):'')+
 (plan.reward_on_verification&&o.status!=='rejected'?' · reward '+(plan.payment_status==='verified'?'earned ':'after verification ')+esc(money(plan.reward_on_verification)):'') ):"";
 const id=esc(o.id),p=getUser(o.user_id),d=getUser(o.driver_id),v=vehicles.find(v=>v.id===o.vehicle_id),paid=["verified","paid_cash"].includes(o.payment_status),canAssign=!creditedVisit(o)&&assignmentStates.includes(o.status)&&(paid||cashDue(o))&&(!o.subscription_id||["scheduled","active"].includes(plan?.phase));
 const pay=orderPayments.filter(p=>p.order_id===o.id),pending=pay.find(p=>p.status==="unverified"&&p.proof_path),lines=orderLines.filter(l=>l.order_id===o.id),issued=issuedInstructions.find(i=>i.order_id===o.id);
 const assign=canAssign?'<label class="field">Driver<select data-driver="'+id+'"><option value="">Select driver</option>'+drivers.map(x=>'<option value="'+esc(x.user_id)+'" '+(x.user_id===o.driver_id?"selected":"")+'>'+esc(personName(getUser(x.user_id)))+'</option>').join("")+'</select></label><label class="field">Active vehicle<select data-vehicle="'+id+'"><option value="">Select vehicle</option>'+vehicles.filter(v=>v.active).map(v=>'<option value="'+esc(v.id)+'" '+(o.vehicle_id===v.id?"selected":"")+'>'+esc(v.plate_number)+'</option>').join("")+'</select></label>':'';
 const actions=(o.status==="pending_review"?'<button class="button secondary" data-accept="'+id+'">'+(o.payment_method==="cash"?"Approve cash on delivery":o.payment_method==="plan_credit"?(plan?.reward_used?"Approve fully covered plan":"Approve credit-funded plan"):"Accept & issue payment details")+'</button><button class="button secondary" data-reject-order="'+id+'">Reject order</button>':'')+(o.status==="accepted"&&pending&&!paid?'<button class="button" data-verify="'+esc(pending.id)+'">Verify bank credit</button><button class="button secondary" data-reject-payment="'+esc(pending.id)+'">Reject receipt</button>':'')+(canAssign?'<button class="button" data-assign="'+id+'">'+(o.status==="not_delivered"?"Retry assignment":o.status==="assigned"?"Update assignment":"Assign delivery")+'</button>':'')+(o.delivery_proof_path?'<button class="button secondary" data-order-proof="'+esc(o.delivery_proof_path)+'">View delivery proof</button>':'');
 const orderSummary=lines.map(l=>'<p class="muted sm">'+esc(l.product_name)+' · '+esc(l.size)+' × '+esc(l.quantity)+(l.billed_quantity!=null&&l.quantity!==l.billed_quantity?' · pack now · prepaid × '+esc(l.billed_quantity):'')+(included?"":" · "+esc(money(l.line_total)))+'</p>').join("");
 const receipts=pay.map(x=>'<div class="payment-receipt-entry"><p><b>'+esc(money(x.amount))+'</b> · '+esc(x.status==="unverified"?"Awaiting review":deliveryStatus(x.status))+'</p><p class="muted sm">'+(x.method==="cash"?"Cash on delivery":"Ref: "+esc(x.reference||"Not supplied"))+'</p>'+(x.review_note?'<p class="muted sm">'+esc(x.review_note)+'</p>':"")+(x.proof_path?'<button class="button secondary" data-payment-proof="'+esc(x.proof_path)+'">View receipt</button>':"")+'</div>').join("");
 const receiving=issued?'<p class="muted sm">Issued to: '+esc(issued.account_holder)+' · '+esc(issued.method==="manual_upi"?issued.upi_id:(issued.bank_name||"")+" ••••"+String(issued.account_number||"").slice(-4))+'</p>':"";
 return '<tr><td>'+(o.extra_milk_units>0?'<p class="tag">Extra milk × '+esc(o.extra_milk_units)+'</p>':'')+'<strong>'+id.slice(0,8)+'</strong><div class="actions">'+orderLinks(o)+'</div><p class="tag">'+esc(creditedVisit(o)?"Skipped or missed · credited":deliveryStatus(o.status))+'</p>'+(o.delivery_failure_reason?'<p class="notice">'+esc(o.delivery_failure_reason)+'</p>':'')+(o.delivered_at?'<p class="muted sm">'+esc(new Date(o.delivered_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}))+'</p>':'')+'</td><td><strong>'+esc(personName(p))+'</strong><p>'+esc(p?.phone||"")+'</p><p>'+esc([o.delivery_address,o.area,o.pin_code].filter(Boolean).join(", "))+'</p><p>'+esc(readableDate(o.delivery_date))+' · '+esc(o.delivery_slot)+'</p>'+term+orderSummary+orderGifts.filter(g=>g.fulfillment_order===o.id).map(g=>'<p class="notice">Free gift: '+esc(g.label)+(g.fulfilled_at?" · handed over":" · reserved")+'</p>').join("")+(Number(o.combo_discount)>0?'<p>Combo savings · −'+esc(money(o.combo_discount))+'</p>':'')+(o.coupon_code?'<p>Coupon '+esc(o.coupon_code)+' · −'+esc(money(o.coupon_discount))+'</p>':'')+'<p class="muted sm">'+(included?"Included in plan":(plan?"Full term delivery fees: ":"Delivery fee: ")+esc(money(o.delivery_fee)))+'</p>'+[['Handling',o.handling_fee],['Surge',o.surge_fee],['Voluntary contribution',o.donation_amount]].filter(([,v])=>Number(v)>0).map(([label,v])=>'<p class="muted sm">'+label+': '+esc(money(v))+'</p>').join('')+'</td><td><strong>'+(included?"Prepaid":esc(money(o.total_amount)))+'</strong><p>'+esc(cashDue(o)&&o.status==="delivered"?"Cash with driver":deliveryStatus(o.payment_status))+'</p>'+'<p>'+esc(o.payment_method==="manual_upi"?"UPI":o.payment_method==="bank_transfer"?"Bank transfer":o.payment_method==="plan_credit"?"Credit or rewards":o.payment_method)+'</p>'+receiving+receipts+'</td><td><p>'+esc(o.driver_id?personName(d):"Not assigned")+'<br>'+esc(v?.plate_number||"No vehicle")+'</p>'+assign+'</td><td><div class="actions">'+(actions||'<span class="muted">No available actions</span>')+'</div></td></tr>';
 }).join("")+'</tbody></table>':'<p class="muted">'+(orders.length?"No orders match your filters.":"No customer orders yet.")+'</p>';
 const table=S("ordersTable");
 table.querySelectorAll("[data-payment-proof]").forEach(b=>b.addEventListener("click",async()=>{try{await downloadPrivate("payment-proofs",b.dataset.paymentProof)}catch(e){message(err(e),"error")}}));
 table.querySelectorAll("[data-order-proof]").forEach(b=>b.addEventListener("click",async()=>{try{await downloadPrivate("delivery-proofs",b.dataset.orderProof)}catch(e){message(err(e),"error")}}));
 async function action(b,fn){if(orderBusy)return;orderBusy=true;setBusy(b,true);S("loadOrders").disabled=true;["orderSearch","orderStatus","orderDate","milkOrdersOnly"].forEach(id=>S(id).disabled=true);let success=false;try{await fn();success=true;}catch(e){message(err(e),"error");}finally{orderBusy=false;setBusy(b,false);S("loadOrders").disabled=false;["orderSearch","orderStatus","orderDate","milkOrdersOnly"].forEach(id=>S(id).disabled=false);}if(success)await loadOrders();}
 table.querySelectorAll("[data-accept]").forEach(b=>b.addEventListener("click",()=>{const order=orders.find(o=>o.id===b.dataset.accept),creditOnly=order?.payment_method==="plan_credit",cash=order?.payment_method==="cash";if(!confirm(cash?"Approve cash on delivery for "+money(order.total_amount)+"? The driver must collect the full amount at delivery.":creditOnly?"Confirm the schedule and apply the customer’s reserved credit or rewards? No transfer will be requested.":"Confirm the product quantities, price and delivery date. Accept this order and issue the selected payment instructions to the customer?"))return;return action(b,async()=>{const r=await supabase.rpc("review_direct_order",{p_order:b.dataset.accept,p_accept:true});if(r.error)throw r.error;message(cash?"Cash order approved. Assign a driver to collect payment on delivery.":creditOnly?"Plan approved and fully covered. No transfer due.":"Order accepted. Private payment instructions are now available to the customer.");});}));
 table.querySelectorAll("[data-reject-order]").forEach(b=>b.addEventListener("click",()=>{if(!confirm("Reject this pending order? No payment instructions will be issued."))return;return action(b,async()=>{const r=await supabase.rpc("review_direct_order",{p_order:b.dataset.rejectOrder,p_accept:false});if(r.error)throw r.error;message("Order rejected.");});}));
 table.querySelectorAll("[data-verify]").forEach(b=>b.addEventListener("click",()=>{const p=orderPayments.find(x=>x.id===b.dataset.verify);if(!p)return;if(!confirm("Have you independently confirmed the actual bank/UPI credit of "+money(p.amount)+" for reference "+p.reference+"? A screenshot alone is not proof of settlement."))return;return action(b,async()=>{const r=await supabase.rpc("review_direct_payment",{p_payment:p.id,p_approve:true,p_note:null});if(r.error)throw r.error;message("Payment verified; order is ready for delivery assignment.");});}));
 table.querySelectorAll("[data-reject-payment]").forEach(b=>b.addEventListener("click",()=>{const note=prompt("Reason for rejecting the receipt (visible to customer, 300 characters maximum):");if(note===null)return;if(!note.trim()||note.length>300){message("Enter a clear reason of 1–300 characters.","error");return;}return action(b,async()=>{const r=await supabase.rpc("review_direct_payment",{p_payment:b.dataset.rejectPayment,p_approve:false,p_note:note.trim()});if(r.error)throw r.error;message("Receipt rejected. Customer can submit corrected evidence.");});}));
 table.querySelectorAll("[data-assign]").forEach(b=>b.addEventListener("click",()=>{const id=b.dataset.assign,o=orders.find(x=>x.id===id),drv=table.querySelector('[data-driver="'+id+'"]').value,vehicle=table.querySelector('[data-vehicle="'+id+'"]').value;if(!drv||!vehicle){message("Select both a driver and active vehicle.","error");return;}if(!confirm("Assign this delivery to the selected driver and vehicle?"))return;return action(b,async()=>{const r=await supabase.rpc("assign_delivery_order",{p_order:o.id,p_expected_status:o.status,p_expected_updated_at:o.delivery_updated_at,p_driver:drv,p_vehicle:vehicle});if(r.error)throw r.error;message("Driver and vehicle assigned.");});}));
}
async function init(){try{const user=await requireRole("owner");if(!user){await mountStaffAccess("owner");return;}
 if(!await ownerAccess(user,S("loading"),S("security")))return;
 S("loading").classList.add("hide");S("dashboard").classList.remove("hide");watchPortalSession(user,"owner",S("dashboard"),needsCode);
 startFarm();void refreshDocumentAlert();
 startDesk(user,true,id=>{
  S("milkOrdersOnly").checked=false;S("orderDate").value="";S("orderStatus").selectedIndex=0;
  S("orderSearch").value=id;S("orderSearch").dispatchEvent(new Event("input"));
 });
 if(location.hash==="#alerts")document.querySelector('[data-tab="alerts"]').click();
 let services;
 const openServices=(feature)=>{services??=import("./service-owner.js?v=20261231f");services.then(m=>m.openServices(feature)).catch(()=>{S("tab-services").textContent="Services unavailable. Refresh this page.";services=null;});};
 const serviceTab=document.querySelector('[data-tab="services"]');
 serviceTab.addEventListener("click",()=>openServices(serviceTab.dataset.focus));
 S("openTaxReview").onclick=()=>{serviceTab.dataset.focus="tax";serviceTab.click();delete serviceTab.dataset.focus;};
 const showFeature=key=>{serviceTab.dataset.focus=key;serviceTab.click();delete serviceTab.dataset.focus;S("tab-services").scrollIntoView({block:"start"})};
 S("openAppLogo").onclick=S("fromFarmLogo").onclick=()=>showFeature("branding");
 S("openReconciliation").onclick=()=>showFeature("reconciliation");
 S("openCompliance").onclick=()=>showFeature("compliance");
 if(location.hash==="#compliance")showFeature("compliance");
 if(location.hash==="#reconciliation")showFeature("reconciliation");
 if(location.hash==="#app-logo")showFeature("branding");
 if(location.hash==="#services")serviceTab.click();
 void startSupport(user.id,true);
 startCare(user.id,true,openCareTicket);
 import("./owner-ops.js?v=20261231d").then(m=>m.startOps(user.id)).catch(()=>{S("tab-ops").textContent="Health controls unavailable. Refresh this page to try again.";});
 if(location.hash==="#ops")document.querySelector('[data-tab="ops"]').click();
 S("reviewFreshness").onclick=()=>document.querySelector('[data-tab="care"]').click();
 if(location.hash==="#care")document.querySelector('[data-tab="care"]').click();
 import("./farm-faq.js?v=20261230d").then(m=>m.ownerFAQ(S("faqDesk"))).catch(()=>{S("faqDesk").querySelector("[role=status]").textContent="Refresh to load the FAQ editor.";});
 const jumpCard=()=>{document.querySelector('[data-tab="settings"]').click();requestAnimationFrame(()=>S("daily-highlight").scrollIntoView({block:"start"}))};
 S("openHighlight").onclick=jumpCard;
 if(location.hash==="#daily-highlight")jumpCard();
 import("./owner-highlight.js?v=20261230g").then(m=>m.startHighlight()).catch(()=>{S("cardState").textContent="Refresh the page to load the card controls."});
 if(["#whatsapp","#settings","#packaging","#faqDesk","#vacation","#extra-milk"].includes(location.hash))document.querySelector('[data-tab="settings"]').click();
 if(["#packaging","#faqDesk"].includes(location.hash)){
  const card=S(location.hash.slice(1));
  if(card.id==="faqDesk")card.open=true;
  requestAnimationFrame(()=>card.scrollIntoView());
 }
 if(location.hash==="#support")document.querySelector('[data-tab="support"]').click();
 if(location.hash==="#reviews")document.querySelector('[data-tab="reviews"]').click();
 if(location.hash==="#homepage")document.querySelector('[data-tab="homepage"]').click();
 if(location.hash==="#farm")document.querySelector('[data-tab="farm"]').click();
 if(location.hash==="#purchases")document.querySelector('[data-tab="purchases"]').click();
 if(location.hash==="#suppliers")document.querySelector('[data-tab="suppliers"]').click();
 if(location.hash==="#harvest")document.querySelector('[data-tab="harvest"]').click();
 if(location.hash==="#bottles")document.querySelector('[data-tab="bottles"]').click();
 if(location.hash==="#family")document.querySelector('[data-tab="family"]').click();
 if(location.hash==="#combos")document.querySelector('[data-tab="combos"]').click();
 if(location.hash==="#documents")document.querySelector('[data-tab="documents"]').click();
 if(location.hash==="#charges")document.querySelector('[data-tab="charges"]').click();
 if(location.hash==="#controls")document.querySelector('[data-tab="controls"]').click();
 if(location.hash==="#orders")document.querySelector('[data-tab="orders"]').click();
 if(location.hash==="#reports")document.querySelector('[data-tab="reports"]').click();
 if(location.hash==="#dispatch")document.querySelector('[data-tab="dispatch"]').click();
 if(location.hash==="#area")document.querySelector('[data-tab="area"]').click();
 if(location.hash==="#occasions"||location.hash==="#advanced-rewards")document.querySelector('[data-tab="advanced-rewards"]').click();
 if(location.hash==="#offers"||location.hash==="#rewards")document.querySelector('[data-tab="rewards"]').click();
 if(location.hash==="#delivery")document.querySelector('[data-tab="delivery"]').click();
 if(location.hash==="#delivery-preview"){
  S("deliveryPreview").open=true;
  requestAnimationFrame(()=>S("deliveryPreview").scrollIntoView({block:"start"}));
 }
 if(location.hash==="#staff"||location.hash==="#delivery-preview")document.querySelector('[data-tab="staff"]').click();
 if(location.hash==="#payments")document.querySelector('[data-tab="payments"]').click();
 await Promise.all([loadCatalog(),readSettings().then(s=>{settings=s;initWhatsAppSettings(s);formSettings(s);fillDeliveryRules(s);formLogo(s);formVideo(s)}),metrics()]);if(location.hash==="#pack-review")S("packReview").open=true;
 if(location.hash==="#delivery-review")S("deliveryReview").open=true;
 if(location.hash==="#opening-stock")S("openingStock").open=true;
 if(location.hash==="#plan-preview"){
  S("planPreview").open=true;
  requestAnimationFrame(()=>S("planPreview").scrollIntoView({block:"start"}));
 }
 if(["#launch","#pack-review","#delivery-review","#opening-stock","#plan-preview"].includes(location.hash))document.querySelector('[data-tab="launch"]').click();}catch(e){message(err(e),"error");S("loading").textContent="Owner dashboard could not load.";}}
S("tabs").querySelectorAll("button[data-tab]").forEach(b=>b.addEventListener("click",async()=>{S("tabs").querySelectorAll("button").forEach(k=>k.classList.remove("active"));b.classList.add("active");b.scrollIntoView({block:"nearest",inline:"nearest"});document.querySelectorAll(".tabpanel").forEach(x=>x.classList.add("hide"));S("tab-"+b.dataset.tab).classList.remove("hide");resetAlert();if(b.dataset.tab==="documents")await refreshDocuments();if(b.dataset.tab==="charges")await refreshCharges();if(b.dataset.tab==="controls")await refreshControls();if(b.dataset.tab==="launch")await refreshLaunch();if(b.dataset.tab==="registrations")await loadRegistrations();if(b.dataset.tab==="dates")await loadDateSchedule();if(b.dataset.tab==="payments")await loadPaymentSettings();if(b.dataset.tab==="dispatch")await refreshDispatch();if(b.dataset.tab==="orders")await loadOrders();if(b.dataset.tab==="area")await mountAreaDesk(S("tab-area"),true);if(b.dataset.tab==="rewards"){await loadRewards();if(location.hash==="#offers")S("offerDesk").scrollIntoView({block:"start"});}if(b.dataset.tab==="support")await refreshSupport();if(b.dataset.tab==="reviews")await refreshReviews();if(b.dataset.tab==="homepage")await openHomeEditor();if(b.dataset.tab==="farm")await refreshFarm();if(b.dataset.tab==="purchases")await refreshPurchases();if(b.dataset.tab==="suppliers")await refreshSuppliers();if(b.dataset.tab==="harvest")await refreshHarvest();if(b.dataset.tab==="bottles")await refreshBottles();if(b.dataset.tab==="family")await refreshFamily();if(b.dataset.tab==="combos")await refreshCombos(b.dataset.stockPack);if(b.dataset.tab==="advanced-rewards"){await refreshAdvancedRewards();if(location.hash==="#occasions")S("occasionDesk").scrollIntoView({block:"start"});}if(b.dataset.tab==="staff")await refreshTeam();if(b.dataset.tab==="reports")await reports();}));
S("productSearchOwner").addEventListener("input",renderProductList);
S("productVisibility").addEventListener("change",renderProductList);
S("registrationSearch").addEventListener("input",renderRegistrations);
S("photo").addEventListener("change",()=>{
 const file=S("photo").files?.[0];
 if(file){S("removePhoto").checked=false;const url=URL.createObjectURL(file);previewProductPhoto(url,"Selected replacement photo");S("currentImage").querySelector("img")?.addEventListener("load",()=>URL.revokeObjectURL(url),{once:true});}
 else previewProductPhoto(catalog.products.find(x=>x.id===selected)?.image_url||null,"Current product photo");
});
S("removePhoto").addEventListener("change",()=>{
 if(S("removePhoto").checked){S("photo").value="";previewProductPhoto(null);}
 else previewProductPhoto(catalog.products.find(x=>x.id===selected)?.image_url||null,"Current product photo");
});
S("newProduct").addEventListener("click",()=>editProduct(null,true));
S("reload").addEventListener("click",loadCatalog);
S("productForm").addEventListener("submit",saveProduct);
S("deactivate").addEventListener("click",deactivate);
S("preferredDateForm").addEventListener("submit",addPreferredDate);
function formMilkTest(s){
 S("milkReading").value=s.milk_test_reading??"";
 S("milkDate").value=s.milk_test_date||todayIndia();
 S("milkEnabled").checked=!!s.milk_test_enabled;
}
async function saveMilkTest(e){
 e.preventDefault();const b=e.target.querySelector('button[type="submit"]');setBusy(b,true);
 try{
 const enabled=S("milkEnabled").checked, raw=val("milkReading"), reading=raw===""?null:Number(raw), date=val("milkDate")||null;
 if(reading!==null&&(!Number.isFinite(reading)||reading<=0||reading>100))throw new Error("Enter a valid lactometer reading between 0 and 100.");
 if(enabled&&(reading===null||date!==todayIndia()))throw new Error("Enter the actual reading and today's date to publish.");
 const result=await supabase.from("settings").update({milk_test_reading:reading,milk_test_date:date,milk_test_enabled:enabled}).eq("id",1).select("id").single();
 if(result.error)throw result.error;
 settings=await readSettings();formMilkTest(settings);message(enabled?"Reading saved. Select Milk Test in the daily card to show today’s result.":"Milk test saved and hidden.");
 }catch(e){message(err(e),"error");}finally{setBusy(b,false);}
}
S("milkTestForm").addEventListener("submit",saveMilkTest);
S("settingsForm").addEventListener("submit",saveSettings);
S("logoForm").addEventListener("submit",saveLogo);
S("resetLogo").addEventListener("click",resetLogo);
S("dailyVideoForm").addEventListener("submit",saveDailyVideo);
S("removeDailyVideo").addEventListener("click",removeDailyVideo);
S("loadRegistrations").addEventListener("click",loadRegistrations);
S("exportRegistrations").addEventListener("click",exportCSV);
S("loadOrders").addEventListener("click",loadOrders);
for(const id of ["orderSearch","orderStatus","orderDate","milkOrdersOnly"])S(id).addEventListener(id==="orderSearch"?"input":"change",()=>{if(!orderBusy)renderOrders();});
initLaunch((id,snapshot)=>{
 catalog=snapshot;
 S("productSearchOwner").value="";
 S("productVisibility").value="all";
 renderProductList();
 editProduct(id,true);
},(id,available)=>{
 const product=catalog.products.find(p=>p.id===id);
 if(product)product.availability=available;
 if(selected===id)S("available").checked=available;
},fee=>{
 if(settings)settings.delivery_fee=fee;
 syncQuickFee(fee);
});
S("paymentToLaunch").addEventListener("click",()=>document.querySelector('[data-tab="launch"]').click());
S("openOccasions").onclick=()=>{history.replaceState(null,"","#occasions");document.querySelector('[data-tab="advanced-rewards"]').click();};
S("openAdvancedRewards").onclick=()=>document.querySelector('[data-tab="advanced-rewards"]').click();initFarm();initPurchases();initSuppliers();initReviews();initHarvest();initBottles();initFamily();initCombos();initAdvancedRewards();initDocuments();initCharges(s=>{settings=s;fillDeliveryRules(s);});initControls(s=>{if(settings){settings.registration_open=s.registration_open;settings.ordering_open=s.ordering_open;settings.loyalty_earning_enabled=s.loyalty_earning_enabled;}});initRewards();initDeliveryRules();initTeam();initPaymentSettings();registerLogout();init();

import {supabase,$,esc,requireRole,fetchCatalog,readSettings,message,err,validUpload,fileExt,downloadPrivate,registerLogout,setBusy,money,todayIndia,readableDate} from "./farm-core.js";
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
 if(!url){
  slot.textContent="No uploaded product photo. The public catalogue uses illustrative artwork.";
  return;
 }
 const img=document.createElement("img");
 img.className="photo";
 img.style.cssText="width:180px;height:150px;object-fit:contain;background:#f4f7f1";
 img.src=url;
 img.alt=alt||"Current product photo";
 img.onerror=()=>{img.remove();slot.textContent="Photo could not be loaded. Replace or remove it below.";};
 slot.append(img);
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
  '<label class="field"><span>Available</span><input type="checkbox" '+(v.available?"checked":"")+' data-availability></label>'+
  '</div>').join(""):'<p class="muted">Add at least one size below to create the product.</p>';
 if(scrollToEditor)S("productForm").scrollIntoView({behavior:"smooth",block:"start"});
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
    available:price!==null&&row.querySelector("[data-availability]").checked};
  });
  const newSize=val("newSize"),newPrice=numberOrNull(val("newPrice"),"New size price");
  if(!selected&&!newSize)throw Error("Choose a size for your new product.");
  if(!newSize&&newPrice!==null)throw Error("Enter a new size for the new price.");
  const allNames=[...sizes.map(x=>x.size.toLowerCase()),...(newSize?[newSize.toLowerCase()]:[])];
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
   p_new_available:S("newAvailable").checked
  });
  if(response.error)throw response.error;
  uploadedPath=null;
  selected=response.data;
  await loadCatalog();
  message("Product and all sizes saved together. Customer ordering remains closed.");
 }catch(e){
  if(uploadedPath){
   const cleanup=await supabase.storage.from("product-images").remove([uploadedPath]);
   if(cleanup.error)console.warn("Unused product image needs manual cleanup",cleanup.error);
  }
  message("Product not saved: "+err(e),"error");
 }finally{setBusy(btn,false);}
}
async function deactivate(){if(!selected||!confirm("Hide this product from the public catalogue?"))return;const r=await supabase.from("products").update({active:false,availability:false}).eq("id",selected);if(r.error)message(err(r.error),"error");else{await loadCatalog();message("Product deactivated.");}}
function formSettings(s){S("tagline").value=s.tagline||"";S("phone").value=s.phone||"";S("whatsapp").value=s.whatsapp||"";S("businessEmail").value=s.email||"";S("target").value=s.registration_target||50;S("offerText").value=s.offer_text||"";S("deliveryFee").value=s.delivery_fee??"";S("trialPrice").value=s.trial_price??"";S("monthPrice").value=s.monthly_price??"";S("yearPrice").value=s.annual_price??"";S("registrationOpen").checked=!!s.registration_open;S("reconfirmationOpen").checked=!!s.launch_announced;}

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
function formLogo(s){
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
  box.textContent="🌱  Default Devi Krupa farm logo";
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
 if(!confirm("Restore the original sprout logo on the website?"))return;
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
async function saveSettings(e){e.preventDefault();const b=e.target.querySelector('button[type="submit"]');setBusy(b,true);try{const num=id=>val(id)===""?null:Number(val(id));const payload={tagline:val("tagline"),phone:val("phone")||null,whatsapp:val("whatsapp")||null,email:val("businessEmail")||null,registration_target:Number(val("target")),offer_text:val("offerText")||null,delivery_fee:num("deliveryFee"),trial_price:num("trialPrice"),monthly_price:num("monthPrice"),annual_price:num("yearPrice"),registration_open:S("registrationOpen").checked,launch_announced:S("reconfirmationOpen").checked};const r=await supabase.from("settings").update(payload).eq("id",1);if(r.error)throw r.error;settings=await readSettings();message("Website settings saved. Checkout remains closed.");}catch(e){message(err(e),"error");}finally{setBusy(b,false);}}

const DATE_PRODUCT_ORDER=["Mutton","Fish","Live Chicken"];
async function loadDateSchedule(){
 try{
  if(!catalog.products.length)catalog=await fetchCatalog();
  const [fetched,interests]=await Promise.all([
   supabase.from("product_available_dates").select("id,product_id,available_on").order("available_on",{ascending:true}),
   supabase.from("interest_lines").select("registration_id,variant_id,preferred_date")
  ]);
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
  field.innerHTML=eligible.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name_en)+'</option>').join("");
  if(eligible.some(p=>p.id===old))field.value=old;
  S("newPreferredDate").min=todayIndia();
  S("preferredDateList").innerHTML=eligible.length?eligible.map(p=>{
   const dates=catalog.dates.filter(d=>d.product_id===p.id);
   return '<h3 style="margin:16px 0 8px">'+esc(p.name_en)+'</h3>'+
     (dates.length?dates.map(d=>
       '<div class="item" style="flex-wrap:wrap"><span>'+esc(readableDate(d.available_on))+
       (d.available_on<todayIndia()?' · Past':'')+' · '+affectedCount(d)+' customer request(s)</span>'+
       '<label class="field" style="min-width:150px">Change date<input type="date" value="'+esc(d.available_on)+'" min="'+todayIndia()+'" data-edit-date="'+esc(d.id)+'"></label>'+
       '<button type="button" class="button secondary" data-change-date="'+esc(d.id)+'">Save change</button>'+
       '<button type="button" class="button secondary" data-remove-date="'+esc(d.id)+'">Remove</button></div>'
      ).join(""):'<p class="muted">No preferred dates published.</p>');
  }).join(""):'<p class="muted">Mark a product as requiring a preferred date under Products & Prices first.</p>';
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


function registrationSearchText(r,p){
 const choices=(regInterestMap.get(r.id)||[]).map(x=>x.label).join(" ");
 return [p.first_name,p.last_name,p.email,p.phone,r.delivery_address,r.area,r.pin_code,
  r.response,r.comments,choices].filter(Boolean).join(" ").toLowerCase();
}
function renderRegistrations(){
 const filter=val("registrationSearch").toLowerCase();
 const pmap=new Map(profiles.map(p=>[p.id,p]));
 visibleRegRows=regRows.filter(r=>!filter||registrationSearchText(r,pmap.get(r.user_id)||{}).includes(filter));
 const target=Number(settings?.registration_target||0);
 S("registrationStats").innerHTML='<p><b>'+visibleRegRows.length+'</b> of <b>'+regRows.length+
  '</b> pre-launch registrations shown'+(target?' · target <b>'+target+'</b>':'')+
  ' · <b>'+regRows.filter(r=>r.response==="interested").length+'</b> reconfirmed as interested</p>';
 S("registrationTable").innerHTML=visibleRegRows.length?
  '<table><thead><tr><th>Customer</th><th>Area / PIN</th><th>Requested products and preferred dates</th><th>Response</th><th>Attachments</th></tr></thead><tbody>'+
  visibleRegRows.map(r=>{
   const pr=pmap.get(r.user_id)||{};
   const interests=(regInterestMap.get(r.id)||[]).map(i=>i.label);
   return '<tr><td>'+esc([pr.first_name,pr.last_name].filter(Boolean).join(" "))+
    '<br>'+esc(pr.email||"")+'<br>'+esc(pr.phone||"")+
    '<br><small>'+esc(r.delivery_address)+'</small></td>'+
    '<td>'+esc(r.area)+'<br>'+esc(r.pin_code)+'</td>'+
    '<td>'+esc(interests.join(", ")||"None saved")+'</td>'+
    '<td>'+esc(r.response||"Not reconfirmed")+'</td>'+
    '<td><button type="button" class="button secondary sm" data-file="'+esc(r.document_path)+
    '" data-bucket="registration-documents">Document</button>'+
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
   supabase.from("variants").select("id,product_id,size")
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
   list.push({label,product:name,size:v?.size||"",quantity:l.quantity,date:l.preferred_date||""});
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
 const header=["Name","Email","Phone","Address","Area","PIN","Products and sizes","Preferred dates","Response","Registered"];
 const pmap=new Map(profiles.map(p=>[p.id,p]));
 const rows=visibleRegRows.map(r=>{
  const p=pmap.get(r.user_id)||{},interest=regInterestMap.get(r.id)||[];
  return [[p.first_name,p.last_name].filter(Boolean).join(" "),p.email,p.phone,
   r.delivery_address,r.area,r.pin_code,
   interest.map(i=>i.product+" / "+i.size+" × "+i.quantity).join("; "),
   interest.filter(i=>i.date).map(i=>i.product+" / "+i.size+": "+i.date).join("; "),
   r.response||"Not reconfirmed",r.registered_at];
 });
 const content="\uFEFF"+[header,...rows].map(row=>row.map(safeCell).join(",")).join("\r\n");
 const blob=new Blob([content],{type:"text/csv;charset=utf-8"});
 const a=document.createElement("a");
 a.href=URL.createObjectURL(blob);
 a.download="devi-krupa-prelaunch-interest-"+todayIndia()+".csv";
 a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
async function loadOrders(){const [a,b,vs]=await Promise.all([supabase.from("orders").select("*").order("created_at",{ascending:false}),supabase.from("payments").select("*"),supabase.from("vehicles").select("*")]);for(const x of [a,b,vs])if(x.error){message(err(x.error),"error");return;}orders=a.data||[];vehicles=vs.data||[];const pays=b.data||[];const users=await supabase.from("user_roles").select("user_id,role").eq("role","delivery");if(users.error){message(err(users.error),"error");return;}drivers=users.data||[];
S("ordersTable").innerHTML=orders.length?'<table><thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Payment</th><th>Delivery</th><th>Actions</th></tr></thead><tbody>'+orders.map(o=>{let ps=pays.filter(p=>p.order_id===o.id);return '<tr><td>'+esc(o.id.slice(0,8))+'<br>'+esc(o.status)+'</td><td>'+esc(o.delivery_address)+'<br>'+esc(o.delivery_date)+' · '+esc(o.delivery_slot)+'</td><td>'+money(o.total_amount)+'</td><td>'+esc(o.payment_status)+'<br>'+ps.map(p=>esc(p.method+' '+(p.reference||""))).join("<br>")+'</td><td><select data-driver="'+esc(o.id)+'"><option value="">Driver</option>'+drivers.map(d=>'<option value="'+esc(d.user_id)+'" '+(d.user_id===o.driver_id?"selected":"")+'>'+esc(profiles.find(p=>p.id===d.user_id)?.email||d.user_id.slice(0,8))+'</option>').join("")+'</select><select data-vehicle="'+esc(o.id)+'"><option value="">Vehicle</option>'+vehicles.map(v=>'<option value="'+esc(v.id)+'" '+(o.vehicle_id===v.id?"selected":"")+'>'+esc(v.plate_number)+'</option>').join("")+'</select></td><td><button class="button secondary sm" data-accept="'+esc(o.id)+'">Accept</button> <button class="button secondary sm" data-verify="'+esc(o.id)+'">Verify payment</button> <button class="button secondary sm" data-assign="'+esc(o.id)+'">Assign</button></td></tr>'}).join("")+'</tbody></table>':'<p>No customer orders. Ordering is currently closed.</p>';
S("ordersTable").querySelectorAll("[data-accept]").forEach(b=>b.addEventListener("click",async()=>{const r=await supabase.from("orders").update({status:"accepted"}).eq("id",b.dataset.accept).eq("status","pending_review");if(r.error)message(err(r.error),"error");else{message("Order accepted.");loadOrders();}}));
S("ordersTable").querySelectorAll("[data-verify]").forEach(b=>b.addEventListener("click",async()=>{const id=b.dataset.verify;const list=pays.filter(p=>p.order_id===id);if(!list.length){message("Cannot verify: no payment record exists.","error");return;}if(!confirm("Have you independently checked the actual receipt/UPI settlement for this order?"))return;const p=list[0];if(p.status==="verified"){message("Already verified.");return;}const result=await supabase.from("payments").update({status:"verified",verified_at:new Date().toISOString(),verified_by:(await supabase.auth.getUser()).data.user.id}).eq("id",p.id);if(result.error){message(err(result.error),"error");return;}const upd=await supabase.from("orders").update({payment_status:"verified",status:"payment_verified"}).eq("id",id);if(upd.error)message(err(upd.error),"error");else{message("Payment manually verified.");loadOrders();}}));
S("ordersTable").querySelectorAll("[data-assign]").forEach(b=>b.addEventListener("click",async()=>{const id=b.dataset.assign;const drv=S("ordersTable").querySelector('[data-driver="'+id+'"]').value,vehicle=S("ordersTable").querySelector('[data-vehicle="'+id+'"]').value;const o=orders.find(x=>x.id===id);if(!drv||!vehicle){message("Assign both a driver and vehicle.","error");return;}if(!["verified","paid_cash"].includes(o.payment_status)){message("Verify payment before assigning the driver.","error");return;}const r=await supabase.from("orders").update({driver_id:drv,vehicle_id:vehicle,status:"assigned"}).eq("id",id);if(r.error)message(err(r.error),"error");else{message("Driver and vehicle assigned.");loadOrders();}}));}
async function staff(){const [pr,rs,vs]=await Promise.all([supabase.from("profiles").select("id,email,first_name,last_name"),supabase.from("user_roles").select("*"),supabase.from("vehicles").select("*")]);for(const x of [pr,rs,vs])if(x.error){message(err(x.error),"error");return;}profiles=pr.data||[];drivers=(rs.data||[]).filter(x=>x.role==="delivery");vehicles=vs.data||[];S("staffUser").innerHTML='<option value="">Select verified staff account</option>'+profiles.filter(p=>!(rs.data||[]).some(r=>r.user_id===p.id)).map(p=>'<option value="'+esc(p.id)+'">'+esc((p.email||"")+" "+(p.first_name||""))+'</option>').join("");S("staffList").innerHTML='<h3>Existing delivery staff</h3>'+(drivers.map(d=>'<div class="item">'+esc(profiles.find(p=>p.id===d.user_id)?.email||d.user_id)+'</div>').join("")||'<p class="muted">No delivery staff yet.</p>');S("vehicleList").innerHTML='<h3>Registered vehicles</h3>'+(vehicles.map(v=>'<div class="item"><span>'+esc(v.plate_number)+' · '+esc(v.description||"")+'</span><span class="tag">'+(v.active?"Active":"Inactive")+'</span></div>').join("")||'<p class="muted">No vehicles yet.</p>');}
async function reports(){const [a,b,c]=await Promise.all([supabase.from("interest_lines").select("variant_id,quantity"),supabase.from("registrations").select("area,pin_code"),supabase.from("payments").select("amount,status")]);if(a.error||b.error||c.error){message("Unable to load reports.","error");return;}const quantities=new Map();for(const r of a.data||[]){quantities.set(r.variant_id,(quantities.get(r.variant_id)||0)+Number(r.quantity));}S("reportStats").innerHTML=[["Registrations",(b.data||[]).length],["Interest units",[...quantities.values()].reduce((s,x)=>s+x,0)],["Verified revenue",money((c.data||[]).filter(p=>p.status==="verified").reduce((s,p)=>s+Number(p.amount),0))]].map(x=>'<div class="stat"><span>'+esc(x[0])+'</span><b>'+esc(x[1])+'</b></div>').join("");const demand=[...quantities].sort((a,b)=>b[1]-a[1]).map(([id,qty])=>{const v=catalog.variants.find(x=>x.id===id),p=catalog.products.find(x=>x.id===v?.product_id);return '<div class="item">'+esc(p?.name_en||"Product")+' · '+esc(v?.size||"")+' <strong>'+qty+'</strong></div>'}).join("");S("demand").innerHTML='<h3>Product demand</h3>'+(demand||'<p class="muted">No registrations yet.</p>');}
async function init(){try{const user=await requireRole("owner");S("loading").classList.add("hide");if(!user){S("loading").classList.remove("hide");S("loading").innerHTML='<h3>Owner access required</h3><p>Sign in with your owner account. The owner role must be assigned securely in Supabase after verifying your account.</p><a class="button" href="account.html?next=owner.html">Owner sign in</a>';return;}S("dashboard").classList.remove("hide");await Promise.all([loadCatalog(),readSettings().then(s=>{settings=s;formSettings(s);formLogo(s);formVideo(s)}),metrics()]);}catch(e){message(err(e),"error");S("loading").textContent="Owner dashboard could not load.";}}
S("tabs").querySelectorAll("button[data-tab]").forEach(b=>b.addEventListener("click",async()=>{S("tabs").querySelectorAll("button").forEach(k=>k.classList.remove("active"));b.classList.add("active");document.querySelectorAll(".tabpanel").forEach(x=>x.classList.add("hide"));S("tab-"+b.dataset.tab).classList.remove("hide");resetAlert();if(b.dataset.tab==="registrations")await loadRegistrations();if(b.dataset.tab==="dates")await loadDateSchedule();if(b.dataset.tab==="orders")await loadOrders();if(b.dataset.tab==="staff")await staff();if(b.dataset.tab==="reports")await reports();}));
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
S("settingsForm").addEventListener("submit",saveSettings);
S("logoForm").addEventListener("submit",saveLogo);
S("resetLogo").addEventListener("click",resetLogo);
S("dailyVideoForm").addEventListener("submit",saveDailyVideo);
S("removeDailyVideo").addEventListener("click",removeDailyVideo);
S("loadRegistrations").addEventListener("click",loadRegistrations);
S("exportRegistrations").addEventListener("click",exportCSV);
S("loadOrders").addEventListener("click",loadOrders);
S("refreshReports").addEventListener("click",reports);
S("grantDelivery").addEventListener("click",async()=>{const id=S("staffUser").value;if(!id){message("Select an existing employee.","error");return;}if(!confirm("Grant delivery-staff access to this account?"))return;const r=await supabase.from("user_roles").insert({user_id:id,role:"delivery"});if(r.error)message(err(r.error),"error");else{message("Delivery role granted.");staff();}});
S("vehicleForm").addEventListener("submit",async e=>{e.preventDefault();const plate=val("plate"),description=val("vehicleDesc");const r=await supabase.from("vehicles").insert({plate_number:plate,description});if(r.error)message(err(r.error),"error");else{e.target.reset();message("Vehicle added.");staff();}});
registerLogout();init();

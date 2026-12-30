import {supabase,esc,todayIndia,money,readSettings} from "./farm-core.js";
import {api,btn,form,field,area,num,choose,table,saveFile,printBlock} from "./service-ui.js";
import {villagePhoto,photoFor,checkProductText} from "./village-photos.js?v=20261230d";
import qrcode from "./assets/vendor/qrcode-generator-2.0.4.js";
const logo="./assets/install/icon-512.png";
const permanent="https://devikrupaorganicfarm.in";
const target=()=>new URL("register.html",location.href).href;
const blob=c=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error("Could not export image.")),"image/png"));
async function image(src){
 const pic=new Image();pic.crossOrigin="anonymous";pic.src=src;await pic.decode();return pic;
}
function canvas(w,h=w){const c=document.createElement("canvas");c.width=w;c.height=h;return c}
function labelForm(state,d){
 const products=state.products.filter(p=>p.category_id===11||/milk/i.test(p.name_en));
 const s=state.settings;
 return form("label",choose("product","Milk or pickle",products.map(p=>[p.id,p.name_en]),d.product)+
 num("width","Width · mm",d.width||110,45,1,210)+num("height","Height · mm",d.height||105,35,1,290)+
 field("net","Net quantity including unit","text",d.net)+num("mrp","MRP incl. all taxes · ₹",d.mrp,0.01)+
 field("unit","Unit sale price if applicable","text",d.unit,'maxlength=50')+
 field("batch","Batch / lot","text",d.batch)+field("packed","Packed on","date",d.packed||todayIndia())+
 field("expiry","Use by","date",d.expiry)+field("storage","Storage instructions","text",d.storage)+
 field("licence","Applicable FSSAI number","text",d.licence,'required pattern="[0-9]{14}"')+
 area("maker","Manufacturer / packer and full address",d.maker)+field("contact","Consumer care", "text",d.contact||[s.phone,s.email].filter(Boolean).join(" · "))+
 area("ingredients","Ingredients in descending order",d.ingredients)+field("allergens","Allergen declaration","text",d.allergens)+
 area("nutrition","Nutrition facts and serving size",d.nutrition)+area("declarations","Other required declarations and origin",d.declarations),
 "Preview label");
}
export function studio(f,state,toggle){
 const logs=state.logs.filter(x=>x.feature===f),r=state.rules[f],d=logs[0]?.detail||{};
 if(f==="branding")return `<p>This icon is used when customers add the shop to their Home Screen. Owner Desk and Delivery Desk keep their separate icons and start pages.</p>
 <img width="110" height="110" style="border-radius:22%;object-fit:contain" alt="Current app logo" src="${esc(r.on?supabase.storage.from("product-images").getPublicUrl("branding/"+r.data.path+"-192.png").data.publicUrl:logo)}">
 <p><a href="./" target="_blank" rel="noopener">Open customer website</a></p>
 <details><summary>Home Screen still shows an old logo?</summary>
 <p>Wait a minute after publishing and reopen the customer website. On iPhone, remove the old customer shortcut, open the website in Safari, tap Share, then Add to Home Screen. Check the preview before adding. Keep the separate Owner Desk shortcut.</p>
 <p>On Android or a computer, reopen the installed app while online. If the old icon persists, reinstall it from the shop in Chrome or Edge. Keep site data when prompted.</p></details>
 <h3>Choose a replacement</h3>
 ${state.settings.logo_url?btn("Preview website logo","header-icon"):""}
 ${form("icon",field("icon","PNG, JPG or WebP · 512–4096 px on the longest side, up to 4 MB","file","","required accept='image/png,image/jpeg,image/webp'"),"Preview replacement")}
 <div data-output></div>${r.on?btn("Restore original logo","disable"):""}`;
 if(!r.on)return toggle;
 if(f==="qr")return toggle+`<p>${location.origin===permanent?"Verify the final registration page on a second device before printing.":"TEST ONLY · Do not print this address on permanent packaging or pamphlets."}</p>
 <p>${esc(target())}</p>${btn("Generate registration QR","qr")}<div data-output></div>`;
 if(f==="labels")return toggle+'<p class="svc-note">Print a proof for review. Confirm dimensions, minimum type size, declarations and all required official symbols with a compliance professional before commercial use. The generator adds no certification marks.</p>'+
 labelForm(state,d)+'<div data-output></div>';
 const published=state.packs.filter(v=>v.ready);
 const milk=state.settings.milk_test_enabled&&state.settings.milk_test_date===todayIndia()?state.settings.milk_test_reading:null;
 const harvest=state.harvest?.enabled&&state.harvest.harvest_day===todayIndia()?state.harvest.product_ids:[];
 const reminder=logs.some(x=>x.day===todayIndia())?"A draft was prepared today.":"Today’s Status has not been prepared.";
 return toggle+`<p class="svc-note">${reminder} · ${todayIndia()} IST. Sharing always requires your approval. Choose WhatsApp and then My Status on your device.</p>
 ${form("status",choose("topic","Status type",["Announcement","Offer","Harvest","Milk test"],d.topic||"Announcement")+
 choose("product","Village photograph",state.products.filter(p=>p.active&&(villagePhoto(p.name_en)||p.image_url)).map(p=>[p.id,p.name_en]),d.product)+
 choose("language","Caption",["English","తెలుగు"],d.language||"English")+
 area("en","English caption",d.en,'maxlength=160')+area("te","తెలుగు",d.te,'maxlength=160'),"Preview and save private draft")}
 <p>${published.length} available packs · ${harvest.length} harvest selections · ${milk!=null?"milk reading on file":"no published milk reading today"}</p>
 <div data-output></div><h3>Private history</h3>${table(["Day","Type","Caption"],logs.map(x=>[x.day,x.detail.topic,x.detail.language==="English"?x.detail.en:x.detail.te]))}`;
}
async function statusCard(d,state){
 const p=state.products.find(p=>p.id===d.product),s=await readSettings();
 checkProductText(p.name_en,p.name_te,d.en,d.te);
 const ready=state.packs.filter(v=>v.ready&&v.product_id===p.id);
 const te=d.language==="తెలుగు",price=ready[0],caption=te?d.te:d.en;
 if(!caption)throw Error("Enter a caption in the selected language.");
 if(d.topic==="Offer"&&!price)throw Error("Set an available price before creating a product offer.");
 if(d.topic==="Harvest"&&(!price||!state.harvest?.enabled||state.harvest.harvest_day!==todayIndia()||!state.harvest.product_ids.includes(p.id)))throw Error("Select a product in today’s published harvest.");
 if(d.topic==="Milk test"&&(!/milk/i.test(p.name_en)||!s.milk_test_enabled||s.milk_test_date!==todayIndia()||s.milk_test_reading==null))throw Error("Select milk and publish today’s reading first.");
 const src=/^https:\/\//i.test(p.image_url||"")?p.image_url:photoFor(p.name_en,s.product_logos_enabled);
 const photo=await image(src);
 const c=canvas(1080,1920),g=c.getContext("2d");
 g.fillStyle="#163c2b";g.fillRect(0,0,1080,1920);
 const l=Math.min(photo.width,photo.height);
 g.drawImage(photo,(photo.width-l)/2,(photo.height-l)/2,l,l,0,0,1080,1080);
 g.fillStyle="#f5d58e";g.font="bold 38px sans-serif";g.fillText("DEVI KRUPA ORGANIC FARMS    /    "+todayIndia(),62,1160,950);
 g.fillStyle="#fff9eb";g.font="bold 76px serif";g.fillText(te?p.name_te:p.name_en,60,1275,960);
 g.fillStyle="#eed499";g.font="bold 44px sans-serif";
 const detail=d.topic==="Milk test"?(te?"లాక్టోమీటర్ ":"Lactometer ")+s.milk_test_reading:
  price?price.size+"   ·   "+money(price.price)+(s.ordering_open?"":te?"   ·   ఆర్డర్లు మూసివేయబడ్డాయి":"   ·   Orders closed"):(te?"ప్రస్తుతం అందుబాటులో లేదు":"Currently unavailable");
 g.fillText(detail,62,1365,950);
 g.font="46px sans-serif";g.fillStyle="#fff9eb";let y=1480,line="";
 for(const word of caption.split(/\s+/)){
  if(g.measureText(word).width>950)throw Error("Shorten the longest word.");
  if(g.measureText(line+word).width>950){g.fillText(line,62,y);y+=70;line=""}
  line+=word+" ";
 }
 if(y>1760)throw Error("Shorten the caption to fit the graphic.");
 g.fillText(line,62,y);g.fillStyle="#e2bf76";g.fillRect(62,1820,945,2);
 g.font="36px sans-serif";g.fillText("MANCHERIAL  ·  TELANGANA",62,1880);
 return c;
}
function proof(d,state){
 const p=state.products.find(x=>x.id===d.product);if(!p||d.expiry<=d.packed)throw Error("Check product and use-by date.");
 checkProductText(p.name_en,...Object.values(d));
 const template=document.createElement("div");template.className="services";
 template.innerHTML=`<div class="svc-label" style="width:${Number(d.width)}mm;height:${Number(d.height)}mm">
 <span style="float:left;width:18mm;height:18mm;margin-right:2mm;overflow:hidden;border-radius:50%"><img style="float:none;display:block;max-width:none;width:23.2mm;height:auto;margin:-1.6mm 0 0 -2.85mm" src="./assets/mother-and-cow-reference.webp" alt=""></span><b>Devi Krupa Organic Farms</b><h3>${esc(p.name_en)}</h3>
 <p>Net quantity ${esc(d.net)} · MRP ${esc(money(d.mrp))} incl. all taxes · ${esc(d.unit)}</p>
 <p>Batch ${esc(d.batch)} · Packed ${esc(d.packed)} · Use by ${esc(d.expiry)}</p>
 <p>Ingredients — ${esc(d.ingredients)}</p><p>Allergens — ${esc(d.allergens)}</p>
 <p>${esc(d.nutrition)}</p><p>${esc(d.storage)}</p><p>${esc(d.declarations)}</p>
 <p>Manufactured / packed by ${esc(d.maker)}</p><p>Consumer care · ${esc(d.contact)}</p>
 <p>FSSAI No. ${esc(d.licence)}</p></div>`;
 return template;
}
export async function studioAction(f,a,d,state,save,$,formEl){
 const out=$("[data-output]");
 if(a==="icon"||a==="header-icon"){
  out.replaceChildren();delete out.icons;
  let file=d.icon;
  if(a==="header-icon"){
   const url=state.settings.logo_url;
   if(!/^https:\/\/vtvephfhepofkqvvsjwz\.supabase\.co\/storage\/v1\/object\/public\/product-images\/branding\/[\da-f-]+\.(?:png|jpg|jpeg|webp)$/i.test(url))throw Error("Choose the original logo file below.");
   const res=await fetch(url,{credentials:"omit",redirect:"error"});
   if(!res.ok)throw Error("Could not read the website logo. Choose a file instead.");
   file=await res.blob();
  }
  if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>4194304)throw Error("Choose a PNG, JPEG or WebP up to 4 MB.");
  const pic=await createImageBitmap(file);
  const edge=Math.max(pic.width,pic.height);
  if(edge<512||edge>4096||Math.min(pic.width,pic.height)<128){pic.close();throw Error("Choose a logo 512–4096 px on its longest side and at least 128 px on the shorter side.")}
  const icons={};
  for(const [key,size,pad] of [["192",192,0],["512",512,0],["mask",512,64]]){
   const c=canvas(size),g=c.getContext("2d");g.fillStyle="white";g.fillRect(0,0,size,size);
   const scale=(size-2*pad)/edge,w=pic.width*scale,h=pic.height*scale;
   g.drawImage(pic,(size-w)/2,(size-h)/2,w,h);icons[key]=c;
  }
  pic.close();out.replaceChildren(icons["192"]);out.icons=icons;out.insertAdjacentHTML("beforeend",btn("Publish app logo","upload"));
 }else if(a==="upload"){
  if(!out.icons)throw Error("Preview the new logo before publishing.");
  const path=crypto.randomUUID();
  for(const [key,c] of Object.entries(out.icons)){
   const {error}=await supabase.storage.from("product-images").upload("branding/"+path+"-"+key+".png",await blob(c),{contentType:"image/png",upsert:false});
   if(error)throw Error("Upload incomplete. Existing logo retained.");
  }
  await save({path});return true;
 }else if(a==="qr"){
  const code=qrcode(0,"M");code.addData(target());code.make();
  const size=code.getModuleCount(),c=canvas((size+8)*16),g=c.getContext("2d");
  g.fillStyle="white";g.fillRect(0,0,c.width,c.height);g.fillStyle="black";
  for(let x=0;x<size;x++)for(let y=0;y<size;y++)if(code.isDark(y,x))g.fillRect((x+4)*16,(y+4)*16,16,16);
  out.replaceChildren(c);out.svg=code.createSvgTag(16,64);
  out.insertAdjacentHTML("beforeend",btn("Download PNG","png")+btn("Download SVG","svg"));
 }else if(a==="svg"||a==="png"){
  saveFile(a==="svg"?new Blob([out.svg],{type:"image/svg+xml"}):await blob(out.querySelector("canvas")),(location.origin===permanent?"registration":"TEST-registration")+"."+a);
 }else if(a==="label"){
  const el=proof(d,state);out.replaceChildren(el);out.label=d;
  const scroll=document.createElement("div");scroll.style.overflow="auto";scroll.append(el);out.append(scroll);
  out.insertAdjacentHTML("beforeend",btn("Approve and print proof","proof"));
 }else if(a==="proof"){
  const l=out.querySelector(".svc-label");
  await l.querySelector("img").decode();
  if(l.scrollHeight>l.clientHeight+1||l.scrollWidth>l.clientWidth+1)throw Error("Text exceeds the label. Increase its dimensions.");
  if(!state.documents.some(x=>x.kind==="fssai"&&x.ref===out.label.licence&&x.issue&&x.issue<=todayIndia()&&x.expiry>=todayIndia()))throw Error("Link a current matching FSSAI certificate in Documents before printing.");
  if(!confirm("Have you checked the batch, ingredients, licence, mandatory symbols and declarations with a compliance adviser?"))return;
  await api("record",{feature:f,data:out.label});printBlock(l.parentElement);
 }else if(a==="status"){
  const c=await statusCard(d,state);await api("record",{feature:f,data:d});
  out.replaceChildren(c);out.shareFile=new File([await blob(c)],"Devi-Krupa-"+todayIndia()+".png",{type:"image/png"});
  out.insertAdjacentHTML("beforeend",btn("Approve & download","download")+(navigator.canShare?.({files:[out.shareFile]})?btn("Approve & share","share"):""));
 }else if(a==="download")saveFile(out.shareFile,out.shareFile.name);
 else if(a==="share")await navigator.share({files:[out.shareFile]});
 return false;
}

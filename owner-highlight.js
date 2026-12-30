import {supabase,validUpload} from "./farm-core.js";
const labels={milk:"Milk Test",quote:"Daily Quote Image",image:"Other Image",hidden:"Hidden"};
async function prepare(file){
 validUpload(file,["image/jpeg","image/png","image/webp"]);
 const src=URL.createObjectURL(file),pic=new Image();
 try{
  pic.src=src;
  try{await pic.decode()}catch{throw Error("Select a readable JPG, PNG or WebP.")}
  const w=pic.naturalWidth,h=pic.naturalHeight;
  if(!w||!h||w*h>24000000||Math.max(w,h)>8192)throw Error("Choose an image up to 24 megapixels and 8192 pixels per side.");
  const c=document.createElement("canvas");
  for(const edge of [1000,760,540,360]){
   const scale=Math.min(1,edge/Math.max(w,h));
   c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));
   const ctx=c.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(pic,0,0,c.width,c.height);
   const data=c.toDataURL("image/jpeg",0.88);
   if(data.startsWith("data:image/jpeg;base64,")&&data.length<273000)return data;
  }
  throw Error("Choose a smaller or simpler image.");
 }finally{URL.revokeObjectURL(src)}
}
export function startHighlight(){
 const el=id=>document.getElementById(id);
 const mode=el("cardMode"),file=el("cardFile"),preview=el("cardPreview"),status=el("cardState");
 let card=null,src="",saving=false,attempt=0;
 const note=msg=>{status.textContent=(card?"Current display · "+labels[card.mode]+". ":"")+msg};
 function show(){
  attempt++;file.value="";
  const k=mode.value,saved=card.images[k],media=["quote","image"].includes(k);
  el("cardMedia").hidden=!media;el("cardAlt").required=media;
  el("removeCard").hidden=!saved;
  el("publishCard").disabled=false;el("publishCard").textContent=media?"Publish image":"Save display";
  el("cardAlt").value=saved?.alt||"";el("cardEn").value=saved?.en||"";el("cardTe").value=saved?.te||"";
  src=saved?.src||"";preview.hidden=!src;
  if(src)preview.src=src;else preview.removeAttribute("src");
 }
 async function act(op,slot=null,item=null){
  if(saving)return;
  saving=true;el("highlightFields").disabled=true;el("reloadCard").disabled=true;
  attempt++;note(op==="read"?"Loading…":"Saving…");
  try{
   const {data,error}=await supabase.rpc("owner_highlight",{op,expected:card?.revision||null,slot,item});
   if(error||!data?.revision)throw Error(error?.code==="P0001"?error.message:"Unable to verify the card. Reload saved card before retrying.");
   card=data;mode.value=data.mode;show();
   note((op==="read"?"":op==="remove"?"Image removed. ":"Saved. ")+(card.mode==="milk"?"Only a published reading dated today is shown.":""));
  }catch(e){note(e.message)}
  finally{saving=false;el("highlightFields").disabled=!card;el("reloadCard").disabled=false}
 }
 mode.onchange=()=>{show();note("Preview only. Save to change the homepage.")};
 file.onchange=async()=>{
  const f=file.files[0];if(!f)return;
  const n=++attempt;src="";preview.hidden=true;el("publishCard").disabled=true;
  try{
   const value=await prepare(f);if(n!==attempt)return;
   src=value;preview.src=value;preview.hidden=false;note("Preview only. Add a description and publish when ready.");
   el("publishCard").disabled=false;
  }catch(e){if(n===attempt){file.value="";note(e.message)}}
 };
 el("highlightForm").onsubmit=e=>{
  e.preventDefault();
  const k=mode.value;
  if(k==="milk"||k==="hidden")return void act("show",k);
  const alt=el("cardAlt").value.trim();
  if(!src||!alt){note("Choose an image and add a description first.");return}
  void act("show",k,{src,alt,en:el("cardEn").value.trim(),te:el("cardTe").value.trim()});
 };
 el("removeCard").onclick=()=>{
  if(confirm("Remove this saved image? If it is live, the card will be hidden. Your milk test is kept."))void act("remove",mode.value);
 };
 el("hideCard").onclick=()=>act("show","hidden");
 el("restoreCard").onclick=()=>act("show","milk");
 el("reloadCard").onclick=()=>act("read");
 supabase.auth.onAuthStateChange(event=>{
  if(event==="SIGNED_OUT"){attempt++;card=null;src="";el("highlightForm").reset();preview.removeAttribute("src");el("highlightFields").disabled=true}
 });
 void act("read");
}

// Re-encode only the image pixels, so the uploaded copy carries no camera GPS metadata.
const prepared=new WeakMap();
export async function parcelPhoto(source){
 if(!source||!["image/jpeg","image/png","image/webp"].includes(source.type))throw Error("Select a JPEG, PNG or WebP photo.");
 if(source.size>25*1024*1024)throw Error("Choose a photo smaller than 25 MB.");
 const img=new Image(),url=URL.createObjectURL(source);
 try{
  img.src=url;
  try{await img.decode();}catch{throw Error("This photo could not be opened. Retake it or choose a different photo.");}
  const w=img.naturalWidth,h=img.naturalHeight;
  if(!w||!h)throw Error("Choose a valid parcel photo.");
  const scale=Math.min(1,1920/Math.max(w,h)),canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  const context=canvas.getContext("2d");
  context.fillStyle="#fff";context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(img,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.86));
  if(!blob||blob.size>5*1024*1024)throw Error("Try a smaller photo. Proof must fit within 5 MB.");
  return new File([blob],"delivery.jpg",{type:"image/jpeg"});
 }finally{URL.revokeObjectURL(url);}
}
export function proofFor(form){
 return prepared.get(form)?.file;
}
export function bindPhoto(form){
 const input=form.elements.photo,img=form.querySelector("[data-preview]"),hint=form.querySelector("[data-photo-hint]");
 const retake=form.querySelector("[data-retake]");
 function clear(){
  const old=prepared.get(form);if(old?.url)URL.revokeObjectURL(old.url);
  prepared.delete(form);img.removeAttribute("src");img.hidden=retake.hidden=true;
  input.setCustomValidity("");hint.textContent="";
 }
 input.onchange=async()=>{
  clear();const source=input.files?.[0];if(!source)return;
  hint.textContent="Preparing your photo…";
  const entry={};prepared.set(form,entry);
  try{
   const file=await parcelPhoto(source);
   if(prepared.get(form)!==entry||!form.isConnected)return;
   entry.file=file;entry.url=URL.createObjectURL(file);
   img.src=entry.url;img.hidden=retake.hidden=false;
   hint.textContent="Check the parcel is visible before saving. Photo ready · "+Math.ceil(file.size/1024)+" KB";
  }catch(e){
   if(prepared.get(form)!==entry)return;
   input.value="";hint.textContent=e.message;
  }
 };
 retake.onclick=()=>{clear();input.value="";input.click();};
 form.releaseProof=()=>{clear();input.value="";};
}

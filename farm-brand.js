import {supabase} from "./farm-core.js";
async function branding(){
 const manifest=document.querySelector('link[rel=manifest][href="./manifest.webmanifest"]');
 if(!manifest)return;
 const {data}=await supabase.rpc("farm_public");
 const story=document.getElementById("farmStory");
 if(data?.story?.en&&story){
  const render=()=>{
   const te=document.documentElement.lang==="te"||window.farmLanguage?.current==="te";
   const h=document.createElement("h2"),p=document.createElement("p");
   h.textContent=te?"మన వ్యవసాయ క్షేత్రం":"Know your farm";p.textContent=te?data.story.te:data.story.en;
   p.style.whiteSpace="pre-line";story.replaceChildren(h,p);story.hidden=false;
  };render();window.addEventListener("farm:language",render);
  new MutationObserver(render).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
 }
 const path=data?.branding?.path;
 if(!/^[a-f0-9-]{36}$/.test(path||""))return;
 const m=await (await fetch(manifest.href,{cache:"no-store"})).json();
 for(const key of ["scope","start_url","id"])m[key]=new URL(m[key],manifest.href).href;
 const prefix=supabase.storage.from("product-images").getPublicUrl("branding/"+path+"-").data.publicUrl;
 for(const icon of m.icons){
  icon.src=prefix+(icon.purpose==="maskable"?"mask":parseInt(icon.sizes,10))+".png";
 }
 await Promise.all(m.icons.map(async icon=>{const i=new Image();i.src=icon.src;await i.decode();if(i.naturalWidth!==parseInt(icon.sizes,10))throw Error("Icon size")}));
 const apple=document.querySelector('link[rel=apple-touch-icon]');if(apple)apple.href=m.icons[0].src;
 manifest.href=URL.createObjectURL(new Blob([JSON.stringify(m)],{type:"application/manifest+json"}));
}
branding().catch(()=>{}); // The built-in original logo is the offline and compatibility fallback.

import {readSettings,todayIndia,supabase} from "./farm-core.js";

const section=document.querySelector("#dailyVideoSection");
const container=document.querySelector("#dailyVideoPlayer");
const nav=document.querySelector("#dailyVideoNav");
const title=document.querySelector("#dailyVideoTitle");
const updated=document.querySelector("#dailyVideoUpdated");
const caption=document.querySelector("#dailyVideoCaption");
const dot=document.querySelector(".hero-video-live-dot");

function videoSource(raw){
 try{
  const u=new URL(String(raw||""));
  if(u.protocol!=="https:"||u.username||u.password)return null;
  const host=u.hostname.toLowerCase();
  let id=null;
  if(host==="youtu.be"||host==="www.youtu.be")id=u.pathname.split("/")[1];
  else if(["youtube.com","www.youtube.com","m.youtube.com","youtube-nocookie.com","www.youtube-nocookie.com"].includes(host)){
   const segments=u.pathname.split("/").filter(Boolean);
   id=segments[0]==="watch"?u.searchParams.get("v"):["shorts","live","embed"].includes(segments[0])?segments[1]:null;
  }
  if(id&&/^[A-Za-z0-9_-]{11}$/.test(id))return {type:"youtube",id};
  if(/\.mp4$|\.webm$/i.test(u.pathname))return {type:"file",url:u.href};
 }catch(e){}
 return null;
}
function buildPlayer(source,label){
 if(source.type==="youtube"){
  const iframe=document.createElement("iframe");
  const id=encodeURIComponent(source.id);
  iframe.src="https://www.youtube-nocookie.com/embed/"+id+"?autoplay=1&mute=1&loop=1&playlist="+id+"&playsinline=1&controls=1&rel=0";
  iframe.title=label;
  iframe.loading="lazy";
  iframe.allow="autoplay; encrypted-media; picture-in-picture; fullscreen";
  iframe.allowFullscreen=true;
  iframe.referrerPolicy="strict-origin-when-cross-origin";
  return iframe;
 }
 const video=document.createElement("video");
 video.src=source.url;
 video.muted=true;
 video.defaultMuted=true;
 video.autoplay=true;
 video.loop=true;
 video.controls=true;
 video.playsInline=true;
 video.preload="metadata";
 video.setAttribute("aria-label",label);
 return video;
}
async function dailyCard(s){
 const card=document.querySelector("#milkTestCard");
 if(!card)return;
 const {data:d,error}=await supabase.rpc("daily_highlight");
 // Fail closed. A missing image or lost connection must never reveal a hidden reading.
 if(error||!d||d.mode==="hidden")return;
 if(d.mode==="quote"||d.mode==="image"){
  if(!String(d.src||"").startsWith("data:image/jpeg;base64,")||!d.alt)return;
  const box=document.createElement("div"),pic=new Image(),caption=document.createElement("span");
  pic.alt=d.alt;pic.src=d.src;await pic.decode();
  box.className="daily-art";box.setAttribute("data-no-translate","");
  const render=()=>{
   const te=document.documentElement.lang==="te"||window.farmLanguage?.current==="te";
   caption.textContent=(te?d.te:d.en)||d.en||d.te||"";
   caption.lang=(te&&d.te)||!d.en?"te":"en";
  };
  render();window.addEventListener("farm:language",render);
  box.append(pic,caption);card.replaceChildren(box);card.dataset.slot=d.mode;card.hidden=false;
  return;
 }
 if(d.mode!=="milk")return;
 const reading=Number(s.milk_test_reading);
 const published=s.milk_test_enabled&&s.milk_test_date===todayIndia()&&Number.isFinite(reading)&&reading>0&&reading<=100;
 card.hidden=false;
 if(published){
  document.querySelector("#milkTestReading").textContent=reading.toLocaleString("en-IN",{maximumFractionDigits:2})+" °L";
  const showDate=()=>{
   const farm=window.farmLanguage;
   document.querySelector("#milkTestDate").textContent=farm?.current==="te"?"పరీక్ష తేదీ · "+farm.date(s.milk_test_date):"Test date: "+s.milk_test_date;
  };
  showDate();window.addEventListener("farm:language",showDate);
 }else{
  document.querySelector("#milkTestReading").textContent="Not published yet";
  document.querySelector("#milkTestDate").textContent="";
 }
}
async function load(){
 if(!section||!container)return;
 try{
  const s=await readSettings();
  dailyCard(s).catch(()=>{});
  const source=videoSource(s.daily_video_url);
  if(!s.daily_video_enabled||!source){
   if(updated)updated.textContent="Coming soon";
   if(title)title.textContent="Today at Our Farm";
   if(caption)caption.textContent="Your daily farm video will appear here after the owner publishes it.";
   if(dot)dot.classList.remove("published");
   if(nav)nav.hidden=true;
   return;
  }
  const label=String(s.daily_video_title||"Today at Our Farm").slice(0,120);
  const player=buildPlayer(source,label);
  container.replaceChildren(player);
  if(label==="Today at Our Farm"){
   const labelPlayer=()=>player.setAttribute(source.type==="youtube"?"title":"aria-label",window.farmLanguage?.translate(label)??label);
   labelPlayer();window.addEventListener("farm:language",labelPlayer);
  }
  if(title)title.textContent=label;
  if(caption)caption.textContent="Now showing our latest farm update. Videos begin muted and include playback controls.";
  if(dot)dot.classList.add("published");
  if(updated)updated.textContent="Latest video";
  if(updated&&s.daily_video_updated_at){
   const date=new Date(s.daily_video_updated_at);
   if(!Number.isNaN(date.getTime())){
    const stamp=()=>{
     const lang=document.documentElement.lang;
     const prefix=lang==="te"?"తాజా వీడియో · ":lang==="hi"?"अपडेट · ":"Updated ";
     updated.textContent=prefix+(window.farmLanguage?.date(date)??date.toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"}));
    };
    stamp();window.addEventListener("farm:language",stamp);
   }
  }
  if(nav)nav.hidden=false;
 }catch(e){console.warn("Daily video could not load.",e);}
}
load();

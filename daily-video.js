import {readSettings} from "./farm-core.js";

const section=document.querySelector("#dailyVideoSection");
const container=document.querySelector("#dailyVideoPlayer");
const nav=document.querySelector("#dailyVideoNav");
const title=document.querySelector("#dailyVideoTitle");
const updated=document.querySelector("#dailyVideoUpdated");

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
async function load(){
 if(!section||!container)return;
 try{
  const s=await readSettings();
  const source=videoSource(s.daily_video_url);
  if(!s.daily_video_enabled||!source)return;
  const label=String(s.daily_video_title||"Today at Our Farm").slice(0,120);
  container.replaceChildren(buildPlayer(source,label));
  if(title)title.textContent=label;
  if(updated&&s.daily_video_updated_at){
   const date=new Date(s.daily_video_updated_at);
   if(!Number.isNaN(date.getTime()))updated.textContent="Updated "+date.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"});
  }
  section.hidden=false;
  if(nav)nav.hidden=false;
 }catch(e){console.warn("Daily video could not load.",e);}
}
load();

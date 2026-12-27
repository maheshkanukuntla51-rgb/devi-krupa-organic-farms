import {supabase,esc,err} from "./farm-core.js";

export const center=[18.871,79.444];
export const pointLink=point=>"https://maps.google.com/?q="+point.map(v=>v.toFixed(6)).join(",");
export function parsePoint(raw){
 const text=String(raw||"").trim();
 const pair=text.match(/^(?:https:\/\/(?:maps\.google\.com\/|www\.google\.com\/maps[^?]*)\?(?:api=1&)?(?:q|query)=)?(-?\d{1,2}(?:\.\d+)?)\s*(?:,|%2C)\s*(-?\d{1,3}(?:\.\d+)?)(?:&[^\s]*)?$/i);
 if(!pair||Math.abs(+pair[1])>90||Math.abs(+pair[2])>180)return null;
 return [+pair[1],+pair[2]];
}
export const pinText={
 missing:"Enter a six-digit PIN code and mark the delivery location on the map.",
 pending:"The farm is marking its first Mancherial routes. You can join the waiting list now.",
 outside:"We don’t deliver to this location yet. You can register your interest or join the waiting list.",
 covered:"This PIN code and location are on an approved route. Ordering depends on whether the store is open."
};
export async function areaState(){
 const {data,error}=await supabase.rpc("delivery_area_state");
 if(error||!data)throw error||Error("Delivery area unavailable. Refresh to retry.");
 return data;
}
export async function checkLocation(pin,link){
 const {data,error}=await supabase.rpc("delivery_check",{p_pin:pin,p_link:link||null});
 if(error||!Object.hasOwn(pinText,data))throw error||Error("Could not check this address. Please retry.");
 return data;
}
export function rememberPoint(pin,link,area=""){
 try{sessionStorage.setItem("farmAreaPick",JSON.stringify({pin,link,area,at:Date.now()}));}catch{}
}
export function takePoint(){
 try{
  const pick=JSON.parse(sessionStorage.getItem("farmAreaPick"));
  sessionStorage.removeItem("farmAreaPick");
  if(pick&&Date.now()-pick.at<1800000&&parsePoint(pick.link))return pick;
 }catch{}
 return null;
}
export function outsideDialog(status,action,label="Notify Me When Available"){
 const modal=document.createElement("dialog");
 modal.className="zone-dialog";
 modal.innerHTML='<span class="tag">Mancherial delivery</span><h2>Thanks for your interest!</h2><p>'+esc(pinText[status])+'</p><p>We’ll let you know when your area is available if you sign up for updates.</p><div class="actions"><button type="button" class="button">'+esc(label)+'</button><button type="button" class="button secondary">Close</button></div>';
 const [go,close]=modal.querySelectorAll("button");
 go.onclick=()=>{modal.close();action();};close.onclick=()=>modal.close();
 modal.onclose=()=>modal.remove();document.body.append(modal);modal.showModal();
}
export async function createMap(el,onPoint){
 if(!document.querySelector("link[data-farm-map]")){
  const css=document.createElement("link");css.rel="stylesheet";css.href="./assets/leaflet/leaflet.css";css.dataset.farmMap="";document.head.append(css);
 }
 await import("./assets/leaflet/leaflet.js");
 const L=window.L;
 const map=L.map(el,{scrollWheelZoom:false,doubleClickZoom:false}).setView(center,13);
 const tiles=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
  attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',maxZoom:19
 }).addTo(map);
 const note=document.createElement("small");note.className="zone-tile-note";
 const toggle=document.createElement("button");
 toggle.type="button";toggle.className="zone-basemap";toggle.textContent="Use local street overview";
 el.after(toggle,note);
 let offline=false,overview;
 async function switchBase(useLocal){
  if(offline===useLocal)return;
  offline=useLocal;
  if(!offline){
   overview?.remove();toggle.textContent="Use local street overview";note.textContent="";tiles.addTo(map);return;
  }
  tiles.remove();toggle.textContent="Try detailed streets";
  note.textContent="Local overview · central Mancherial only. Use GPS or coordinates to check a precise address.";
  try{
   if(!overview){
    const resp=await fetch("./assets/mancherial-streets.geojson");
    if(!resp.ok)throw Error();
    const pane=map.createPane("streets");pane.style.zIndex=225;pane.style.pointerEvents="none";
    const names=map.createPane("streetLabels");names.style.zIndex=235;names.style.pointerEvents="none";
    overview=L.geoJSON(await resp.json(),{
     interactive:false,pane:"streets",attribution:'<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
     style:({properties:{kind,style}})=>{
      if(kind==="landuse")return {stroke:false,fillColor:style==="residential"?"#f4e8d5":"#ebe4d5",fillOpacity:.95};
      if(kind==="water"||kind==="waterway")return {color:"#90c6d9",weight:kind==="water"?1:2,fillOpacity:1};
      if(style==="rail")return {color:"#65635e",weight:2,dashArray:"6 3"};
      const main=["primary","trunk","secondary"].includes(style);
      return {color:main?"#e4a858":style==="tertiary"?"#f5cc86":"#fff",weight:main?4:2};
     },
     pointToLayer:(feature,p)=>{
      const label=document.createElement("span");label.textContent=feature.properties.name;
      const town=feature.properties.style==="town";
      return L.marker(p,{pane:"streetLabels",interactive:false,keyboard:false,icon:L.divIcon({className:town?"zone-place town":"zone-place",html:label,iconSize:[90,20]})});
     }
    });
    const labels=()=>el.classList.toggle("local-wide",map.getZoom()<13);
    map.on("zoomend",labels);labels();
   }
   if(offline)overview.addTo(map);
  }catch{note.textContent="Streets unavailable. Use GPS or enter coordinates below.";}
 }
 toggle.onclick=()=>switchBase(!offline);
 let failed=0;
 tiles.on("tileerror",()=>{if(++failed>=2){failed=0;void switchBase(true);}});
 const active=L.layerGroup().addTo(map),draft=L.layerGroup().addTo(map),selected=L.layerGroup().addTo(map);
 map.on("click",e=>onPoint([e.latlng.lat,e.latlng.lng].map(n=>Number(n.toFixed(6)))));
 const observer=new ResizeObserver(()=>map.invalidateSize({pan:false}));observer.observe(el);
 function route(points,fit=false){
  active.clearLayers();
  if(points?.length){
   const poly=L.polygon(points,{color:"#185633",weight:3,interactive:false,fillOpacity:.15}).addTo(active);
   if(fit)map.fitBounds(poly.getBounds(),{padding:[24,24],maxZoom:16});
  }
 }
 function draw(points){
  draft.clearLayers();
  const opts={color:"#a24110",weight:3,dashArray:"7 5",interactive:false,fillOpacity:.12};
  if(points.length>1)(points.length>2?L.polygon(points,opts):L.polyline(points,opts)).addTo(draft);
  points.forEach((p,i)=>L.circleMarker(p,{interactive:false,radius:5,color:"#fff",fillColor:"#a24110",fillOpacity:1,weight:2}).addTo(draft)
   .bindTooltip(String(i+1),{permanent:true,direction:"top",className:"zone-corner"}));
 }
 function marker(point,focus=true){
  selected.clearLayers();if(!point)return;
  L.circleMarker(point,{interactive:false,radius:9,color:"#fff",weight:3,fillColor:"#982e13",fillOpacity:1}).addTo(selected);
  if(focus)map.setView(point,Math.max(15,map.getZoom()));
 }
 return {map,L,route,draw,marker};
}

// The map can be used without geolocation permission. An explicit click is required for GPS.
export function pointPicker(host,pin,link,area,{expanded=false,onChange=()=>{},onResult=null}={}){
 host.innerHTML='<div class="zone-picker"><div class="actions"><button type="button" class="button secondary" data-show>Choose on map</button><button type="button" class="button secondary" data-gps>Use my location</button></div>'+
  '<div data-panel class="hide"><p class="sm">Tap your doorstep or enter coordinates. Green outlines show approved routes.</p>'+
  '<div class="zone-map" aria-label="Delivery location map"></div><div class="zone-entry"><label class="field">Latitude, longitude<input inputmode="text" placeholder="Paste coordinates" autocomplete="off"></label><button type="button" class="button secondary" data-set>Set pin</button></div></div>'+
  '<div class="actions"><button type="button" class="button" data-check>Check delivery</button><a href="area.html" data-list>Waiting list</a></div>'+
  '<div role="status" class="zone-output"></div></div>';
 const find=q=>host.querySelector(q),panel=find("[data-panel]"),coords=find("input"),output=find("[role=status]"),show=find("[data-show]");
 let map,loading=false,sequence=0;
 function report(text,bad=false){output.className="zone-output "+(bad?"error":"");output.textContent=text;}
 function changed(){sequence++;report("");onChange();}
 function set(point,focus=true){
  if(!point){report("Enter latitude and longitude separated by a comma.",true);return;}
  changed();coords.value=point.map(v=>v.toFixed(6)).join(", ");link.value=pointLink(point);
  map?.marker(point,focus);report("Map pin set. Check the matching postal PIN code.");
 }
 async function open(){
  panel.classList.remove("hide");show.textContent="Hide map";
  if(map||loading)return;
  loading=true;
  try{
   map=await createMap(find(".zone-map"),p=>set(p,false));
   const state=await areaState();map.route(state.points,!parsePoint(link.value));
   map.marker(parsePoint(link.value));
  }catch(e){report("Map unavailable. You can still set coordinates and check delivery. "+err(e),true);}
  finally{loading=false;}
 }
 show.onclick=()=>{if(panel.classList.contains("hide"))open();else{panel.classList.add("hide");show.textContent="Choose on map";}};
 find("[data-set]").onclick=()=>set(parsePoint(coords.value));
 find("[data-gps]").onclick=()=>{
  if(!navigator.geolocation)return report("Location access unavailable. Choose on the map instead.",true);
  report("Finding your location…");const seq=++sequence;
  navigator.geolocation.getCurrentPosition(({coords:c})=>{if(seq!==sequence)return;set([c.latitude,c.longitude]);open();},
   ()=>{if(seq===sequence)report("Could not get your location. Choose a map point or enter coordinates.",true);},{enableHighAccuracy:true,timeout:12000});
 };
 link.addEventListener("input",()=>{changed();const p=parsePoint(link.value);coords.value=p?.join(", ")||"";map?.marker(p);});
 pin.addEventListener("input",changed);
 function normalize(){
  const point=parsePoint(link.value);
  if(point)link.value=pointLink(point);
  return link.value.trim();
 }
 function waiting(){rememberPoint(pin.value,normalize(),area?.value);location.href="area.html";}
 find("[data-list]").onclick=()=>rememberPoint(pin.value,normalize(),area?.value);
 if(onResult){
  find("[data-list]").hidden=true;
  const controls=host.querySelector(".actions"),bottom=find("[data-check]").parentElement;controls.append(find("[data-check]"));
  controls.after(output);
  bottom.classList.add("hide");
 }
 async function check(popup=true){
  const seq=++sequence,canonical=normalize();
  try{
   const result=await checkLocation(pin.value.trim(),canonical);
   if(seq!==sequence)return;
   report(pinText[result]);output.classList.toggle("success",result==="covered");
   if(onResult)onResult(result,popup&&result==="covered");
   if(popup&&["outside","pending"].includes(result))outsideDialog(result,onResult?()=>onResult(result,true):waiting);
   return result;
  }catch(e){if(seq===sequence)report(err(e),true);}
 }
 find("[data-check]").onclick=()=>check();
 const point=parsePoint(link.value);if(point)coords.value=point.join(", ");
 if(expanded)open();
 return {check,normalize,open};
}

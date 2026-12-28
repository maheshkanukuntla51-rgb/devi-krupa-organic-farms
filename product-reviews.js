// Public pages receive only counts, averages and approved review text.
import {supabase,esc} from "./farm-core.js";
const words={
 en:["Verified reviews","Read reviews","out of 5","Verified purchase","More reviews","Close","Reviews are unavailable. Try again.","No published reviews."],
 te:["ధృవీకరించిన సమీక్షలు","సమీక్షలు చదవండి","/ 5","కొనుగోలు ధృవీకరించబడింది","మరిన్ని సమీక్షలు","మూసివేయండి","సమీక్షలు అందుబాటులో లేవు. మళ్లీ ప్రయత్నించండి.","ప్రచురించిన సమీక్షలు లేవు."],
 hi:["सत्यापित समीक्षाएँ","समीक्षाएँ पढ़ें","/ 5","सत्यापित खरीद","और समीक्षाएँ","बंद करें","समीक्षाएँ उपलब्ध नहीं हैं। फिर कोशिश करें।","अभी कोई प्रकाशित समीक्षा नहीं है।"]
};
let ratings={},dialog,request=0;
export async function loadRatings(){
 const result=await supabase.rpc("product_ratings");
 if(!result.error&&result.data)ratings=result.data;
}
function ratingButton(id,name,lang){
 const item=ratings[id];if(!item?.count)return "";
 const w=words[lang]||words.en;
 return '<button type="button" class="review-score" data-reviews="'+esc(id)+'" aria-haspopup="dialog" aria-label="'+
  esc([name,item.average,w[2],item.count,w[0],w[1]].join(' · '))+'"><span aria-hidden="true">★</span> '+esc(item.average)+' / 5 · '+esc(w[1])+' ('+item.count+')</button>';
}
export function bindRatings(root,lang){
 for(const card of root.querySelectorAll("[data-recent-id]")){
  const title=card.querySelector("h3");
  if(title)title.insertAdjacentHTML("afterend",ratingButton(card.dataset.recentId,title.textContent,lang));
 }
 for(const button of root.querySelectorAll("[data-reviews]"))button.onclick=()=>{
  const id=button.dataset.reviews,w=words[lang]||words.en;
  const title=button.closest("article").querySelector("h3").textContent;
  if(!dialog){
   dialog=document.createElement("dialog");dialog.className="review-dialog";dialog.setAttribute("aria-labelledby","reviewHeading");
   document.body.append(dialog);
  }
  const token=++request;
  dialog.innerHTML='<header><div><small>'+esc(w[0])+'</small><h2 id="reviewHeading">'+esc(title)+'</h2></div><button type="button" class="button outline small" data-close>'+esc(w[5])+'</button></header>'+
   '<div class="review-list"></div><p role="status"></p><button type="button" class="button small" data-more>'+esc(w[4])+'</button>';
  const more=dialog.querySelector("[data-more]"),list=dialog.querySelector(".review-list"),status=dialog.querySelector('[role="status"]');
  let offset=0;
  dialog.querySelector("[data-close]").onclick=()=>dialog.close();
  more.onclick=async()=>{
   more.disabled=true;status.textContent="…";
   try{
    const {data,error}=await supabase.rpc("published_reviews",{p_product:id,p_offset:offset});
    if(token!==request||!dialog.open)return;
    if(error||!Array.isArray(data))throw Error();
    for(const row of data.slice(0,10)){
     list.insertAdjacentHTML("beforeend",'<article><strong>★ '+esc(row.rating)+' / 5</strong> · '+esc(w[3])+'<p dir="auto">'+esc(row.body)+'</p></article>');
     offset++;
    }
    status.textContent=offset?"":w[7];more.hidden=data.length<=10;
   }catch{status.textContent=w[6];}
   finally{more.disabled=false;}
  };
  dialog.showModal();more.click();
 };
}

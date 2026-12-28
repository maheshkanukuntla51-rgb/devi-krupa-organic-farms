import {supabase,esc,$,session} from "./farm-core.js";
let generation=0;
let lang="en";
try{lang=localStorage.getItem("dko_language")||"en";}catch{}
const t=(en,te,hi)=>window.farmLanguage?.label(en,te,hi)??(lang==="te"?te:lang==="hi"?hi:en);
const labels={
 pending:t("Awaiting approval","ఆమోదం కోసం వేచి ఉంది","स्वीकृति बाकी है"),
 approved:t("Approved","ఆమోదించబడింది","स्वीकृत"),
 hidden:t("Hidden","దాచబడింది","छिपी हुई"),
 fresh:t("Write a review","సమీక్ష రాయండి","समीक्षा लिखें")
};
const refreshText=t("Refresh","రిఫ్రెష్","फिर से लोड करें");
const productName=p=>(lang==="te"&&p.te)||p.name;
const status=p=>labels[p.state||"fresh"];
export function clearReviews(){
 generation++;const root=$("#reviews");root.classList.add("hide");root.replaceChildren();
}
export async function showReviews(uid,focusProduct=null,notice=""){
 const root=$("#reviews"),token=++generation;
 try{
  const {data,error}=await supabase.rpc("my_product_reviews");
  if(token!==generation)return;
  if(error||!Array.isArray(data?.products))throw Error();
  const products=data.products;
  if(!data.enabled&&!products.length){clearReviews();return;}
  const summary=t("My product reviews","నా ఉత్పత్తి సమీక్షలు","मेरी उत्पाद समीक्षाएँ");
  root.innerHTML='<summary>'+esc(summary)+'</summary><p class="muted sm">'+esc(data.enabled?
   t("Review products from paid, delivered orders. One review per product. Edits need fresh approval.","చెల్లింపు పూర్తయి డెలివరీ అయిన ఉత్పత్తికి ఒక సమీక్ష రాయండి. మార్పులకు మళ్లీ ఆమోదం అవసరం.","भुगतान और डिलीवरी के बाद हर उत्पाद पर एक समीक्षा लिखें। बदलाव के बाद दोबारा मंज़ूरी चाहिए।"):
   t("New reviews are paused. You can still withdraw a review.","కొత్త సమీక్షలు నిలిపివేశారు. మీ సమీక్షను తీసివేయవచ్చు.","नई समीक्षाएँ रुकी हैं। आप अपनी समीक्षा हटा सकते हैं।"))+'</p>'+
   '<p role="status" class="review-note"></p><div class="review-editor"></div><button type="button" class="button secondary" data-refresh-reviews>'+esc(refreshText)+'</button>';
  root.classList.remove("hide");
  const note=root.querySelector("[role=status]"),editor=root.querySelector(".review-editor");
  note.textContent=notice;
  root.querySelector("[data-refresh-reviews]").onclick=()=>showReviews(uid);
  if(location.hash==="#reviews"){root.open=true;if(!focusProduct)root.scrollIntoView({block:"start"});}
  if(!products.length){
   editor.textContent=t("Your eligible products will appear here after delivery and payment verification.","డెలివరీ మరియు చెల్లింపు నిర్ధారణ తర్వాత ఉత్పత్తులు ఇక్కడ కనిపిస్తాయి.","डिलीवरी और भुगतान की पुष्टि के बाद उत्पाद यहाँ दिखेंगे।");return;
  }
  editor.innerHTML='<label class="field">'+esc(t("Product","ఉత్పత్తి","उत्पाद"))+'<select id="reviewProduct"></select></label><div id="reviewDraft"></div>';
  const pick=$("#reviewProduct"),draft=$("#reviewDraft");
  for(const product of products)pick.add(new Option(productName(product),product.id));
  if(products.some(p=>p.id===focusProduct))pick.value=focusProduct;
  function edit(){
   const p=products.find(x=>x.id===pick.value);
   draft.innerHTML='<form class="form"><fieldset class="form"><legend>'+esc(status(p))+'</legend>'+
    (p.reason?'<p class="notice">'+esc(p.reason)+'</p>':'')+
    (p.eligible?'<label class="field">'+esc(t("Your rating","మీ రేటింగ్","आपकी रेटिंग"))+'<select id="reviewStars" required><option value="">'+esc(t("Choose 1 to 5 stars","1 నుండి 5 నక్షత్రాలు ఎంచుకోండి","1 से 5 सितारे चुनें"))+'</option>'+
      [5,4,3,2,1].map(n=>'<option value="'+n+'">'+n+' / 5 · '+"★".repeat(n)+'</option>').join("")+'</select></label>'+
      '<label class="field">'+esc(t("Your experience","మీ అనుభవం","आपका अनुभव"))+'<textarea id="reviewBody" dir="auto" required maxlength="600" rows="4" aria-describedby="reviewPrivacy"></textarea></label>'+
      '<small class="muted" id="reviewPrivacy">'+esc(t("Up to 600 characters. Approved ratings and comments may appear publicly without your name. Leave out personal details and links.","600 అక్షరాల వరకు. ఆమోదించిన సమీక్ష మీ పేరు లేకుండా కనిపించవచ్చు. వ్యక్తిగత వివరాలు, లింకులు రాయవద్దు.","600 अक्षर तक। मंज़ूरी के बाद रेटिंग और टिप्पणी बिना नाम के दिख सकती हैं। निजी जानकारी या लिंक न दें।"))+'</small>'+
      '<div><button class="button" type="submit">'+esc(t("Submit for approval","ఆమోదం కోసం పంపండి","मंज़ूरी के लिए भेजें"))+'</button></div>':
      '<p dir="auto">★ '+esc(p.rating)+' / 5 · '+esc(p.body)+'</p>')+
    (p.revision?'<div><button type="button" class="button secondary" data-withdraw>'+esc(t("Withdraw review","సమీక్ష తొలగించండి","समीक्षा हटाएँ"))+'</button></div>':'')+
    '</fieldset></form>';
   if(p.eligible){$("#reviewStars").value=p.rating||"";$("#reviewBody").value=p.body||"";}
   const form=draft.querySelector("form");
   async function save(withdraw){
    if(token!==generation||pick.disabled)return;
    if(withdraw&&!confirm(t("Remove this review from your account and the catalogue?","ఈ సమీక్షను తొలగించాలా?","क्या आप यह समीक्षा हटाना चाहते हैं?")))return;
    const args={p_product:p.id,p_revision:p.revision??null,p_rating:withdraw?null:Number($("#reviewStars").value),
      p_body:withdraw?null:$("#reviewBody").value.trim(),p_withdraw:withdraw};
    const refresh=root.querySelector("[data-refresh-reviews]");
    pick.disabled=refresh.disabled=form.querySelector("fieldset").disabled=true;note.textContent="…";
    try{
     if((await session())?.id!==uid||token!==generation){clearReviews();return;}
     const response=await supabase.rpc("save_product_review",args);
     if(token!==generation)return;
     if(response.error)throw response.error;
     await showReviews(uid,p.id,withdraw?t("Review withdrawn.","సమీక్ష తొలగించబడింది.","समीक्षा हटा दी गई।"):t("Submitted for approval.","ఆమోదం కోసం పంపబడింది.","मंज़ूरी के लिए भेजी गई।"));
    }catch(e){note.textContent=e.message||"Refresh to check the review before trying again.";note.scrollIntoView({block:"nearest"});}
    finally{pick.disabled=refresh.disabled=form.querySelector("fieldset").disabled=false;}
   }
   form.onsubmit=e=>{e.preventDefault();if(p.eligible)save(false);};
   const button=form.querySelector("[data-withdraw]");if(button)button.onclick=()=>save(true);
  }
  pick.onchange=()=>{note.textContent="";edit();};edit();
 }catch{
  if(token!==generation)return;
  root.classList.remove("hide");
  root.innerHTML='<summary>My product reviews</summary><p role="status">Reviews could not load.</p><button type="button" class="button secondary">'+esc(refreshText)+'</button>';
  root.querySelector("button").onclick=()=>showReviews(uid);
 }
}

// Only the signed-in browser sees the enrollment secret. No QR service,
// storage, analytics, or URL parameters. Supabase verifies each challenge.
import {supabase,session,role} from "./farm-core.js";

const verified=user=>(user?.factors||[]).filter(f=>f.status==="verified");
const apps=user=>verified(user).filter(f=>f.factor_type==="totp");
const api=()=>supabase.auth.mfa;
const result=({data,error})=>{if(error||!data)throw Error("Verification unavailable");return data;};
export async function needsCode(user){
 if(!verified(user).length)return false;
 if(!api())throw Error("Authenticator unavailable");
 return result(await api().getAuthenticatorAssuranceLevel()).currentLevel!=="aal2";
}
function node(tag,text,cls){
 const n=document.createElement(tag);
 if(text)n.textContent=text;
 if(cls)n.className=cls;
 return n;
}
function action(label,handler){
 const b=node("button",label,"button secondary");b.type="button";b.onclick=handler;return b;
}
function erase(root){
 for(const input of root.querySelectorAll("input"))input.value="";
 root.querySelectorAll("img").forEach(img=>img.removeAttribute("src"));
 root.replaceChildren();
}
async function checkUser(id){
 const user=await session();
 if(!user||user.id!==id)throw Error("Session changed");
 return user;
}
function codeForm(root,user,factors,done,cancel){
 const form=node("form",null,"form");
 form.method="post";
 const pick=node("select");
 if(factors.length>1){
  const label=node("label","Choose your authenticator","field");
  factors.forEach((f,index)=>{
   const opt=node("option",f.friendly_name||"Authenticator "+(index+1));
   opt.value=String(index);pick.append(opt);
  });
  label.append(pick);form.append(label);
 }
 const label=node("label","Six-digit authenticator code","field"),input=node("input");
 input.type="text";input.inputMode="numeric";input.autocomplete="one-time-code";
 input.pattern="[0-9]{6}";input.required=true;input.maxLength=6;input.placeholder="000000";
 input.spellcheck=false;label.append(input);
 const submit=node("button","Verify code","button");submit.type="submit";
 const controls=node("div",null,"actions"),status=node("div");
 status.setAttribute("role","status");controls.append(submit);
 if(cancel)controls.append(cancel);
 form.append(label,controls,status);root.append(form);
 form.onsubmit=async event=>{
  event.preventDefault();
  if(submit.disabled||!form.isConnected||!/^\d{6}$/.test(input.value))return;
  const factorId=factors[Number(pick.value)||0].id,code=input.value;input.value="";
  submit.disabled=pick.disabled=true;if(cancel)cancel.disabled=true;
  status.textContent="Checking code…";
  try{
   await checkUser(user.id);
   if(!form.isConnected)return;
   result(await api().challengeAndVerify({factorId,code}));
   const current=await checkUser(user.id);
   if(result(await api().getAuthenticatorAssuranceLevel()).currentLevel!=="aal2")throw Error("Verification pending");
   if(form.isConnected){erase(root);done(current);}
  }catch{
   status.textContent="Code not verified. Check your connection, wait for a fresh code and try again.";
   input.focus();
  }finally{submit.disabled=pick.disabled=false;if(cancel)cancel.disabled=false;}
 };
 return input;
}

export function requireCode(root,user,done){
 erase(root);
 root.append(node("h2","Verify your sign-in"));
 const factors=apps(user);
 if(!factors.length){
  root.append(node("p","A verified authenticator is required. Use a registered device or contact the account administrator."));
  return;
 }
 root.append(node("p","Use the current code from your authenticator app. Never share it with anyone.","muted"));
 codeForm(root,user,factors,done).focus();
}

export async function ownerAccess(user,loading,security){
 const root=security.querySelector("[data-security-panel]"),label=security.querySelector("summary");
 let closed=false,timer,pending=null,busy=false;
 const stop=()=>{
  clearTimeout(timer);closed=true;erase(root);erase(loading);
  document.getElementById("dashboard").classList.add("hide");
 };
 const changed=()=>{stop();location.reload();};
 supabase.auth.onAuthStateChange((event,value)=>{
  if(event==="SIGNED_OUT"||(value?.user&&value.user.id!==user.id))stop();
 });
 try{
  if(await needsCode(user)){
   if(!closed)requireCode(loading,user,changed);
   return false;
  }
 }catch{
  loading.replaceChildren(node("p","Could not check your authenticator. Reconnect and try again."),action("Retry",()=>location.reload()));
  return false;
 }
 if(closed)return false;
 const enrolled=apps(user);
 label.textContent=enrolled.length?"Two-step sign-in · On":"Two-step sign-in · Set up";
 function home(note){
  clearTimeout(timer);erase(root);
  if(closed)return;
  if(note)root.append(node("p",note,"notice"));
  if(!api()){
   root.append(node("p","Authenticator setup is unavailable in this browser. Refresh to try again."));return;
  }
  if(enrolled.length){
   root.append(node("p",enrolled.length===1?"Two-step sign-in is active. Add a second authenticator on a separate trusted device in case you lose your phone.":"Two-step sign-in is active. You can use either registered authenticator to sign in."));
   if(enrolled.length>=2)return;
  }else{
   root.append(node("p","Protect Owner Desk with a six-digit code from an authenticator app. Keep a secure backup of your authenticator. A password reset alone cannot replace it."));
  }
  root.append(node("p","Use a trusted device. Confirming an authenticator can sign you out on other devices. Recheck their push alerts after signing in again.","muted sm"));
  root.append(action(enrolled.length?"Add backup authenticator":"Set up authenticator",begin));
 }
 async function cancel(){
  if(busy||closed)return;
  const id=pending;pending=null;busy=true;
  clearTimeout(timer);erase(root);
  try{
   const current=await checkUser(user.id);
   if(id&&current.factors?.some(f=>f.id===id&&f.status==="unverified")){
    const {error}=await api().unenroll({factorId:id});if(error)throw error;
   }
   if(!closed)home("Setup closed. Existing verified authenticators are unchanged.");
  }catch{if(!closed)home("Setup closed. Refresh before starting again.");}
  finally{busy=false;}
 }
 async function begin(){
  if(busy||closed)return;
  busy=true;root.replaceChildren(node("p","Preparing your private setup code…"));
  try{
   const current=await checkUser(user.id);
   if(closed)return;
   if(await role(current)!=="owner"||await needsCode(current)||apps(current).length!==enrolled.length)return changed();
   const factor=result(await api().enroll({factorType:"totp",issuer:"Devi Krupa Organic Farms",
      friendlyName:(enrolled.length?"Backup":"Owner")+" app "+new Date().toISOString().slice(0,19).replace("T"," ")}));
   if(closed)return;
   pending=factor.id;
   const uri=factor.totp.qr_code,prefix="data:image/svg+xml;utf-8,";
   if(!uri.startsWith(prefix)||!factor.totp.secret)throw Error("Invalid setup");
   const img=node("img");img.alt="Scan with your authenticator app";img.width=210;img.height=210;
   img.style.maxWidth="100%";img.style.height="auto";
   const raw=uri.slice(prefix.length);
   img.src="data:image/svg+xml;charset=utf-8,"+(raw.trim().startsWith("<")?encodeURIComponent(raw):raw);
   const manual=node("details"),key=node("code",factor.totp.secret);
   key.style.overflowWrap="anywhere";
   manual.append(node("summary","On the same phone? Show the private setup key"),node("p","In your authenticator choose manual entry, then a time-based key."),key);
   root.replaceChildren(node("p","Scan with your authenticator app. Keep this QR code and key private. Setup closes after five minutes."),img,manual);
   const cancelButton=action("Cancel setup",cancel);
   codeForm(root,current,[{id:pending}],changed,cancelButton);
   timer=setTimeout(()=>{if(cancelButton.disabled)changed();else void cancel();},300000);
  }catch{home("Could not start setup. Check your connection and refresh to try again.");}
  finally{busy=false;}
 }
 home();
 security.ontoggle=()=>{if(!security.open&&pending&&!busy)changed();};
 window.addEventListener("pagehide",()=>{if(pending){stop();pending=null;}});
 window.addEventListener("pageshow",event=>{if(event.persisted&&closed)location.reload();});
 const open=()=>{if(location.hash==="#security"){security.open=true;requestAnimationFrame(()=>security.scrollIntoView({block:"start"}));}};
 window.addEventListener("hashchange",open);open();
 return true;
}

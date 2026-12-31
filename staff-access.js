// Direct private-portal sign-in. Roles are assigned in the database, never by a form.
import {supabase,session,role,message,setBusy} from "./farm-core.js";

export async function mountStaffAccess(expected){
 const panel=document.getElementById("loading");
 panel.replaceChildren();
 const title=document.createElement("h2");title.textContent="Restricted access";panel.append(title);
 const description=document.createElement("p");
 description.textContent="Sign in with an authorised business account. Customer accounts cannot access this page.";panel.append(description);
 const current=await session();
 if(current){
  const switcher=document.createElement("button");switcher.type="button";switcher.className="button secondary";
  switcher.textContent="Sign out and use another account";
  switcher.addEventListener("click",async()=>{
   setBusy(switcher,true);
   try{const {error}=await supabase.auth.signOut({scope:"local"});if(error)throw error;location.reload();}
   catch{message("Could not sign out. Check your connection and try again.","error");setBusy(switcher,false);}
  });panel.append(switcher);return;
 }
 // Fixed markup only. No user-controlled HTML or destinations.
 const form=document.createElement("form");form.className="form";form.method="post";
 form.innerHTML='<label class="field">Business email<input type="email" name="email" autocomplete="username" required></label><label class="field">Password<input type="password" name="password" autocomplete="current-password" required></label><button type="submit" class="button">Sign in</button>';
 const note=document.createElement("p");note.className="muted sm";note.textContent="If you need to recover access, use the existing password reset process or contact the farm owner.";
 const recovery=document.createElement("a");recovery.href="account.html#passwordRecoveryRequest";recovery.textContent="Password recovery";
 panel.append(form,note,recovery);
 form.addEventListener("submit",async event=>{
  event.preventDefault();const button=form.querySelector("button"),fields=new FormData(form);
  setBusy(button,true);
  try{
   const {data,error}=await supabase.auth.signInWithPassword({email:String(fields.get("email")||"").trim(),password:String(fields.get("password")||"")});
   if(error||!data?.user)throw Error("Sign-in failed");
   if(await role(data.user)!==expected){
    // A successful password check is not authorisation.
    const result=await supabase.auth.signOut({scope:"local"});
    if(result.error){await mountStaffAccess(expected);throw result.error;}
    throw Error("Access denied");
   }
   form.reset();location.reload(); // Retains the original, same-page tab hash.
  }catch{form.elements.password.value="";message("Unable to sign in to this portal. Check your credentials and account permissions.","error");}
  finally{setBusy(button,false);}
 });
}

// Prevent an already-rendered private dashboard from staying visible after logout,
// a session switch in another tab, or a revoked role detected on return to the tab.
export function watchPortalSession(user,expected,content,needsCode){
 let checking=false,closed=false;
 const close=()=>{if(closed)return;closed=true;content.classList.add("hide");location.reload();};
 supabase.auth.onAuthStateChange((event,value)=>{
  if(event==="SIGNED_OUT"||(value?.user&&value.user.id!==user.id))close();
 });
 const recheck=async()=>{
  if(checking||closed||document.visibilityState==="hidden")return;
  checking=true;
  try{const current=await session();if(current?.id!==user.id||await role(current)!==expected||(needsCode&&await needsCode(current)))close();}
  catch{close();}finally{checking=false;}
 };
 window.addEventListener("focus",recheck);
 document.addEventListener("visibilitychange",recheck);
 window.addEventListener("pageshow",event=>{if(event.persisted)recheck();});
}

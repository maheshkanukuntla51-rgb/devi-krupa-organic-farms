import {createClient} from "https://esm.sh/@supabase/supabase-js@2.57.0";
export const supabase=createClient("https://vtvephfhepofkqvvsjwz.supabase.co","sb_publishable_GtL74j1CsJ-emUoriwEvsQ_LsDP75Gn",{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true}});
export const esc=(v)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const $=s=>document.querySelector(s);
export function message(text,type="success"){const box=$("#message");if(!box)return;box.className=type;box.textContent=text;box.classList.remove("hide");box.scrollIntoView({behavior:"smooth",block:"nearest"});}
export function err(e){return e?.message||String(e||"Unknown error");}
export function money(n){return n===null||n===undefined?"Price pending":"₹"+Number(n).toLocaleString("en-IN",{maximumFractionDigits:2});}
export async function session(){const {data,error}=await supabase.auth.getUser();if(error&&error.name!=="AuthSessionMissingError")return null;return data?.user||null;}
export async function role(){const user=await session();if(!user)return null;const {data}=await supabase.from("user_roles").select("role").eq("user_id",user.id).maybeSingle();return data?.role||"customer";}
export function backToLogin(){const to=encodeURIComponent(location.pathname.split("/").pop()||"owner.html");location.href="account.html?next="+to;}
export async function requireRole(expected){const u=await session();if(!u){backToLogin();return null;}const r=await role();if(r!==expected){message("Access denied: "+expected+" account required.","error");return null;}return u;}
export async function fetchCatalog(){const [a,b,c]=await Promise.all([
supabase.from("categories").select("id,slug,name_en,name_te,icon,sort_order").order("sort_order"),
supabase.from("products").select("id,category_id,name_en,name_te,description,image_url,active,availability,display_order").order("display_order",{ascending:true}).order("name_en"),
supabase.from("variants").select("id,product_id,size,price,available").order("size")]);for(const z of [a,b,c])if(z.error)throw z.error;return {categories:a.data||[],products:b.data||[],variants:c.data||[]};}
export async function readSettings(){const {data,error}=await supabase.from("settings").select("*").eq("id",1).single();if(error)throw error;return data;}
export function fileExt(file){const ext=(file?.name||"").split(".").pop().toLowerCase();return ext.replace(/[^a-z0-9]/g,"");}
export function validUpload(file,types=["image/jpeg","image/png","application/pdf"]){if(!file)throw Error("Please attach a file.");if(file.size>5*1024*1024)throw Error("File must be 5 MB or smaller.");if(!types.includes(file.type))throw Error("Unsupported file format.");return true;}
export async function downloadPrivate(bucket,path){const {data,error}=await supabase.storage.from(bucket).createSignedUrl(path,120);if(error)throw error;window.open(data.signedUrl,"_blank","noopener,noreferrer");}
export async function signout(){await supabase.auth.signOut();location.href="account.html";}
export function registerLogout(){document.querySelectorAll("[data-logout]").forEach(b=>b.addEventListener("click",signout));}
export function setBusy(btn,yes){if(!btn)return;btn.disabled=yes;btn.dataset.orig??=btn.textContent;btn.textContent=yes?"Working…":btn.dataset.orig;}

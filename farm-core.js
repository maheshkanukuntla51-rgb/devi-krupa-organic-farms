import {createClient} from "https://esm.sh/@supabase/supabase-js@2.57.0";
export const supabase=createClient("https://vtvephfhepofkqvvsjwz.supabase.co","sb_publishable_GtL74j1CsJ-emUoriwEvsQ_LsDP75Gn",{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true}});
export const esc=(v)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const $=s=>document.querySelector(s);
export function message(text,type="success"){const box=$("#message");if(!box)return;box.className=type;box.textContent=text;box.classList.remove("hide");box.scrollIntoView({behavior:"smooth",block:"nearest"});}
export function err(e){return e?.message||String(e||"Unknown error");}
export function money(n){return n===null||n===undefined?"Price pending":"₹"+Number(n).toLocaleString("en-IN",{maximumFractionDigits:2});}
export async function session(){const {data,error}=await supabase.auth.getUser();if(error&&error.name!=="AuthSessionMissingError")return null;return data?.user||null;}
export async function role(){const user=await session();if(!user)return null;const {data}=await supabase.from("user_roles").select("role").eq("user_id",user.id).maybeSingle();return data?.role||"customer";}
export function backToLogin(){const page=location.pathname.split("/").pop()||"owner.html";const to=encodeURIComponent(["owner","owner.html"].includes(page)&&["#launch","#payments","#staff","#delivery","#rewards","#area","#dispatch","#reports","#orders"].includes(location.hash)?"owner.html"+location.hash:page==="delivery"?"delivery.html":page==="owner"?"owner.html":page);location.href="account.html?next="+to;}
export async function requireRole(expected){const u=await session();if(!u){backToLogin();return null;}const r=await role();if(r!==expected){message("Access denied: "+expected+" account required.","error");return null;}return u;}
export function todayIndia(){return new Date(Date.now()+330*60*1000).toISOString().slice(0,10);}
export function readableDate(date){return new Date(date+"T12:00:00+05:30").toLocaleDateString("en-IN",{weekday:"short",day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"});}
export async function fetchCatalog(){const [a,b,c,d]=await Promise.all([
supabase.from("categories").select("id,slug,name_en,name_te,icon,sort_order").order("sort_order"),
supabase.from("products").select("id,category_id,name_en,name_te,description,image_url,active,availability,requires_preferred_date,display_order").order("display_order",{ascending:true}).order("name_en"),
supabase.from("variants").select("id,product_id,size,price,available").order("size"),
supabase.from("product_available_dates").select("id,product_id,available_on").order("available_on",{ascending:true})
]);for(const z of [a,b,c,d])if(z.error)throw z.error;
const amount=s=>Number(String(s||"").match(/^[0-9]+/)?.[0]||99999);
const variants=(c.data||[]).sort((x,y)=>amount(x.size)-amount(y.size)||x.size.localeCompare(y.size));
return {categories:a.data||[],products:b.data||[],variants,dates:d.data||[]};}
export async function readSettings(){const {data,error}=await supabase.from("settings").select("*").eq("id",1).single();if(error)throw error;return data;}
export function fileExt(file){const ext=(file?.name||"").split(".").pop().toLowerCase();return ext.replace(/[^a-z0-9]/g,"");}
export function validUpload(file,types=["image/jpeg","image/png","application/pdf"]){if(!file)throw Error("Please attach a file.");if(file.size>5*1024*1024)throw Error("File must be 5 MB or smaller.");if(!types.includes(file.type))throw Error("Unsupported file format.");return true;}
export async function downloadPrivate(bucket,path){const {data,error}=await supabase.storage.from(bucket).createSignedUrl(path,120);if(error)throw error;window.open(data.signedUrl,"_blank","noopener,noreferrer");}
export async function signout(){await supabase.auth.signOut();location.href="account.html";}
export function registerLogout(){document.querySelectorAll("[data-logout]").forEach(b=>b.addEventListener("click",signout));}
export function setBusy(btn,yes){if(!btn)return;btn.disabled=yes;btn.dataset.orig??=btn.textContent;btn.textContent=yes?"Working…":btn.dataset.orig;}

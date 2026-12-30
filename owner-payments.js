import {isStoreHost} from "./store-host.js";
import {supabase,$,message,err,setBusy,validUpload} from "./farm-core.js";
// The verified owner may prepare receiving details before the store launches.
// The preview still cannot take orders. Supabase enforces owner access on every read and write.
export function canConfigurePayments() {
 return window.self===window.top && (isStoreHost() || (
   location.origin==="https://maheshkanukuntla51-rgb.github.io" &&
   location.pathname==="/devi-krupa-organic-farms/owner.html"
 ));
}
let current=null,loading=false,dirty=false;
const nullable=s=>String(s||"").trim()||null;
const fileExts={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
const val=id=>nullable($("#"+id).value);
function status(text){$("#paymentSetupStatus").textContent=text;}
// A review failure must never prevent disabling existing methods or editing receiving details.
async function reviewCollection(){
 let review;
 try{
  const {data,error}=await supabase.rpc("owner_store_readiness");
  if(!error)review=data?.review;
 }catch{}
 const ready=review?.ready===true;
 for(const [id,key] of [["upiEnabled","upi_enabled"],["bankEnabled","bank_enabled"],["codEnabled","cod_enabled"]]){
  $("#"+id).disabled=!ready&&!current[key];
 }
 const reason=!review?"Compliance status is unavailable. Refresh to retry.":
  !review.fssai?"A current dated FSSAI document is missing.":
  review.gst==="required"?"GST is marked required. Taxable checkout is unavailable.":
  review.gst!=="documented"?"The GST applicability review is incomplete.":
  review.unresolved?"Resolve the pending registrations.":"Confirm the latest compliance register.";
 $("#collectionStatus").textContent=ready?
  "Compliance review recorded. Verify receiving details before enabling a method. GST collection remains off.":
  reason+" New payment methods are locked. You can still save receiving details or switch off existing methods.";
}
async function preview(path){const box=$("#qrCurrent");box.replaceChildren();if(!path){box.textContent="No QR image saved.";return;}try{const r=await supabase.storage.from("payment-qr").createSignedUrl(path,120);if(r.error)throw r.error;const img=document.createElement("img");img.src=r.data.signedUrl;img.alt="Saved receiving UPI QR";img.className="payment-qr";box.replaceChildren(img);}catch{box.textContent="QR preview unavailable. Refresh or upload a replacement.";}}
export async function loadPaymentSettings(refresh=false){
 if(!canConfigurePayments()){status("Open the official Owner Dashboard in a separate tab to edit payment settings.");$("#receivingFields").disabled=true;$("#reloadPaymentSettings").disabled=true;return;}
 if(loading || (dirty && !refresh))return;
 if(dirty && !confirm("Discard unsaved changes and reload the saved details?"))return;
 dirty=false;loading=true;$("#receivingFields").disabled=true;status("Loading private receiving details…");
 try{const r=await supabase.from("direct_payment_settings").select("account_holder,bank_name,account_number,ifsc,upi_id,upi_enabled,bank_enabled,cod_enabled,qr_path,updated_at").eq("id",1).single();if(r.error)throw r.error;current=r.data;
 for(const [id,key] of [["payeeName","account_holder"],["bankName","bank_name"],["bankAccount","account_number"],["bankIfsc","ifsc"],["upiId","upi_id"]])$("#"+id).value=current[key]||"";
 $("#upiEnabled").checked=current.upi_enabled;$("#bankEnabled").checked=current.bank_enabled;$("#codEnabled").checked=!!current.cod_enabled;$("#upiQr").value="";$("#removeQr").checked=false;$("#removeQr").disabled=!current.qr_path;
 status((current.upi_enabled?"UPI enabled":"UPI disabled")+" · "+(current.bank_enabled?"Bank transfer enabled":"Bank transfer disabled")+" · Cash on delivery "+(current.cod_enabled?"enabled":"disabled")+" · Checkout launch is managed separately.");
 await reviewCollection();$("#receivingFields").disabled=false;void preview(current.qr_path);
 }catch(e){current=null;status("Could not load payment settings. Select Refresh receiving details to retry.");message(err(e),"error");}finally{loading=false;}
}
async function save(e){
 e.preventDefault();if(loading||!current||!canConfigurePayments())return;
 const b=$("#savePaymentSettings"),file=$("#upiQr").files?.[0],remove=$("#removeQr").checked;
 const cfg={account_holder:val("payeeName"),bank_name:val("bankName"),account_number:val("bankAccount"),ifsc:val("bankIfsc")?.toUpperCase()||null,upi_id:val("upiId"),upi_enabled:$("#upiEnabled").checked,bank_enabled:$("#bankEnabled").checked,cod_enabled:$("#codEnabled").checked,qr_path:remove?null:current.qr_path};
 if(cfg.account_number&&!/^[0-9]{6,34}$/.test(cfg.account_number)){message("Enter the receiving account number using digits only.","error");return;}
 if(cfg.ifsc&&!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cfg.ifsc)){message("Enter a valid 11-character IFSC code.","error");return;}
 if(cfg.upi_id&&!/^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,50}$/.test(cfg.upi_id)){message("Enter a valid UPI ID.","error");return;}
 if(cfg.bank_enabled&&!(cfg.account_holder&&cfg.bank_name&&cfg.account_number&&cfg.ifsc)){message("Complete all receiving bank details before enabling bank transfer.","error");return;}
 if(cfg.upi_enabled&&!(cfg.account_holder&&cfg.upi_id)){message("Enter the receiving name and UPI ID before enabling UPI.","error");return;}
 if(file&&remove){message("Choose either a new QR or removal, not both.","error");return;}
 try{if(file)validUpload(file,Object.keys(fileExts));}catch(e){message(err(e),"error");return;}
 if(!confirm("Save payment settings? Cash on delivery will be "+(cfg.cod_enabled?"available for one-time orders":"off for new orders")+". Approved orders stay unchanged. This does not open checkout."))return;
 loading=true;setBusy(b,true);$("#receivingFields").disabled=true;
 try{if(file){const path="qr/"+crypto.randomUUID()+"."+fileExts[file.type];const r=await supabase.storage.from("payment-qr").upload(path,file,{contentType:file.type,upsert:false});if(r.error)throw r.error;cfg.qr_path=path;}
 const r=await supabase.from("direct_payment_settings").update(cfg).eq("id",1).eq("updated_at",current.updated_at).select("id").maybeSingle();if(r.error)throw r.error;if(!r.data)throw Error("Receiving details changed elsewhere. Refresh before saving.");
 dirty=false;
 message("Payment settings saved. Ordering status has not changed.");
 }catch(e){status("Save failed. Your entries are still here. Review the error above.");message(err(e),"error");return;}finally{loading=false;setBusy(b,false);$("#receivingFields").disabled=false;}
 await loadPaymentSettings();
}
export function initPaymentSettings(){
 $("#checkCollection").onclick=()=>document.querySelector('#tabs [data-tab="launch"]').click();
 $("#paymentSettingsForm").addEventListener("submit",save);
 $("#paymentSettingsForm").addEventListener("input",()=>{dirty=true;status("Unsaved changes. Select Save payment settings below.");});
 $("#reloadPaymentSettings").addEventListener("click",()=>loadPaymentSettings(true));
 $("#upiQr").addEventListener("change",()=>{if($("#upiQr").files?.[0])$("#removeQr").checked=false;});
}

import {orderLinks,cashText} from "./billing.js?v=20261228c";
import {checkLocation} from "./area-map.js?v=20261227g";
import {supabase,$,esc,session,message,err,registerLogout,validUpload,setBusy,downloadPrivate,money,readableDate} from "./farm-core.js";
import {isStoreHost} from "./store-host.js";
import {plans} from "./plan-billing.js";
const id=new URLSearchParams(location.search).get("order")||"";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const extensions={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","application/pdf":"pdf"};
let user=null,order=null,canSubmit=false,busy=false;
const method=m=>m==="manual_upi"?"UPI":m==="bank_transfer"?"Bank transfer":m==="plan_credit"?"Credit or rewards":m==="cash"?"Cash on delivery":m;
const label=s=>String(s||"").replaceAll("_"," ");
function block(text){$("#paymentLoading").textContent=text;$("#paymentLoading").classList.remove("hide");$("#paymentContent").classList.add("hide");}
function field(label,value){return '<div class="payment-detail"><span class="muted sm">'+esc(label)+'</span><strong>'+esc(value||"Not issued")+'</strong><button type="button" class="button secondary" data-copy="'+esc(value||"")+'">Copy</button></div>';}
async function load(){
 canSubmit=false;order=null;$("#paymentInstructions").classList.add("hide");$("#receivingDetails").replaceChildren();$("#paymentQrPreview").replaceChildren();$("#paymentContent").classList.add("hide");$("#receiptHistory").classList.add("hide");block("Loading your order…");
 try{
 const r=await supabase.from("orders").select("id,user_id,pin_code,maps_url,subscription_id,plan_day,extra_milk_units,total_amount,delivery_fee,handling_fee,surge_fee,donation_amount,coupon_code,coupon_discount,combo_discount,status,payment_status,payment_method,delivery_date,delivery_slot").eq("id",id).eq("user_id",user.id).maybeSingle();if(r.error)throw r.error;if(!r.data){block("This order is not available to your account.");return;}order=r.data;
 let plan=null;
 if(order.subscription_id){
  const summary=await supabase.from("plan_progress").select("*").eq("user_id",user.id).eq("id",order.subscription_id).single();
  if(summary.error)throw summary.error;
  plan=summary.data;
  if(plan.invoice_id!==id){block("This delivery is prepaid. Open My Account to see the original plan bill.");return;}
 }
 const [ls,ps]=await Promise.all([supabase.from("order_items").select("product_name,size,quantity,line_total").eq("order_id",id).order("id"),supabase.from("payments").select("id,amount,reference,proof_path,status,review_note,created_at,verified_at").eq("order_id",id).order("created_at",{ascending:false})]);
 if(ls.error)throw ls.error;if(ps.error)throw ps.error;const payments=ps.data||[],pending=payments.find(p=>p.status==="unverified"),verified=payments.find(p=>p.status==="verified"),rejected=payments.find(p=>p.status==="rejected");
 $("#issuedDocuments").innerHTML=orderLinks(order);
 $("#paymentOrderTitle").textContent=(order.extra_milk_units>0?"Extra milk · Order ":"Order ")+id.slice(0,8);$("#paymentOrderStatus").textContent=label(order.status);
 const summary=plan?'<p class="notice"><b>'+esc(plans[plan.plan])+'</b> · '+esc(plan.deliveries)+' deliveries · '+(plan.interval_days===7?'<span data-en-label="'+esc((plan.family_label||"Family Essentials")+" · Every 7 days")+'" data-te-label="'+esc((plan.family_telugu||plan.family_label||"కుటుంబ అవసరాలు")+" · ప్రతి 7 రోజులకు")+'">'+esc(plan.family_label||"Family Essentials")+' · Every 7 days</span>':plan.interval_days===2?'every other day':'daily' )+'<br>'+esc(readableDate(plan.start_date))+' – '+esc(readableDate(plan.end_date))+'<br>Full term starts after verification. Late verification moves the first delivery to the following day. No automatic renewal.</p><strong>Each delivery includes</strong>':"";
 const productTotal=(ls.data||[]).reduce((n,l)=>n+Math.round(Number(l.line_total)*100),0);
 const savings=(Number(order.combo_discount)>0?'<div class="item"><span>Combo savings</span><strong>−'+esc(money(order.combo_discount))+'</strong></div>':"")+(order.coupon_code?'<div class="item"><span>Coupon '+esc(order.coupon_code)+'</span><strong>−'+esc(money(order.coupon_discount))+'</strong></div>':"")+
   (plan?.reward_used?'<div class="item"><span>Loyalty reward</span><strong>−'+esc(money(plan.reward_used))+'</strong></div>':"");
 const earned=plan?.reward_on_verification&&order.status!=="rejected"?'<p class="notice">'+(plan.payment_status==="verified"?"Reward earned":"Reward after payment verification")+' · '+esc(money(plan.reward_on_verification))+' toward a future 30- or 90-day plan.</p>':"";
 const offer=plan?'<div class="item"><span>Products × '+esc(plan.deliveries)+'</span><strong>'+esc(money(productTotal*plan.deliveries/100))+'</strong></div><div class="item"><span>Offer</span><strong>−'+esc(money(plan.discount_amount))+'</strong></div>':"";
 $("#paymentOrderSummary").innerHTML=summary+(ls.data||[]).map(l=>'<div class="item"><span>'+esc(l.product_name)+' · '+esc(l.size)+' × '+esc(l.quantity)+'</span><strong>'+esc(money(l.line_total))+'</strong></div>').join("")+offer+savings+(plan?.applied_credit?'<div class="item"><span>Plan credit</span><strong>−'+esc(money(plan.applied_credit))+'</strong></div>':"")+'<div class="item"><span>Delivery charge</span><strong>'+esc(Number(order.delivery_fee)===0?"Free":money(order.delivery_fee))+'</strong></div>'+[["Handling charge",order.handling_fee],["High-demand surcharge",order.surge_fee],["Voluntary contribution",order.donation_amount]].filter(([label,n])=>Number(n)>0).map(([label,n])=>'<div class="item"><span>'+esc(label)+'</span><strong>'+esc(money(n))+'</strong></div>').join("")+'<div class="payment-total"><strong>Bill total</strong><b>'+esc(money(order.total_amount))+'</b></div><p class="muted">'+esc(readableDate(order.delivery_date))+' · '+esc(order.delivery_slot)+' · '+esc(method(order.payment_method))+'</p>'+earned;
 const state=$("#paymentState");
 if(order.payment_method==="cash")state.textContent=cashText(order);
 else if(order.status==="pending_review")state.textContent="Waiting for the farm owner to confirm your products, price and delivery schedule. Do not send payment yet.";
 else if(order.status==="rejected")state.textContent="Order rejected. Do not send payment for this order.";
 else if(order.payment_method==="plan_credit"&&order.payment_status==="verified")state.textContent="Your approved plan is covered in full by credit or rewards. There is nothing to transfer.";
 else if(verified||order.payment_status==="verified")state.textContent="Payment verified by the farm owner. Do not pay again. Follow delivery progress in My Account.";
 else if(pending)state.textContent="Receipt received. Awaiting manual bank-credit verification. Do not send another payment.";
 else if(order.status==="accepted"&&order.payment_status==="unverified"){state.textContent=rejected?"Your previous receipt was not verified. Review the reason below and submit corrected evidence. Do not pay again if you already transferred.":"Order accepted. The exact approved amount and receiving details are shown below.";
 if(await checkLocation(order.pin_code,order.maps_url)!=="covered"){
  block("The delivery location is outside the approved area. Do not send payment. Contact the farm about this order.");return;
 }
 const instr=await supabase.from("order_payment_instructions").select("method,account_holder,bank_name,account_number,ifsc,upi_id,qr_path").eq("order_id",id).maybeSingle();
 if(instr.error)throw instr.error;
 if(instr.data&&instr.data.method===order.payment_method){
 const i=instr.data;$("#instructionsTitle").textContent=i.method==="manual_upi"?"Pay using UPI":"Pay by bank transfer";
 $("#receivingDetails").innerHTML=field("Payee name",i.account_holder)+(i.method==="manual_upi"?field("UPI ID",i.upi_id):field("Bank",i.bank_name)+field("Account number",i.account_number)+field("IFSC code",i.ifsc))+field("Amount (INR)",Number(order.total_amount).toFixed(2));
 $("#receivingDetails").querySelectorAll("[data-copy]").forEach(b=>b.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(b.dataset.copy);message("Copied.");}catch{message("Copy is unavailable; select the displayed value manually.","error");}}));
 if(i.method==="manual_upi"&&i.qr_path){const qr=await supabase.storage.from("payment-qr").createSignedUrl(i.qr_path,120);if(!qr.error){const img=document.createElement("img");img.className="payment-qr";img.alt="Owner-issued receiving UPI QR";img.src=qr.data.signedUrl;$("#paymentQrPreview").append(img);}else{$("#paymentQrPreview").textContent="QR image unavailable; use the verified UPI ID above.";}}
 canSubmit=true;$("#paymentInstructions").classList.remove("hide");
 }else{state.textContent="Payment details are not available. Contact the farm before sending money.";}
 }else state.textContent="Payment submission is not available in this order's current status.";
 if(payments.length){$("#receiptHistory").classList.remove("hide");$("#receiptList").innerHTML=payments.map(p=>'<div class="payment-receipt-entry"><div class="actions"><strong>'+esc(money(p.amount))+'</strong><span class="tag">'+esc(p.status==="unverified"?"Awaiting review":label(p.status))+'</span></div><p class="muted sm">'+(order.payment_method==="cash"?"Cash on delivery":"Reference: "+esc(p.reference||""))+'</p>'+(p.review_note?'<p class="notice">'+esc(p.review_note)+'</p>':"")+(p.proof_path?'<button type="button" class="button secondary" data-receipt="'+esc(p.proof_path)+'">View my receipt</button>':"")+'</div>').join("");
 $("#receiptList").querySelectorAll("[data-receipt]").forEach(b=>b.addEventListener("click",async()=>{try{await downloadPrivate("payment-proofs",b.dataset.receipt)}catch(e){message(err(e),"error")}}));}
 $("#paymentLoading").classList.add("hide");$("#paymentContent").classList.remove("hide");
 }catch(e){block("Could not load this order. Refresh or return to My Account.");message(err(e),"error");}
}
async function save(e){
 e.preventDefault();if(busy||!canSubmit||!order)return;const reference=$("#transactionReference").value.trim().toUpperCase(),file=$("#receiptFile").files?.[0],b=$("#submitReceipt");
 if(!/^[A-Z0-9][A-Z0-9/-]{5,63}$/.test(reference)){message("Enter the transaction reference (6–64 letters, numbers, slashes or hyphens).","error");return;}
 if(!$("#paidConfirmation").checked){message("Confirm the transfer before submitting.","error");return;}
 try{validUpload(file,Object.keys(extensions));}catch(e){message(err(e),"error");return;}
 if(!confirm(document.documentElement.lang==="te"?money(order.total_amount)+" రసీదు పంపాలా? దీని వల్ల చెల్లింపు లేదా ధృవీకరణ జరగదు.":"Submit receipt for "+money(order.total_amount)+"? This does not make a payment or mark it verified."))return;
 busy=true;setBusy(b,true);$("#refreshPayment").disabled=true;
 try{const path=id+"/"+crypto.randomUUID()+"."+extensions[file.type];const upload=await supabase.storage.from("payment-proofs").upload(path,file,{contentType:file.type,upsert:false});if(upload.error)throw upload.error;
 const r=await supabase.rpc("submit_direct_payment",{p_order:id,p_reference:reference,p_proof:path});if(r.error)throw r.error;
 $("#receiptForm").reset();message("Receipt submitted. The owner will verify the actual credit. Do not pay again.");await load();
 }catch(e){message(err(e)+" If the connection was interrupted, refresh the order before retrying.","error");}finally{busy=false;setBusy(b,false);$("#refreshPayment").disabled=false;}
}
async function init(){if(!isStoreHost()){block("Payments are unavailable on this preview. Open your order on the farm’s production website.");return;}if(!uuid.test(id)){block("Open an order from My Account to view its payment status.");return;}user=await session();if(!user){block("Sign in to your account to view this order.");const a=document.createElement("a");a.className="button";a.href="account.html?next="+encodeURIComponent("payment.html?order="+id);a.textContent="Sign in";$("#paymentLoading").append(document.createElement("p"),a);return;}await load();}
$("#receiptForm").addEventListener("submit",save);
$("#refreshPayment").addEventListener("click",()=>{if(!busy)load();});registerLogout();init().catch(e=>{block("Unable to open payment portal.");message(err(e),"error");});

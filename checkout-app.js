import {supabase,$,esc,session,readSettings,fetchCatalog,message,err,registerLogout,setBusy,money,todayIndia,readableDate} from "./farm-core.js";
import {isStoreHost} from "./store-host.js";
const KEY="dko_order_basket_v1",REQUEST_KEY="dko_direct_request_v1";
let user=null,settings=null,lines=[],basketRaw="",total=null,busy=false,ready=false,requiredDate=null;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function block(text,link,label){const el=$("#checkoutLoading");el.textContent=text;el.classList.remove("hide");$("#checkoutContent").classList.add("hide");if(link){const a=document.createElement("a");a.href=link;a.className="button";a.textContent=label;el.append(document.createElement("p"),a);}}
function readBasket(){
 try{basketRaw=localStorage.getItem(KEY)||"[]";const rows=JSON.parse(basketRaw);if(!Array.isArray(rows)||rows.length>100)return[];const seen=new Set();
 return rows.map(row=>{const quantity=Number(row?.quantity),variant_id=String(row?.variant_id||""),preferred_date=row?.preferred_date||null;
 if(!uuid.test(variant_id)||!Number.isInteger(quantity)||quantity<1||quantity>1000||seen.has(variant_id)||(preferred_date&&!/^\d{4}-\d{2}-\d{2}$/.test(preferred_date)))throw Error("Invalid basket");seen.add(variant_id);return{variant_id,quantity,preferred_date};});
 }catch{return[];}
}
function requestId(args){
 const fingerprint=JSON.stringify([user.id,args]);try{const record=JSON.parse(sessionStorage.getItem(REQUEST_KEY)||"null");if(record&&record.fingerprint===fingerprint&&uuid.test(record.key))return record.key;const key=crypto.randomUUID();sessionStorage.setItem(REQUEST_KEY,JSON.stringify({fingerprint,key}));return key;}catch{return crypto.randomUUID();}
}
async function load(){
 settings=await readSettings();
 if(!isStoreHost()||!settings.ordering_open){block("Ordering is closed here. You can still browse the catalogue. No order or payment has been created.","./#products","Browse farm products");return;}
 user=await session();if(!user){block("Sign in to request an order. No payment will be requested until approval.","account.html?next=checkout.html","Sign in / create account");return;}
 lines=readBasket();if(!lines.length){block("Choose products and quantities from the farm catalogue first.","./#products","Browse products");return;}
 const [catalog,methods,profile]=await Promise.all([fetchCatalog(),supabase.rpc("direct_payment_methods"),supabase.from("profiles").select("first_name,last_name,phone,address,area,pin_code").eq("id",user.id).maybeSingle()]);
 if(methods.error)throw methods.error;if(profile.error)throw profile.error;
 const p=profile.data||{};const errors=[];let subtotalPaise=0;const dates=new Set();
 $("#checkoutItems").innerHTML=lines.map(l=>{
  const v=catalog.variants.find(x=>x.id===l.variant_id),prod=catalog.products.find(x=>x.id===v?.product_id);
  const amount=v?.price==null?null:Number(v.price),valid=!!(v&&prod&&prod.active&&prod.availability&&v.available&&amount!==null&&Number.isFinite(amount)&&amount>0&&Math.abs(amount*100-Math.round(amount*100))<0.00001);
  if(!valid)errors.push((prod?.name_en||"A selected product")+" is unavailable or unpriced.");else subtotalPaise+=Math.round(amount*100)*l.quantity;
  if(prod?.requires_preferred_date){if(!l.preferred_date||!catalog.dates.some(d=>d.product_id===prod.id&&d.available_on===l.preferred_date&&d.available_on>=todayIndia()))errors.push("Choose a current published date for "+prod.name_en+".");else dates.add(l.preferred_date);}
  return '<div class="item"><span><b>'+esc(prod?.name_en||"Unavailable product")+'</b><br>'+esc(v?.size||"")+' × '+esc(l.quantity)+(l.preferred_date?' · '+esc(readableDate(l.preferred_date)):'')+'</span><strong>'+esc(valid?money(amount*l.quantity):"Unavailable")+'</strong></div>';
 }).join("");
 if(dates.size>1)errors.push("Date-specific products must have the same delivery date. Separate your orders if needed.");requiredDate=dates.size===1?[...dates][0]:null;
 const fee=settings.delivery_fee==null?null:Number(settings.delivery_fee);if(fee===null||!Number.isFinite(fee)||fee<0||Math.abs(fee*100-Math.round(fee*100))>0.00001)errors.push("Delivery charge is not yet configured.");
 else total=(subtotalPaise+Math.round(fee*100))/100;
 if(total===null||total<=0)errors.push("A payable order total is required.");
 $("#checkoutTotal").innerHTML='<div class="item"><span>Items subtotal</span><strong>'+esc(money(subtotalPaise/100))+'</strong></div><div class="item"><span>Delivery charge</span><strong>'+esc(fee===null?"Not configured":money(fee))+'</strong></div><div class="payment-total"><strong>Estimated total</strong><b>'+esc(total===null?"Pending":money(total))+'</b></div>';
 $("#checkoutProfile").innerHTML='<p><b>'+esc([p.first_name,p.last_name].filter(Boolean).join(" ")||"Name not saved")+'</b></p><p>'+esc(p.phone||"Mobile number not saved")+'</p><p>'+esc([p.address,p.area,p.pin_code].filter(Boolean).join(", ")||"Address not saved")+'</p>';
 if(!p.first_name?.trim()||!p.phone?.trim()||p.phone.length<7||!p.address?.trim()||!p.area?.trim()||!/^[0-9]{6}$/.test(p.pin_code||""))errors.push("Complete your delivery profile with name, phone, address, area and PIN code.");
 const d=$("#orderDate");d.min=todayIndia();d.value=requiredDate||todayIndia();if(requiredDate)d.readOnly=true;
 $("#deliverySlot").innerHTML='<option value="">Choose a delivery slot</option>'+ (settings.delivery_slots||[]).map(s=>'<option value="'+esc(s)+'">'+esc(s)+'</option>').join("");if(!(settings.delivery_slots||[]).length)errors.push("Delivery slots have not been set.");
 $("#orderMethod").innerHTML='<option value="">Choose a payment method</option>'+(methods.data?.upi?'<option value="manual_upi">UPI transfer (manual verification)</option>':"")+(methods.data?.bank?'<option value="bank_transfer">Direct bank transfer (manual verification)</option>':"");
 if(!methods.data?.upi&&!methods.data?.bank)errors.push("The owner has not enabled a payment method.");
 ready=errors.length===0;$("#orderFields").disabled=!ready;
 if(!ready)message(errors.join(" "),"error");
 $("#checkoutLoading").classList.add("hide");$("#checkoutContent").classList.remove("hide");
}
async function submit(e){
 e.preventDefault();if(busy||!ready||!user)return;
 const date=$("#orderDate").value,slot=$("#deliverySlot").value,method=$("#orderMethod").value,notes=$("#orderNotes").value.trim();
 if(!date||date<todayIndia()||(requiredDate&&date!==requiredDate)||!slot||!method||!$("#requestConfirm").checked){message("Review the delivery date, slot, payment method and confirmation.","error");return;}
 if(!confirm("Request this order for "+money(total)+"? No payment is made now."))return;
 const args={p_lines:lines,p_delivery_date:date,p_delivery_slot:slot,p_method:method,p_notes:notes||null,p_expected_total:total};
 const b=$("#submitOrder"),key=requestId(args);busy=true;setBusy(b,true);$("#orderFields").disabled=true;
 try{const r=await supabase.rpc("create_direct_order",{p_key:key,...args});if(r.error)throw r.error;if(!uuid.test(String(r.data)))throw Error("Order result could not be confirmed. Check My Account before retrying.");
 try{if(localStorage.getItem(KEY)===basketRaw)localStorage.removeItem(KEY);sessionStorage.removeItem(REQUEST_KEY);}catch{}
 location.href="payment.html?order="+encodeURIComponent(r.data);
 }catch(e){message(err(e)+" Review My Account before resubmitting if unsure.","error");}finally{busy=false;setBusy(b,false);$("#orderFields").disabled=false;}
}
$("#checkoutForm").addEventListener("submit",submit);
registerLogout();load().catch(e=>{block("Checkout could not load. No order has been created.","./#cart","Return to selections");message(err(e),"error");});

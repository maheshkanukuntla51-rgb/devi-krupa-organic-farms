import {supabase,$,esc,err,money,todayIndia,readSettings,setBusy} from "./farm-core.js";
import {deliveryCharge,deliverySlots,upcomingSlots,morningWindow,minuteOfDay,timeLabel,shiftDate} from "./plan-billing.js?v=20261228c";

const inputTime=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
let saved=null,busy=false;
function addWindow(range){
 const row=document.createElement("div");
 row.className="rule-window";
 row.innerHTML='<label class="field">From<input type="time" required></label><label class="field">To<input type="time" required></label><button class="button secondary" type="button">Remove</button>';
 const [start,end]=row.querySelectorAll("input");
 if(range){
   const parts=range.split(" - ");
   try{start.value=inputTime(minuteOfDay(parts[0]));end.value=inputTime(minuteOfDay(parts[1]));}catch{start.value=end.value="";}
 }
 row.querySelector("button").addEventListener("click",()=>{row.remove();preview();});
 $("#deliverySlots").append(row);
 if(!range)start.focus();
}
function amount(id){
 const input=$("#"+id);
 if(input.validity.badInput||input.validity.rangeOverflow||input.validity.rangeUnderflow||input.validity.stepMismatch)
   throw Error("Check the rupee amounts. Use up to two decimal places.");
 return input.value===""?null:Number(input.value);
}
function values(){
 const slots=[...document.querySelectorAll("#deliverySlots .rule-window")].map(row=>
   [...row.querySelectorAll("input")].map(i=>timeLabel(minuteOfDay(i.value))).join(" - "));
 const prefs={delivery_slots:slots,delivery_slot_minutes:Number($("#slotMinutes").value),
   delivery_fee:amount("deliveryFee"),free_delivery_minimum:amount("freeMinimum"),
   free_delivery_from:$("#freeFrom").value||null,free_delivery_until:$("#freeUntil").value||null,
   plan_delivery_start:$("#morningStart").value,plan_delivery_end:$("#morningEnd").value};
 if((prefs.free_delivery_from||prefs.free_delivery_until)&&!prefs.free_delivery_minimum)
   throw Error("Enter a free delivery minimum or clear the promotion dates.");
 if(prefs.free_delivery_from&&prefs.free_delivery_until&&prefs.free_delivery_from>prefs.free_delivery_until)
   throw Error("The last date must be on or after the first date.");
 deliverySlots(prefs);morningWindow(prefs);
 return prefs;
}
function preview(){
 const target=$("#rulePreview");
 try{
   const prefs=values(),day=$("#testDeliveryDate").value;
   if(!day||day<todayIndia())throw Error("Choose today or a future delivery date.");
   const items=amount("testSubtotal"),base=prefs.delivery_fee;
   let bill=base===null?"Enter a fee to preview the total.":"Enter a products total to preview the bill.";
   if(base!==null&&items!==null){
     const subtotal=Math.round(items*100);
     const {fee,remaining}=deliveryCharge("once",subtotal,Math.round(base*100),{...prefs,delivery_fee_enabled:saved?.delivery_fee_enabled},day);
     bill='<div class="item">Delivery <b>'+(fee?money(fee/100):'Free')+'</b></div>'+
       (remaining?'<p>Add '+money(remaining/100)+' more for free delivery.</p>':'')+
       '<div class="payment-total">Products + delivery only <b>'+money((subtotal+fee)/100)+'</b></div>';
   }
   const slots=upcomingSlots(prefs,day);
   target.innerHTML='<h3>One-time order</h3>'+bill+'<h3>Available times</h3><div class="actions">'+
     (slots.map(s=>'<span class="tag">'+esc(s.label)+'</span>').join("")||"No slots left. Try another date.")+
     '</div><h3>All prepaid plans</h3><p>Free morning delivery · '+esc(morningWindow(prefs))+'</p>';
 }catch(e){target.textContent=err(e);}
}
function populate(s){
 saved=s;
 $("#deliveryFee").value=s.delivery_fee??"";
 $("#freeMinimum").value=s.free_delivery_minimum??"";
 $("#freeFrom").value=s.free_delivery_from||"";
 $("#freeUntil").value=s.free_delivery_until||"";
 $("#offerDates").open=!!(s.free_delivery_from||s.free_delivery_until);
 $("#slotMinutes").value=String(s.delivery_slot_minutes??60);
 $("#morningStart").value=(s.plan_delivery_start||"06:00").slice(0,5);
 $("#morningEnd").value=(s.plan_delivery_end||"09:00").slice(0,5);
 $("#deliverySlots").replaceChildren();
 (s.delivery_slots||[]).forEach(addWindow);
 $("#saveDeliveryRules").disabled=false;
 preview();
}
function status(text,failed=false){
 $("#ruleStatus").className=failed?"error":"success";$("#ruleStatus").textContent=text;
}
export function syncQuickFee(fee){
 if(saved)saved.delivery_fee=fee;
 $("#deliveryFee").value=String(fee);
 preview();
}
export function initDeliveryRules(){
 const form=$("#deliveryRuleForm");
 $("#testDeliveryDate").min=todayIndia();
 $("#testDeliveryDate").value=shiftDate(todayIndia(),1);
 $("#addWindow").addEventListener("click",()=>{addWindow();preview();});
 $("#rulesToLaunch").addEventListener("click",()=>document.querySelector('[data-tab="launch"]').click());
 for(const selector of ["#deliveryRuleForm","#testDeliveryDate","#testSubtotal"])$(selector).addEventListener("input",preview);
 form.addEventListener("submit",async e=>{
   e.preventDefault();if(!saved||busy)return;
   const button=$("#saveDeliveryRules");
   try{
     const next=values();
     if(next.delivery_fee==null)throw Error("Enter the one-time fee, or 0 for free delivery.");
     const summary="One-time fee "+money(next.delivery_fee)+(next.free_delivery_minimum&&next.delivery_fee?" · free from "+money(next.free_delivery_minimum):"")+
       "\n"+next.delivery_slot_minutes+"-minute slots · prepaid plans free, "+morningWindow(next);
     if(!confirm("Save these rules for new requests?\n"+summary+"\nExisting bills and ordering status will stay unchanged."))return;
     busy=true;setBusy(button,true);
     const current=await readSettings();
     if(Object.keys(next).some(key=>JSON.stringify(current[key])!==JSON.stringify(saved[key])))
       throw Error("Delivery rules changed elsewhere. Reload and review them before saving.");
     let request=supabase.from("settings").update(next).eq("id",1);
     for(const key of Object.keys(next)){
       if(key==="delivery_slots")request=request.eq(key,"{"+current[key].map(window=>'"'+window+'"').join(",")+"}");
       else request=current[key]==null?request.is(key,null):request.eq(key,current[key]);
     }
     const {data,error}=await request.select("*").maybeSingle();
     if(error)throw error;
     if(!data)throw Error("Could not confirm these rules. Reload and check the saved values.");
     populate(data);
     status("Delivery rules saved. Orders and payments are unchanged.");
   }catch(e){status(err(e),true);}
   finally{busy=false;setBusy(button,false);}
 });
}
export function fillDeliveryRules(settings){
 populate({...settings});
}

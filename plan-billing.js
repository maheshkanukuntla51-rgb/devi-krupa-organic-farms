// Calendar days in India. All arithmetic uses whole paise, including rounding
// a merchandise offer once for the entire plan. PostgreSQL rechecks the amount.
export const plans={once:"One delivery",trial7:"7-day paid trial",monthly30:"30-day subscription",quarterly90:"90-day subscription"};
export const registrationPlan={trial_7:"trial7",monthly_30:"monthly30",quarterly:"quarterly90",occasional:"once"};
export function shiftDate(iso,days){
 const date=new Date(iso+"T00:00:00Z");
 date.setUTCDate(date.getUTCDate()+days);
 return date.toISOString().slice(0,10);
}
export function quote(plan,interval,items,fee,prefs,day){
 const days={once:1,trial7:7,monthly30:30,quarterly90:90}[plan];
 if(!days||(![1,2].includes(interval)&&!(interval===7&&["monthly30","quarterly90"].includes(plan)))||![items,fee].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error("Invalid plan or amount.");
 const count=Math.ceil(days/interval);
 const pct=Number((plan==="monthly30"?prefs.monthly_discount_pct:plan==="quarterly90"?prefs.quarterly_discount_pct:0)??0);
 const bps=Math.round(pct*100);
 if(!Number.isInteger(bps)||bps<0||bps>9999)throw Error("Invalid offer. Please contact the farm.");
 const discount=Number((BigInt(items)*BigInt(count)*BigInt(bps)+5000n)/10000n);
 const delivery=deliveryCharge(plan,items,fee,prefs,day);
 fee=delivery.fee;
 const total=(items+fee)*count-discount;
 if(total<=0||total>999999999999||fee*count>9999999999)throw Error("Check the quantities and delivery charges.");
 return {days,count,pct,discount,total,fee,remaining:delivery.remaining};
}

// One-time fees use the product subtotal before delivery. Offer dates are inclusive in India.
export function deliveryCharge(plan,subtotal,baseFee,prefs,day){
 if(plan!=="once"||prefs.delivery_fee_enabled===false||baseFee===0)return {fee:0,remaining:0};
 const minimum=Math.round(Number(prefs.free_delivery_minimum)*100);
 if(!Number.isSafeInteger(minimum)||minimum<=0||!day||
    (prefs.free_delivery_from&&day<prefs.free_delivery_from)||
    (prefs.free_delivery_until&&day>prefs.free_delivery_until))return {fee:baseFee,remaining:null};
 const remaining=Math.max(0,minimum-subtotal);
 return {fee:remaining?baseFee:0,remaining};
}

export function timeLabel(minutes){
 const h=Math.floor(minutes/60);
 return (h%12||12)+":"+String(minutes%60).padStart(2,"0")+(h<12?" AM":" PM");
}
export function minuteOfDay(value){
 const m=/^(\d{1,2}):([0-5]\d)(?::00)?(?: (AM|PM))?$/.exec(value||"");
 if(!m||Number(m[1])>23||(m[3]&&(Number(m[1])<1||Number(m[1])>12)))throw Error("Enter a valid delivery time.");
 return (m[3]?Number(m[1])%12+(m[3]==="PM"?12:0):Number(m[1]))*60+Number(m[2]);
}
export function morningWindow(prefs){
 const start=minuteOfDay(prefs.plan_delivery_start??"06:00"),end=minuteOfDay(prefs.plan_delivery_end??"09:00");
 if(start>=end||end>720)throw Error("Choose a morning window that ends by noon.");
 return timeLabel(start)+" - "+timeLabel(end);
}
export function deliverySlots(prefs){
 const minutes=Number(prefs.delivery_slot_minutes??60);
 if(![30,60].includes(minutes))throw Error("Choose 30 or 60 minutes.");
 const times=(prefs.delivery_slots||[]).map(range=>{
   const parts=range.split(" - ");
   if(parts.length!==2)throw Error("Check the delivery windows.");
   return parts.map(minuteOfDay);
 }).sort((a,b)=>a[0]-b[0]);
 if(!times.length)throw Error("Add a one-time delivery window.");
 const slots=[];
 let last=0;
 for(const [start,end] of times){
   if(start<last)throw Error("Delivery windows cannot overlap.");
   if(end<=start||(end-start)%minutes)throw Error("Each delivery window must fit whole "+minutes+"-minute slots.");
   for(let t=start;t<end;t+=minutes)slots.push({start:t,label:timeLabel(t)+" - "+timeLabel(t+minutes)});
   last=end;
 }
 return slots;
}
export function upcomingSlots(prefs,day,now=Date.now()){
 const india=new Date(now+330*60000).toISOString();
 const today=india.slice(0,10),clock=minuteOfDay(india.slice(11,16));
 return deliverySlots(prefs).filter(s=>day>today||(day===today&&s.start>clock));
}

// Amounts use whole paise. Loyalty is applied after the product offer and skipped-visit credit.
export function planReward(plan,net,balance,settings){
 const term=plan==="monthly30"?"monthly":plan==="quarterly90"?"quarterly":null;
 if(!term)return {used:0,earned:0};
 const used=Math.min(net,Math.max(0,balance)),due=net-used;
 const amount=Math.round(100*Number(settings[term+"_reward"]||0));
 const minimum=Math.round(100*Number(settings[term+"_reward_minimum"]||0));
 return {used,earned:settings.loyalty_earning_enabled!==false&&due>0&&due>=minimum?amount:0};
}
export function couponSavings(coupon,subtotal){
 if(!coupon||subtotal<Math.round(Number(coupon.minimum)*100))return 0;
 const amount=Math.round(Number(coupon.value)*100);
 const savings=coupon.kind==="percent"?Number((BigInt(subtotal)*BigInt(amount)+5000n)/10000n):amount;
 return savings>0&&savings<subtotal?savings:0;
}
export function couponLabel(c,money){
 return c.code+" · "+(c.kind==="percent"?Number(c.value)+"%":money(c.value))+" off"+
   (Number(c.minimum)>0?" on products worth "+money(c.minimum)+" or more":"");
}

// One-time charges are quoted in integer paise and independently verified by the server.
export function orderExtras(plan,prefs,day,optIn=false){
 if(plan!=="once")return {handling:0,surge:0,donation:0};
 const amount=value=>{const scaled=Number(value??0)*100,n=Math.round(scaled);if(!Number.isSafeInteger(n)||n<0||Math.abs(scaled-n)>0.00001)throw Error("Invalid charge. Contact the farm.");return n;};
 const handling=prefs.handling_enabled===true?amount(prefs.handling_fee):0;
 const surge=prefs.surge_enabled===true&&day&&prefs.surge_from&&prefs.surge_until&&day>=prefs.surge_from&&day<=prefs.surge_until?amount(prefs.surge_fee):0;
 const donation=optIn&&prefs.donation_enabled===true?amount(prefs.donation_amount):0;
 return {handling,surge,donation};
}

// Match plan_progress: allocate the rounded cumulative credit, then take differences.
export function vacationDates(plan,first,last,resume,today){
 const n=Number(plan.deliveries),net=Math.round((Number(plan.price)+Number(plan.applied_credit||0))*100);
 const interval=Number(plan.interval_days);
 if(!Number.isInteger(n)||n<1||n>90||![1,2,7].includes(interval)||!Number.isSafeInteger(net)||net<0)throw Error("Check the current subscription.");
 const cumulative=i=>Number((BigInt(net)*BigInt(i)*2n+BigInt(n))/(BigInt(n)*2n));
 const past=new Set(plan.skipped_days||[]),eligible=[],picked=[];
 let credit=0,next=null;
 for(let i=0;i<n;i++){
  const day=1+i*interval,date=shiftDate(plan.start_date,day-1);
  if(date<=today||date>plan.end_date)continue;
  const skipped=past.has(day);
  if(skipped===resume){
   eligible.push(date);
   if(date>=first&&date<=last){
    picked.push({date,day});
    credit+=cumulative(i+1)-cumulative(i);
   }
  }
  if(!skipped&&date>last&&!next)next=date;
 }
 return {eligible,picked,credit,next};
}

// An urgent delivery uses ordinary store windows, with the owner's extra notice.
export function extraMilkSlots(prefs,day,now=Date.now()){
 const today=new Date(now+330*60000).toISOString().slice(0,10);
 if(day!==today&&day!==shiftDate(today,1))return [];
 const minutes=prefs.extra_milk_notice_minutes;
 if(!Number.isInteger(minutes)||minutes<0||minutes>720)return [];
 return upcomingSlots(prefs,day,now+minutes*60000);
}

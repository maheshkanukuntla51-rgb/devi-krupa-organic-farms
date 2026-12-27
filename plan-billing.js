// Calendar days in India. All arithmetic uses whole paise, including rounding
// a merchandise offer once for the entire plan. PostgreSQL rechecks the amount.
export const plans={once:"One delivery",trial7:"7-day paid trial",monthly30:"30-day subscription",quarterly90:"90-day subscription"};
export const registrationPlan={trial_7:"trial7",monthly_30:"monthly30",quarterly:"quarterly90",occasional:"once"};
export function shiftDate(iso,days){
 const date=new Date(iso+"T00:00:00Z");
 date.setUTCDate(date.getUTCDate()+days);
 return date.toISOString().slice(0,10);
}
export function quote(plan,interval,items,fee,prefs){
 const days={once:1,trial7:7,monthly30:30,quarterly90:90}[plan];
 if(!days||![1,2].includes(interval)||![items,fee].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error("Invalid plan or amount.");
 const count=Math.ceil(days/interval);
 const pct=Number((plan==="monthly30"?prefs.monthly_discount_pct:plan==="quarterly90"?prefs.quarterly_discount_pct:0)??0);
 const bps=Math.round(pct*100);
 if(!Number.isInteger(bps)||bps<0||bps>9999)throw Error("Invalid offer. Please contact the farm.");
 const discount=Number((BigInt(items)*BigInt(count)*BigInt(bps)+5000n)/10000n);
 const total=(items+fee)*count-discount;
 if(total<=0||total>999999999999||fee*count>9999999999)throw Error("Check the quantities and delivery charges.");
 return {days,count,pct,discount,total};
}

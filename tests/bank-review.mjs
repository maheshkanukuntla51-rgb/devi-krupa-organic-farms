import assert from "node:assert/strict";
import fs from "node:fs";
const source=fs.readFileSync(new URL("../bank-review.js",import.meta.url),"utf8");
assert.doesNotMatch(source,/fetch\(|supabase|localStorage|sessionStorage|console\./);
const {compareCredits,validateCredits}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));

const invoice={order:"one",serial:19,method:"manual_upi",phase:"Verified",cost:10101,received:10101,issues:[]};
const proof={order_id:"one",method:"manual_upi",status:"verified",amount:101.01,reference:"00AB/09-55"};
const text="00ab/09-55,101.01";
const check=(raw=text,bill={},payment={})=>compareCredits(raw,[{...invoice,...bill}],[{...proof,...payment}]);
const label=(...args)=>check(...args).details[0].label;
const good=check('UTR\tAmount\r\n"00ab/09-55"\t₹101.01');
assert.equal(good.verified,10101);
assert.equal(good.checks,0);
assert.equal(good.details[0].lines,"2");
assert(!JSON.stringify(good).includes("00AB"));
assert.equal(check("00ab/09-55,101.00").verified,0);
assert.equal(label("00ab/09-55,101.00"),"Amount mismatch");
assert.equal(label("00ab0955,101.01"),"Credit missing");
assert.equal(check("AB/09-55,101.01").checks,2);
const pending=check(text,{phase:"Verification pending",received:0},{status:"unverified"});
assert.equal(pending.verified,0);
assert.equal(pending.pending,10101);
assert.equal(pending.checks,1);
assert.equal(label(text,{}, {status:"unverified"}),"Check invoice and receipt");
assert.equal(label(text,{issues:["Receipt mismatch"]}),"Check invoice and receipt");
assert.equal(label(text,{}, {reference:null}),"Invalid receipt reference");
assert.equal(label(text,{phase:"Unpaid"},{status:"rejected"}),"No receipt submitted");
assert.equal(label(text,{}, {amount:101.02}),"Check invoice and receipt");
assert.equal(label(text,{}, {method:"bank_transfer"}),"Check invoice and receipt");
assert.equal(check(text,{method:"bank_transfer"},{method:"bank_transfer"}).verified,10101);
const duplicate=check(text+"\n"+text.toUpperCase());
assert.equal(duplicate.verified,0);assert.equal(duplicate.entered,20202);
assert.equal(duplicate.details[0].label,"Duplicate credit reference");
assert.equal(duplicate.details[0].lines,"1, 2");
const clash=compareCredits(text,[invoice,{...invoice,order:"two",serial:20}],[proof,{...proof,order_id:"two"}]);
assert.equal(clash.verified,0);assert.equal(clash.details[0].label,"Repeated receipt reference");
assert.equal(compareCredits(text,[invoice],[proof,proof]).verified,0);
for(const method of ["cash","plan_credit"]){
 const r=check(text,{method},{method});
 assert.equal(r.verified,0);assert.equal(r.details[0].invoice,null);
}
const small=check("000012,0.01",{cost:1,received:1},{amount:"0.01",reference:"000012"});
assert.equal(small.verified,1);
for(const raw of ["","UTR,Amount","REF123,0","REF123,0.0001","REF123,1,000.00","REF123,1e2","REF123,-43",
 "REF123,NaN","REF123,0.01,name","<script>,1","=SUM(1),10","REF,1","REF123,1\n".repeat(2001)]){
 assert.throws(()=>validateCredits(raw));
}
assert.throws(()=>check(text+"\nPRIVATE00,password"),e=>e.message.includes("line 2")&&!e.message.includes("PRIVATE"));
console.log("PASS exact paise, leading zeros, duplicate and missing credits, verified versus pending, masked references and invalid input");

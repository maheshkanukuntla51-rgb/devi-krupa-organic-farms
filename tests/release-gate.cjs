const assert=require("node:assert/strict"),{approved,contract}=require("../scripts/release.cjs");
const head="f".repeat(40),policy={managed:true,sha:"a".repeat(40),baseline:"b".repeat(40),kind:"upgrade"};
assert.equal(require("../release-contract.json").contract,contract);
assert.equal(approved({managed:false},"push",head),head);
assert.equal(approved({managed:false},"schedule",head),"");
assert.equal(approved(policy,"push",head),"");
assert.equal(approved(policy,"schedule",head),policy.sha);
assert.equal(approved({...policy,kind:"rollback"},"workflow_dispatch",head),policy.sha);
for(const v of [{},{...policy,sha:"main"},{...policy,sha:policy.baseline},{...policy,kind:"restore-data"}])
 assert.throws(()=>approved(v,"schedule",head));
console.log("Release gate rejects unapproved or incompatible selections");

"""Simulate the final HTTPS site entirely offline. Every request is intercepted."""
from pathlib import Path
import mimetypes,os,tempfile,subprocess
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
base='https://devikrupaorganicfarm.in'
root=Path(__file__).resolve().parents[1]
stub=r"""
export const createClient=()=>{
 const user={id:"example-owner",email:"owner@example.test"};
 const settings={id:1,ordering_open:false,delivery_slots:["6:00 AM - 7:00 AM"],delivery_slot_minutes:60,registration_open:true};
 const product={id:"fish",name_en:"Fish",name_te:"చేప",active:true,availability:true,category_id:1,requires_preferred_date:true,preorder_weekdays:[3,7],preorder_skips:[]};
 const date="2030-01-02";
 return {auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
 from(table){
  const data=({direct_payment_settings:[{id:1,upi_enabled:false,bank_enabled:false,cod_enabled:true}],settings:[settings],user_roles:[{user_id:user.id,role:"owner"}],products:[product],categories:[{id:1,name_en:"Meat",slug:"meat"}],
    variants:[{product_id:"fish",id:"pack",size:"500 g",price:99,available:true}],
    store_delivery_dates:product.preorder_skips.length?[]:[{product_id:"fish",id:null,available_on:date}]})[table]||[];
  const o={data,error:null,count:0,eq(k,v){o.data=o.data.filter(r=>r[k]===v);return o},maybeSingle(){o.data=o.data[0]||null;return o},single(){return o.maybeSingle()}};
  for(const k of ["select","order","limit","range","or","neq","not","in","lte","gte","gt","is","match"])o[k]=()=>o;
  return o;
 },async rpc(name,args){
  const ok=data=>({data,error:null});
  if(name==="owner_store_readiness")return ok({open:settings.ordering_open,slots:settings.delivery_slots,packs:1,priced:4,unavailable:3,products:1,drivers:1,vehicles:1,area_ready:true,fee:0,payments:{upi:true},fssai:!!window.cleared,review:{fssai:!!window.cleared,gst:window.cleared?"documented":"pending",unresolved:0,confirmed:!!window.cleared,ready:!!window.cleared}});
  if(name==="change_store_ordering"){
   if(args.p_expected_open!==settings.ordering_open)throw Error("stale owner");
   (window.switches??=[]).push(args.p_open);
   return ok(settings.ordering_open=args.p_open);
  }
  if(name==="set_delivery_weekdays"){
   window.saved=args;
   product.preorder_weekdays=args.p_days;
   product.preorder_skips=args.p_skips;
   return ok(true);
  }
  return ok([]);
 }};
};
"""
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
 out=Path(tmp)
 subprocess.run(['node','-e',"""require('./scripts/build-store.cjs').build({URL:process.argv[1],CONTEXT:'production'},process.argv[2]);""",base,tmp],cwd=root,check=True)
 policy=(out/'_headers').read_text().splitlines()[1].split(': ',1)[1]
 b=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),headless=True,args=['--no-sandbox','--disable-gpu'])
 p=b.new_page(viewport={"width":360,"height":800},service_workers='block')
 def route(r):
  url=urlsplit(r.request.url)
  if url.hostname=="esm.sh":
   return r.fulfill(content_type='text/javascript',body=stub,headers={'Access-Control-Allow-Origin':'*'})
  f=out/url.path.lstrip('/')
  if url.hostname!='devikrupaorganicfarm.in' or not f.is_file() or not f.resolve().is_relative_to(out):
   return r.abort()
  return r.fulfill(body=f.read_bytes(),content_type=mimetypes.guess_type(f.name)[0] or "application/octet-stream",headers={'Content-Security-Policy':policy} if f.suffix=='.html' else {})
 p.route('**/*',route)
 errors=[]
 p.on("pageerror",lambda e:errors.append(str(e)))
 p.on("dialog",lambda d:d.accept())
 p.on("console",lambda m:errors.append((p.url,m.text[-360:])) if m.type=='error' and 'security policy' in m.text.lower() else None)
 p.set_default_timeout(6500)
 q=p.locator
 p.goto(base+'/owner.html#launch',wait_until='domcontentloaded')
 q('#launchReview').wait_for()
 assert '1 orderable' in q('#launchStock').inner_text()
 assert 'No current' in q('#launchLicence').inner_text()
 assert q('#storeAction').is_disabled() and p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 q('#launchConfirm').check()
 assert q('#storeAction').is_disabled() and not p.evaluate('window.switches')
 assert 'GST applicability' in q("#launchChecks").inner_text()
 q('[data-tab="payments"]').click()
 p.wait_for_function('document.querySelector("#collectionStatus").innerText.includes("missing")')
 assert q('#upiEnabled').is_disabled() and q('#bankEnabled').is_disabled()
 assert q('#codEnabled').is_enabled() and q('#upiId').is_enabled()
 p.evaluate('window.cleared=true')
 q('#checkCollection').click()
 p.wait_for_function('document.querySelector("#launchSummary").innerText.includes("10 of 10")')
 assert not q('#launchConfirm').is_checked()
 q('#launchConfirm').check()
 q('#storeAction').click()
 p.wait_for_function('document.querySelector("#storeAction").innerText.includes("Pause")')
 p.evaluate('window.cleared=false')
 q('#refreshLaunch').click()
 p.wait_for_function('document.querySelector("#launchLicence").innerText.includes("No current")')
 assert q('#storeAction').is_enabled()
 q('#storeAction').click()
 p.wait_for_function('window.switches?.length===2')
 assert p.evaluate('window.switches')==[True,False]
 q('[data-tab="dates"]').click()
 q('[data-skip]').click()
 q('[data-restore]').wait_for()
 assert p.evaluate('window.saved.p_skips')==['2030-01-02']
 q('[data-restore]').click();q('[data-skip]').wait_for()
 assert not q('#preferredDateForm').is_visible()
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 q('[data-day="3"]').uncheck()
 q('[data-days]').click()
 p.wait_for_function('window.saved.p_days.length===1')
 assert p.evaluate('window.saved.p_days')==[7]
 p.set_viewport_size({'width':1366,'height':860})
 q('[data-tab="launch"]').click()
 q('#launchReview').wait_for()
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 for f in out.glob('*.html'):
  p.goto(base+'/'+f.name,wait_until='domcontentloaded')
  p.wait_for_timeout(100)
 assert not errors,errors
 b.close()
print("PASS offline HTTPS site, script policies on all pages, launch confirmation, pause and weekly calendar edits")

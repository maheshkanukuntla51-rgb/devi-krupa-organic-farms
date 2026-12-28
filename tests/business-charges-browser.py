# Optional isolated browser test. Build dist first; no real Supabase requests.
from playwright.sync_api import sync_playwright
from pathlib import Path
import http.server,threading,functools,os
ROOT=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
httpd=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
base=f'http://127.0.0.1:{httpd.server_address[1]}/'
threading.Thread(target=httpd.serve_forever,daemon=True).start()
stub=r'''
export const createClient=()=>{
 const role=localStorage.testRole||"owner",u={id:role,email:role+"@example.test"};
 const defaults={ordering_open:true,registration_open:true,one_time_requests_enabled:true,subscription_requests_enabled:true,coupons_enabled:true,loyalty_earning_enabled:true,maintenance_notice:"",revision:"r0",upi_enabled:true,bank_enabled:false,cod_enabled:false,payment_revision:"2026-12-28T00:00:00Z",checked_at:"2026-12-28T00:00:00Z",delivery_fee_enabled:true,delivery_fee:5,handling_enabled:false,handling_fee:0,surge_enabled:false,surge_fee:0,surge_from:null,surge_until:null,donation_enabled:false,donation_amount:0,charge_revision:"c0"};
 const get=()=>JSON.parse(localStorage.controls||JSON.stringify(defaults));
 const save=o=>localStorage.controls=JSON.stringify(o);
 return {auth:{getUser:async()=>({data:{user:u}}),onAuthStateChange(){},signOut:async()=>({error:null})},
 from(table){let d=table==="settings"?{id:1,...get()}:table==="user_roles"?(role==="customer"?null:{role}):table==="owner_control_audit"?JSON.parse(localStorage.audit||"[]"):[];
 const o={data:d,count:0,error:null,maybeSingle(){return o},single(){return o}};
 for(const k of ["select","eq","order","limit","range","in","or","is","neq","gt"])o[k]=()=>o;return o;},
 async rpc(name,args){
  if(role!=="owner")return {error:{message:"Owner access required"}};
  const s=get();
  if(name==="owner_control_snapshot")return {data:s};
  if(name==="owner_store_readiness")return {data:{open:s.ordering_open,area_ready:true,packs:3,products:2,fee:5,slots:["6:00 AM - 7:00 AM"],payments:{upi:s.upi_enabled,bank:s.bank_enabled},drivers:1,vehicles:1}};
  if(name==="owner_set_charges"){
   if(args.p_revision!==s.charge_revision)return {error:{message:"Charge settings changed elsewhere"}};
   for(const [key,val] of Object.entries(args))if(key!=="p_revision")s[key.replace(/^p_/,"")]=val;
   s.charge_revision=crypto.randomUUID();save(s);return {data:s};
  }
  if(name.startsWith("owner_set_")){
   if(localStorage.stale==="yes"){delete localStorage.stale;return {error:{message:"Controls changed elsewhere"}};}
   const old={...s},pay=name==="owner_set_payment_control",key=args.p_key||"maintenance_notice";
   if(args.p_revision!==(pay?s.payment_revision:s.revision))return {error:{message:"Controls changed elsewhere"}};
   s[key]=key==="maintenance_notice"?args.p_notice:args.p_enabled;
   if(pay)s.payment_revision=new Date(Date.now()).toISOString();else s.revision=crypto.randomUUID();
   save(s);localStorage.audit=JSON.stringify([{changed_at:new Date().toISOString(),section:pay?"payments":"store",previous_state:{[key]:old[key]},new_state:{[key]:s[key]}},...JSON.parse(localStorage.audit||"[]")]);
   return {data:s};
  }
  return {data:[]};
 }};
};
'''
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-gpu'])
 page=b.new_page(viewport={'width':390,'height':844})
 page.route('https://**/*',lambda r:r.abort())
 page.route('https://esm.sh/**',lambda r:r.fulfill(status=200,content_type='text/javascript',body=stub))
 page.set_default_timeout(12000);page.on('dialog',lambda d:d.accept())

 page.goto(base+'owner.html#charges')
 page.locator('#chargeFields:enabled').wait_for()
 assert page.locator('#chargeDeliveryEnabled').is_checked()
 assert not page.locator('#chargeHandlingEnabled').is_checked()
 assert not page.locator('#chargeTestOptIn').is_checked()
 page.locator('#chargeDeliveryEnabled').uncheck()
 page.locator('#chargeHandlingEnabled').check()
 page.locator('#chargeHandlingFee').fill('3.25')
 page.locator('#chargeSurgeEnabled').check()
 page.locator('#chargeSurgeFee').fill('7.50')
 day=page.locator('#chargeTestDay').input_value()
 page.locator('#chargeSurgeFrom').fill(day)
 page.locator('#chargeSurgeUntil').fill(day)
 page.locator('#chargeDonationEnabled').check()
 page.locator('#chargeDonationAmount').fill('11')
 assert '510.75' in page.locator('#chargePreview').inner_text()
 page.locator('#chargeTestOptIn').check()
 assert '521.75' in page.locator('#chargePreview').inner_text()
 page.locator('#chargeSave').click()
 page.wait_for_function('document.querySelector("#chargeStatus").textContent.includes("Saved and confirmed")')
 page.reload();page.locator('#chargeFields:enabled').wait_for()
 assert page.locator('#chargeHandlingFee').input_value()=='3.25'
 assert not page.locator('#chargeTestOptIn').is_checked()
 assert 'Funds held' in page.locator('#donationStats').inner_text()
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
 page.set_viewport_size({'width':1366,'height':900})
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
 page.evaluate('localStorage.testRole="customer"');page.reload()
 page.locator('#loading').get_by_text('Restricted access').wait_for()
 assert not page.locator('#dashboard').is_visible()
 print('PASS owner charges: mobile and desktop, inclusive surge preview, optional donation preview, save/reload and customer denial')
 b.close()

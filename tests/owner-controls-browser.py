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
 const defaults={ordering_open:true,registration_open:true,one_time_requests_enabled:true,subscription_requests_enabled:true,coupons_enabled:true,loyalty_earning_enabled:true,maintenance_notice:"",revision:"r0",upi_enabled:true,bank_enabled:false,cod_enabled:false,payment_revision:"2026-12-28T00:00:00Z",checked_at:"2026-12-28T00:00:00Z"};
 const get=()=>JSON.parse(localStorage.controls||JSON.stringify(defaults));
 const save=o=>localStorage.controls=JSON.stringify(o);
 return {auth:{getUser:async()=>({data:{user:u}}),onAuthStateChange(){},signOut:async()=>({error:null})},
 from(table){let d=table==="settings"?{id:1,...get()}:table==="user_roles"?(role==="customer"?null:{role}):table==="owner_control_audit"?JSON.parse(localStorage.audit||"[]"):[];
 const o={data:d,count:0,error:null,maybeSingle(){return o},single(){return o}};
 for(const k of ["select","eq","order","limit","range","in","or","is","neq"])o[k]=()=>o;return o;},
 async rpc(name,args){
  if(role!=="owner")return {error:{message:"Owner access required"}};
  const s=get();
  if(name==="owner_control_snapshot")return {data:s};
  if(name==="owner_store_readiness")return {data:{open:s.ordering_open,area_ready:true,packs:3,products:2,fee:5,slots:["6:00 AM - 7:00 AM"],payments:{upi:s.upi_enabled,bank:s.bank_enabled},drivers:1,vehicles:1}};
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
 page.goto(base+'owner.html#controls')
 page.get_by_role('button',name='Pause One-time order requests',exact=True).wait_for()
 page.get_by_role('button',name='Pause One-time order requests',exact=True).click()
 page.get_by_role('button',name='Enable One-time order requests',exact=True).wait_for()
 assert page.locator('#controlStore').inner_text()=='Ordering open'
 page.get_by_role('button',name='Pause Subscription requests & renewals',exact=True).click()
 page.get_by_role('button',name='Enable Subscription requests & renewals',exact=True).wait_for()
 page.get_by_role('button',name='Pause One-time coupons',exact=True).click()
 page.get_by_role('button',name='Enable One-time coupons',exact=True).wait_for()
 page.get_by_role('button',name='Enable Cash on delivery',exact=True).click()
 page.get_by_role('button',name='Pause Cash on delivery',exact=True).wait_for()
 page.locator('#controlNotice').fill('Temporary maintenance')
 assert page.locator('#controlNotice').input_value()=='Temporary maintenance'
 page.get_by_role('button',name='Save public notice').click()
 page.wait_for_function('JSON.parse(localStorage.controls).maintenance_notice==="Temporary maintenance"')
 assert 'Public maintenance notice' in page.locator('#controlHistory').inner_text()
 page.locator('#controlEmergency').click()
 page.wait_for_function('document.querySelector("#controlStore").textContent==="Ordering closed"')
 assert page.locator('#controlEmergency').is_disabled()
 page.evaluate('localStorage.stale="yes"')
 page.get_by_role('button',name='Enable One-time order requests',exact=True).click()
 page.wait_for_function('document.querySelector("#controlStatus").textContent.includes("changed elsewhere")')
 assert page.locator('#controlFields').evaluate('(e)=>e.disabled')
 page.locator('#controlRefresh').click()
 page.get_by_role('button',name='Enable One-time order requests',exact=True).wait_for()
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
 with page.expect_download() as dl:page.locator('#controlExport').click()
 assert dl.value.suggested_filename=='devi-krupa-control-status.json'
 print('PASS mobile owner controls: independent switches, confirmation, history, emergency pause, stale state, diagnostic export')
 # Verify desktop layout using the same isolated owner fixture.
 page.set_viewport_size({'width':1366,'height':900});page.reload();page.locator('#controlSwitches .control-row').first.wait_for()
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
 page.evaluate('localStorage.testRole="customer"');page.reload();page.locator('#loading').get_by_text('Restricted access').wait_for()
 assert not page.locator('#dashboard').is_visible()
 print('PASS desktop owner centre and customer access denied')
 b.close()

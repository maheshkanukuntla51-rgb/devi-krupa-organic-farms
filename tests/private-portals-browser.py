from playwright.sync_api import sync_playwright
import http.server,threading,functools,os
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
httpd=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
base=f'http://127.0.0.1:{httpd.server_address[1]}/'
threading.Thread(target=httpd.serve_forever,daemon=True).start()
stub=r'''
export const createClient=()=>{
 const get=()=>localStorage.testRole||"";
 const user=()=>get()?{id:get(),email:get()+"@example.test"}:null;
 const auth={getUser:async()=>({data:{user:user()}}),onAuthStateChange(){},
 signInWithPassword:async({email,password})=>{if(password!=="fixture-password")return {error:{message:"invalid"}};localStorage.testRole=email.split("@")[0];return {data:{user:user()}}},
 signOut:async()=>{delete localStorage.testRole;return {error:null}}};
 return {auth,from(table){let d=table==="settings"?{id:1,ordering_open:false,registration_open:true}:table==="user_roles"?(get()==="customer"?null:{role:get()}):[];
 const o={data:d,count:0,error:null,maybeSingle(){return o},single(){return o}};
 for(const k of ["select","eq","order","limit","range","in","or","is","neq"])o[k]=()=>o;return o;},rpc:async()=>({data:[]})};
};
'''
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-gpu'])
 page=b.new_page(viewport={'width':390,'height':844})
 page.route('https://**/*',lambda r:r.abort())
 page.route('https://esm.sh/**',lambda r:r.fulfill(status=200,content_type='text/javascript',body=stub))
 page.set_default_timeout(10000)
 for portal,section,correct,incorrect in [('owner','dashboard','owner','delivery'),('delivery','authorized','delivery','owner')]:
  u=base+portal+'.html'+('#staff' if portal=='owner' else '')
  page.goto(u);page.evaluate('localStorage.clear()');page.reload()
  page.locator('#loading form').wait_for();assert not page.locator('#'+section).is_visible()
  assert page.url==u
  for role in ('customer',incorrect):
   page.locator('#loading input[name=email]').fill(role+'@example.test')
   page.locator('#loading input[name=password]').fill('fixture-password')
   page.locator('#loading form button').click()
   page.locator('#message.error').wait_for()
   assert not page.locator('#'+section).is_visible()
   assert page.evaluate('localStorage.testRole||""')==''
  page.locator('#loading input[name=email]').fill(correct+'@example.test')
  page.locator('#loading input[name=password]').fill('fixture-password')
  page.locator('#loading form button').click()
  page.locator('#'+section).wait_for(state='visible')
  assert page.url==u
  page.locator('[data-logout]').click()
  page.locator('#loading form').wait_for()
  assert not page.locator('#'+section).is_visible()
  page.evaluate('localStorage.testRole="customer"');page.reload()
  page.get_by_role('button',name='Sign out and use another account').wait_for()
  assert not page.locator('#'+section).is_visible()
  page.get_by_role('button',name='Sign out and use another account').click();page.locator('#loading form').wait_for()
  assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
  print('PASS',portal,'mobile direct entry, anonymous, customer, opposite staff role, authorised role, logout and explicit switch')
 page.goto(base+'account.html?next=owner.html')
 page.locator('#anonymous').wait_for()
 assert not page.locator('a[href*="owner.html"],a[href*="delivery.html"]').count()
 print('PASS public account has no staff links')
 b.close()

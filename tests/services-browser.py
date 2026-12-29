"""Mobile and desktop exercises with simulated Supabase sessions. No outbound messages or orders."""
from pathlib import Path
import os, threading, http.server, functools
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def handle(self):
  try:super().handle()
  except (BrokenPipeError,ConnectionResetError):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_address[1]}/'
stub=r"""
export const createClient=()=>{
 const role=location.pathname.endsWith('owner.html')?'owner':'customer',user={id:role,email:role+"@example.test"};
 const settings={id:1,ordering_open:false,delivery_slots:[],delivery_slot_minutes:60,registration_open:true};
 const rules=Object.fromEntries("daily statement preferences compliance tax branding status qr labels survey season bulk group story visit attendance salary vehicle".split(" ").map(x=>[x,{on:x!=="branding",rev:1,data:{}}]));
 return {auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
 from(table){
  const data=({settings:[settings],user_roles:[{user_id:user.id,role}],products:[{id:"p",category_id:11,name_en:"Gongura Pachadi",active:true}]})[table]||[];
  const o={data,error:null,count:0,eq(k,v){o.data=o.data.filter(r=>r[k]===v);return o},maybeSingle(){o.data=o.data[0]||null;return o},single(){return o.maybeSingle()}};
  for(const k of ["select","order","limit","range","or","neq","not","in","lte","gte","gt","is","match"])o[k]=()=>o;
  return o;
 },async rpc(name,a){
  if(name==="farm_service"){
   if(a.action==="desk")return {data:{rules,logs:[],documents:[],staff:[],vehicles:[],tax:[]}};
   if(a.action==="account")return {data:{features:{statement:{},preferences:{},survey:{questions:["Quality?"],rev:1}},requests:[]}};
   if(a.action==="summary")return {data:{verified:127.5,pending:3,rows:[]}};
   window.last=a;return {data:true};
  }
  if(name==="farm_public")return {data:{}};
  return {data:[]};
 }};
};
"""
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-gpu'])
 p=b.new_page(viewport={"width":360,"height":780},service_workers="block")
 p.route("https://**/*",lambda r:r.abort())
 p.route("https://esm.sh/**",lambda r:r.fulfill(content_type="text/javascript",body=stub))
 p.set_default_timeout(8000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('dialog',lambda d:d.accept())
 q=p.locator
 def go(path):p.goto(base+path,wait_until='domcontentloaded')
 def click(sel):q(sel).first.click()
 def has(sel,msg):p.wait_for_function('a=>document.querySelector(a[0])?.innerText.includes(a[1])',arg=[sel,msg])
 def fits():assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),p.url
 go('owner.html#services')
 has('#tab-services','127.5')
 assert q('.svc-nav button').count()==18
 for f in ['daily','compliance','statement','preferences','tax','branding','status','qr','labels','survey','season','group','bulk','visit','story','attendance','salary','vehicle']:
  click('[data-feature='+f+']')
  assert q('[data-feature='+f+']').get_attribute('aria-pressed')=='true',f
  fits()
 click('[data-feature=qr]');click('[data-action=qr]')
 assert q('#tab-services canvas').count()==1
 with p.expect_download() as download:click('[data-action=svg]')
 assert download.value.path().read_text().startswith('<svg')
 click('[data-feature=status]')
 q('[name=product]:visible').select_option("p")
 q('[name=en]:visible').fill("Today's pick from Mancherial")
 click('form[data-do=status] button')
 q('#tab-services canvas').wait_for()
 assert q('#tab-services canvas').evaluate('n=>[n.width,n.height]')==[1080,1920]
 click('[data-feature=branding]')
 q('#tab-services input[type=file]').set_input_files(ROOT/'assets/install/icon-512.png')
 click('[data-do=icon] button');q('[data-action=upload]').wait_for()
 p.set_viewport_size({"width":1280,"height":800})
 click('[data-tab=payments]');click('#openTaxReview');has('#tab-services','Collection locked');fits()
 go('account.html')
 click('#myServices details summary')
 click('#myServices [data-do=statement] button')
 has('#myServices','127.5');fits()
 q('#myServices details summary').nth(1).click()
 q('#myServices select[name=mode]').select_option("Ring bell")
 q('#myServices textarea[name=note]').fill('Gate')
 click('#myServices [data-do=preferences] button')
 has('#myServices','Saved.')
 assert p.evaluate('last.payload.data.mode')=='Ring bell'
 assert not errors,errors
 b.close()
print('PASS mobile Owner Desk services, QR export, Status graphic, icon preview, GST link, statement and delivery preference')

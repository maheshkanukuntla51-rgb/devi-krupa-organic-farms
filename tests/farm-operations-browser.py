"""Local Chromium with isolated PostgreSQL. No external website or real sign-in."""
import subprocess,json,io
from zipfile import ZipFile
from playwright.sync_api import sync_playwright
import os, http.server, functools, threading
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def handle(self):
  try:super().handle()
  except (BrokenPipeError,ConnectionResetError):pass  # Navigation can cancel an asset download.
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_address[1]}/'
stub=r"""
export const createClient=()=>{
 const role=localStorage.role||"customer",user={id:role,email:role+"@example.test"};
 const call=(k,v)=>window.operations([role,k,v]);
 const local=['expiry_settings','expiry_overview','waste_log','farm_labels','farm_plans','packaging_items','packaging_moves','variants','pack_inventory','products'];
 let listeners=[];
 window.exitFixture=()=>listeners.forEach(fn=>fn("SIGNED_OUT",null));
 return {
  auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(fn){listeners.push(fn)}},
  from(k){
   if(k==='expiry_settings'&&role!=='owner')throw Error('Private data');
   let eq=[];
   const result=async()=>{
    const r=local.includes(k)?await call(k):{data:({profiles:[user],user_roles:[{role,user_id:role}],settings:[{id:1,ordering_open:false,delivery_slots:[],delivery_slot_minutes:60}]})[k]||[]};
    if(r.error)return r;
    const data=r.data.filter(x=>eq.every(([key,value])=>x[key]===value));
    return {data,count:data.length};
   };
   const o={eq(key,value){eq.push([key,value]);return o},async maybeSingle(){const r=await result();return {...r,data:r.data?.[0]}},
     single(){return o.maybeSingle()},then(ok,fail){return result().then(ok,fail)}};
   for(const m of ["select","order","limit","range","or","neq","not","in","lte","gte","gt","is","match"])o[m]=()=>o;
   return o;
  },
  async rpc(k,a){
   if(['manage_wastage','farm_change','farm_demand','read_farm_label'].includes(k))return call(k,a);
   if(k==='customer_inbox')return {data:{items:[],unread:0,total:0}};
   if(k==='catalogue_stock')return {data:{}};
   return {data:[]};
  }
 };
}
"""
db=subprocess.Popen(['node','tests/fixtures/farm-browser-db.mjs'],cwd=ROOT,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
assert db.stdout.readline().strip()=='ready'
def query(a):
 db.stdin.write(json.dumps(a)+'\n');db.stdin.flush()
 result=json.loads(db.stdout.readline())
 return result
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-gpu'])
 page=browser.new_page(viewport={'width':390,'height':844},service_workers='block')
 page.set_default_timeout(8000)
 page.route("https://**/*",lambda r:r.abort())
 page.route("https://esm.sh/**",lambda r:r.fulfill(content_type="text/javascript",body=stub))
 page.route("**/store-host.js",lambda r:r.fulfill(content_type='text/javascript',body=(ROOT/'store-host.js').read_text().replace('storeOrigin = ""','storeOrigin = location.origin')))
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('dialog',lambda d:d.accept())
 q=page.locator
 def go(path):page.goto(base+path,wait_until='domcontentloaded')
 def role(r):page.evaluate('r=>localStorage.role=r',r)
 def has(sel,msg):page.wait_for_function('a=>document.querySelector(a[0])?.innerText.includes(a[1])',arg=[sel,msg])
 def fits():assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),page.url
 page.expose_function("operations",query)
 def action(op,key=None):
  return q('[data-farm="'+op+'"]'+('' if key is None else '[data-key="'+key+'"]')).first
 def act(op,key=None):action(op,key).click()
 def f(n):return q('#foForm [name="'+n+'"]')
 def fill(n,v):f(n).fill(v)
 def ready():q('#foMain').wait_for()
 def tab(k):act('tab',k);ready()
 def save():
  q('#foSubmit').click()
  q('#foForm').wait_for(state='detached')
  ready()
 def fitform():assert q('#foDialog').evaluate('d=>d.scrollWidth<=d.clientWidth+1')
 try:
  go('index.html')
  for r in ['delivery','customer']:
   role(r);go('owner.html?role='+r+'#farm');has('#loading','Restricted access')
   assert q('#dashboard').is_hidden() and not q('#foMain').count()
  role('owner');go('owner.html#farm');ready();fits()
  assert 'could not load' not in q('#loading').inner_text()
  assert not action('add').count()
  tab('controls')
  for setting in ['enabled','qr_enabled','packaging_enabled','production_enabled','forecast_enabled']:
   act('toggle',setting);has('#foStatus','Changes saved');ready()
  act('days');fill('alert_days','5');save()
  tab('batches');has('#foResults','Test supplier');fits()
  act('add');fitform()
  f('variant_id').select_option(index=1)
  today=f('received_on').input_value()
  fill('expires_on',today);fill('batch','Test batch');fill('unit_price','8.25');fill('quantity','3');save()
  has('#foResults','Expires today');q('#expiryAlert').wait_for()
  q('#expiryOpen').click();ready();has('#foResults','Test batch')
  act('record');fitform();f('reason').select_option('expired');fill('quantity','2');f('deduct').check()
  assert not q('#foForm').evaluate('form=>form.checkValidity()')
  f('counted').check();has('#foEffect','5 → 3');save();has('#foResults','₹16.5')
  with page.expect_download() as saved:act('export')
  with ZipFile(saved.value.path()) as z:
   blob=b''.join(z.read(n) for n in z.namelist() if n.endswith('.xml'))
   assert b'Test batch' in blob and b'16.5' in blob and b'expired' in blob
  act('void');assert not f('restore').count();fill('reason','Correct wrong quantity');save()
  has('#foResults','Voided');has('#foResults','₹0')
  tab('packaging');act('material');fill('name','Bottle caps');fill('unit','caps');fill('reorder_at','10');save()
  has('#foResults','Reorder');act('movement');f('kind').select_option('receive');fill('quantity','40');save()
  has('#foResults','40 caps');act('movement');f('kind').select_option('use');fill('quantity','50')
  q('#foSubmit').click();has('#foError','Insufficient');fill('quantity','32');save();has('#foResults','8 caps');fits()
  tab('production');has('#foResults','5 estimated packs');act('plan','00000000-0000-4000-8000-000000000008')
  assert f('planned').input_value()=='5' and f('prepared').evaluate('e=>e.readOnly')
  fill('planned','9');fill('note','Morning milk');save();has('#foResults','Morning milk')
  q('#foLanguage').select_option('te');has('#tab-farm','ఉత్పత్తి');fits()
  tab('batches');fits();act('add');fitform();act('cancel')
  q('#foLanguage').select_option('en');fits()
  q('#foFilters [name=search]').fill('Test supplier')
  act('publish');fill('origin','Mancherial');fill('packed_on',today);f('approved').check();save()
  act('qr');qr=q('#foLabel svg');qr.wait_for();fitform()
  url=q('#foForm a').get_attribute('href')
  assert url.startswith(base+'batch.html#')
  if os.getenv("FARM_QR_VERIFY"):
   import zxingcpp
   from PIL import Image
   assert zxingcpp.read_barcode(Image.open(io.BytesIO(qr.screenshot())).convert('RGB')).text==url
   # Optional print-path verification with Poppler and a barcode reader.
   pdf=page.pdf(format='A4')
   pdftext=subprocess.check_output(['pdftotext','-','-'],input=pdf)
   assert b'Mancherial' in pdftext and b'Test supplier' not in pdftext and pdftext.count(b'\x0c')==1
   png=subprocess.check_output(['pdftoppm','-png','-singlefile','-r','180','-'],input=pdf)
   assert zxingcpp.read_barcode(Image.open(io.BytesIO(png)).convert('RGB')).text==url
  act('cancel');page.set_viewport_size({'width':1280,'height':900});fits()
  role('guest');page.goto(url);has('#facts','Mancherial')
  assert 'Test supplier' not in q('body').inner_text() and '41.25' not in q('body').inner_text()
  q('#language').click();has('#facts','గడువు')
  role('owner');go('owner.html#farm');ready();act('withdraw');has('#foStatus','Changes saved')
  role('guest');page.goto(url);has('#product','Batch unavailable')
  role('owner');go('owner.html#farm');ready();tab('controls');act('toggle','enabled');has('#foStatus','Changes saved')
  tab('batches');assert not action('record').count()
  act('add');page.evaluate('window.exitFixture()')
  assert q('#foForm,#foResults').count()==0 and not page.evaluate('JSON.stringify(localStorage).includes("Test batch")')
  assert not errors,errors
  print('PASS owner/guest, mobile/desktop, expiry alert, stock check, wastage, XLSX, packaging, forecast, plan, QR publish/withdraw, Telugu, logout')
 except Exception:
  print(errors,q('#loading,#foStatus,#foError,#foEffect').all_text_contents())
  raise
 finally:
  browser.close();server.shutdown()
  db.stdin.close();db.wait(timeout=10)

# Optional isolated browser verification. Build dist first.
from playwright.sync_api import sync_playwright
import http.server,threading,functools,os,socket
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
 offline=False
 def do_GET(self):
  if self.offline:
   self.close_connection=True
   try:self.connection.shutdown(socket.SHUT_RDWR)
   except OSError:pass
   return
  super().do_GET()
 def log_message(self,*args):pass
 def translate_path(self,path):
  if path.startswith('/preview/'):path=path[len('/preview'):]
  return super().translate_path(path)
httpd=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
base=f'http://127.0.0.1:{httpd.server_address[1]}/'
threading.Thread(target=httpd.serve_forever,daemon=True).start()
# No live backend requests.
stub='export const createClient=()=>({auth:{getUser:async()=>({data:{user:null}}),onAuthStateChange(){}},from(){let o={data:[],error:null};for(const k of ["select","eq","order","maybeSingle","single","limit"])o[k]=()=>o;return o},rpc:async()=>({data:[]})});'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-gpu'])
 for suffix in ('','preview/'):
  context=b.new_context(viewport={'width':390,'height':844})
  context.route('https://**/*',lambda r:r.abort())
  context.route('https://esm.sh/**',lambda r:r.fulfill(status=200,content_type='text/javascript',body=stub))
  page=context.new_page();page.set_default_timeout(12000)
  root=base+suffix
  page.goto(root);page.locator('.dko-install').wait_for()
  page.evaluate('navigator.serviceWorker.ready.then(r=>r.scope)')
  page.reload();page.wait_for_function('!!navigator.serviceWorker.controller')
  assert page.evaluate('navigator.serviceWorker.controller.scriptURL')==root+'sw.js'
  keys=page.evaluate('''async()=>{const keys=await caches.keys(),c=await caches.open(keys.find(k=>k.startsWith("dko-offline:")));return (await c.keys()).map(r=>r.url)}''')
  assert sorted(keys)==sorted(root+x for x in ['offline.html','assets/install/icon-192.png','assets/install/icon-512.png','assets/install/icon-maskable-512.png'])
  page.goto(root+'owner.html');page.locator('#loading form').wait_for()
  launch=page.evaluate("""async()=>{const link=document.querySelector('link[rel="manifest"]').href;
    const m=await (await fetch(link)).json();return new URL(m.start_url,link).href}""")
  assert launch==root+'owner.html?launch=owner'
  page.goto(launch);page.locator('#loading form').wait_for()
  assert page.url==launch and not page.locator('#dashboard').is_visible()
  assert 'Restricted access' in page.locator('#loading').inner_text()
  assert not page.locator('#productGrid').count()
  assert page.locator('link[rel="apple-touch-icon"]').get_attribute('href').endswith('owner-192.png')
  assert page.locator('.dko-install').is_hidden()
  page.goto(root+'delivery.html')
  page.locator('#loading form').wait_for()
  path=page.evaluate("""async()=>{const url=document.querySelector('link[rel="manifest"]').href;return new URL((await (await fetch(url)).json()).start_url,url).href}""")
  assert path==root+'delivery.html?launch=delivery'
  page.goto(path);page.locator('#loading form').wait_for()
  assert page.locator('#authorized').is_hidden() and page.locator('.dko-install').is_hidden()
  assert page.locator('link[rel="apple-touch-icon"]').get_attribute('href').endswith('delivery-192.png')
  page.goto(launch);page.locator('#loading form').wait_for()
  Handler.offline=True
  context.set_offline(True)
  page.locator('.dko-connectivity').first.wait_for()
  page.goto(root+'owner.html?test=private');page.get_by_role('heading',name="You're offline").wait_for()
  assert page.locator('#dashboard').count()==0
  page.goto(root+'payment.html?order=test');page.get_by_role('heading',name="You're offline").wait_for()
  assert page.locator('form').count()==0
  assert 'ఇంటర్నెట్ కనెక్షన్ లేదు' in page.locator('main').inner_text()
  Handler.offline=False
  context.set_offline(False);page.goto(root+'owner.html');page.locator('#loading form').wait_for()
  print('PASS',root,'installation assets, service worker scope, online restoration, private-page offline fallback')
  context.close()
 b.close()

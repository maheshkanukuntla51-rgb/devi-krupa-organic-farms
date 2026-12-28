"""Local customer and owner fixtures. Never opens WhatsApp or a real database."""
from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
import os, threading, http.server, functools
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
root=Path(__file__).resolve().parents[1]/'dist'
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_address[1]}/'
stub=r"""
export const createClient=()=>{
 const role=localStorage.role||'customer',user={id:role,email:role+'@example.test'};
 const get=()=>({id:1,registration_open:true,ordering_open:false,phone:"9000000000",whatsapp:null,whatsapp_enabled:false,...JSON.parse(localStorage.chat||'{}')});
 const profile={id:user.id,first_name:'Private',last_name:'Customer',address:"Secret address",phone:'9111111111',area:'Mancherial',pin_code:'504208'};
 return {auth:{getUser:async()=>({data:{user:role==='guest'?null:user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
 from(table){
  let patch;
  const data=({settings:[get()],user_roles:[{user_id:user.id,role}],profiles:[profile]})[table]||[];
  const o={data,error:null,count:0,
   update(v){patch=v;return o},
   eq(k,v){o.data=o.data.filter(r=>r[k]===v);return o},is(k,v){return o.eq(k,v)},
   maybeSingle(){
    o.data=o.data[0]||null;
    if(patch){
     if(table!=='settings'||role!=='owner'||Object.keys(patch).sort().join(',')!=='whatsapp,whatsapp_enabled')throw Error("bad update");
     if(localStorage.stale){delete localStorage.stale;o.data=null;return o;}
     if(o.data){localStorage.chat=JSON.stringify(patch);o.data=get()}
    }
    return o;
   },single(){return o.maybeSingle()}};
  for(const k of ["select","order","limit","range","or","neq","not","in","lte","gte","gt","match"])o[k]=()=>o;
  return o;
 },async rpc(name){return {data:name==="customer_inbox"?{items:[],unread:0,total:0}:[]}}};
};
"""
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-gpu'])
 page=b.new_page(viewport={'width':390,'height':844},service_workers='block')
 page.set_default_timeout(7000)
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.route('https://**/*',lambda r:r.abort())
 page.route('https://esm.sh/**',lambda r:r.fulfill(content_type='text/javascript',body=stub))
 page.on('request',lambda r:errors.append("unexpected WhatsApp request") if "wa.me/" in r.url else None)
 q=page.locator
 def go(path):page.goto(base+path,wait_until='domcontentloaded')
 def status(t):page.wait_for_function("t=>document.querySelector('#chatStatus').textContent.includes(t)",arg=t)
 def fits():assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),page.url
 def save():q('#whatsappForm button[type=submit]').click()
 def role(who):page.evaluate('r=>localStorage.role=r',who)
 def verify():
  q('#farmChat').wait_for()
  for i in range(5):
   q('#chatTopic').select_option(str(i))
   for lang,hello in [('te','నమస్కారం'),('hi','नमस्ते'),('en','Hello')]:
    q('#language').select_option(lang)
    assert q('#chatTopic').input_value()==str(i)
    url=urlsplit(q('#inboxSupport').get_attribute('href'))
    data=parse_qs(url.query)
    assert url.scheme=='https' and url.netloc=='wa.me' and url.path=='/919222222222'
    assert list(data)==['text'] and data['text'][0].startswith(hello)
    assert not any(value in data['text'][0] for value in ['Private','Secret','9111111111','504208','@','http'])
    assert q('#inboxSupport').get_attribute('referrerpolicy')=='no-referrer'
    fits()
 try:
  go('index.html');role('owner');go('owner.html#whatsapp')
  status('is off');fits()
  q('#whatsappEnabled').check()
  q('#whatsapp').fill('9000000000?text=hijack')
  assert not q('#whatsapp').evaluate('input=>input.checkValidity()')
  assert not q('#chatTest').get_attribute('href')
  q('#whatsapp').fill('+91 92222 22222')
  assert q('#chatTest').get_attribute('href')=='https://wa.me/919222222222'
  save();status('Saved. WhatsApp support is on')
  assert page.evaluate("JSON.parse(localStorage.chat).whatsapp")=='9222222222'
  page.reload();status('is on')
  page.evaluate("localStorage.stale='1'")
  q('#whatsappEnabled').uncheck();save();status("changed elsewhere")
  q('#chatReload').click();status('is on')
  assert q('#whatsappEnabled').is_checked()
  role('guest');go('index.html?lang=te#contact');verify()
  assert not q('a[href*="owner.html"]').count()
  role('customer');go('account.html')
  q('#updates summary').click();verify()
  page.set_viewport_size({'width':1280,'height':820});fits()
  go('owner.html#whatsapp');q('#loading').get_by_text('Restricted access').wait_for()
  assert not q('#whatsappForm').is_visible()
  role('owner');page.reload();status('is on');fits()
  q('#whatsappEnabled').uncheck();save();status('Saved. WhatsApp support is off')
  assert q('#whatsapp').input_value()=='9222222222'
  role('customer')
  for path in ['index.html','account.html']:
   go(path)
   if path=='index.html':q('#catalogSort').wait_for()
   else:q('#updates summary').click()
   assert q('#farmChat').is_hidden() and not q('#inboxSupport').get_attribute('href')
  assert not errors,errors
  print("PASS owner save, invalid number, reload, stale update, restricted access, public and account chat in three languages, privacy and disabling")
 finally:
  if errors:print(errors)
  b.close()
server.shutdown()

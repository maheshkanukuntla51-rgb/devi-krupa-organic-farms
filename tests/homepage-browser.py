"""Local Chromium with isolated PostgreSQL. No external website or real sign-in."""
import subprocess,json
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
 const local=['home_controls','categories','products','variants','product_available_dates','grocery_lines'];
 user.id='00000000-0000-4000-8000-'+({owner:1,customer:2,delivery:3,guest:0})[role].toString().padStart(12,'0');
 let listeners=[];
 window.exitFixture=()=>listeners.forEach(fn=>fn("SIGNED_OUT",null));
 return {
  storage:{from(){return {upload:path=>call("upload",path),remove:paths=>call("remove",paths[0]),
   getPublicUrl:path=>({data:{publicUrl:location.origin+"/assets/village-cover.webp?test="+path}})}}},
  auth:{getUser:async()=>({data:{user:role==="guest"?null:user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(fn){listeners.push(fn)}},
  from(k){
   if(k==='home_controls'&&role!=='owner')throw Error('Private data');
   let eq=[],patch=null;
   const result=async()=>{
    const r=local.includes(k)?await call(k):{data:({profiles:[user],user_roles:[{role,user_id:user.id}],settings:[{id:1,milk_test_date:new Date(Date.now()+19800000).toISOString().slice(0,10),milk_test_reading:28.75,milk_test_enabled:true,product_logos_enabled:localStorage.logos==="true",ordering_open:false,delivery_slots:[],delivery_slot_minutes:60}]})[k]||[]};
    if(r.error)return r;
    const data=r.data.filter(x=>eq.every(([key,value])=>x[key]===value));
    if(patch){
     if(k!=="settings"||role!=="owner"||Object.keys(patch).join()!=="product_logos_enabled")throw Error('Incorrect logo operation');
     if(data.length){localStorage.logos=patch.product_logos_enabled;Object.assign(data[0],patch);}
    }
    return {data,count:data.length};
   };
   const o={update(v){patch=v;return o},eq(key,value){eq.push([key,value]);return o},async maybeSingle(){const r=await result();return {...r,data:r.data?.[0]}},
     single(){return o.maybeSingle()},then(ok,fail){return result().then(ok,fail)}};
   for(const m of ["select","order","limit","range","or","neq","not","in","lte","gte","gt","is","match"])o[m]=()=>o;
   return o;
  },
  async rpc(k,a){
   if(k==="daily_highlight"&&localStorage.badCard)return {data:{mode:"quote",src:localStorage.badCard,alt:"unavailable"}};
   if(['daily_highlight','owner_highlight','customer_faq','owner_faq','shop_layout','save_home','grocery_suggestions','grocery_update'].includes(k))return call(k,a);
   if(k==='customer_inbox')return {data:{items:[],unread:0,total:0}};
   if(k==='catalogue_stock')return {data:{}};
   return {data:[]};
  }
 };
}
"""
db=subprocess.Popen(['node','tests/fixtures/home-browser-db.mjs'],cwd=ROOT,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
assert db.stdout.readline().strip()=='ready'
def query(a):
 db.stdin.write(json.dumps(a)+'\n');db.stdin.flush()
 result=json.loads(db.stdout.readline())
 if result.get("error"):print(a[1],result["error"])
 return result
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-gpu'])
 page=browser.new_page(viewport={'width':390,'height':844},service_workers='block')
 page.set_default_timeout(13000)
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
 def wait(s):q(s).first.wait_for()
 def click(s):q(s).first.click()
 def home(op):click('[data-home="'+op+'"]')
 def shop(op):click('[data-gl="'+op+'"]')
 def shelves():return q('.menu-shelf').evaluate_all("a=>a.map(x=>x.id)")
 def owner():
  role('owner');go('owner.html?owner=1#homepage');wait('#homeEn')
 def publish():
  click('#homeSave');has('#homeStatus','Homepage saved')
 def visit(lang='en'):
  go('index.html?lang='+lang+'&as='+page.evaluate('localStorage.role||"customer"')+'#products');wait('.menu-shelf')
 def shot(name,selector):
  if os.getenv("MENU_CAPTURE"):
   q(selector).first.evaluate("el=>el.scrollIntoView({block:'center'})");page.wait_for_timeout(400)
   page.screenshot(path='/tmp/hm-'+name+'.png')
 try:
  go('index.html');visit();fits()
  assert shelves()==['shelf-dairy','shelf-honey','shelf-vegetables','shelf-spices','shelf-meat','shelf-section-16']
  assert q('#productGrid h3').count()==8
  assert q('#groceries').is_hidden()
  shot('mobile','#shelf-dairy')
  shot('cover','#home')
  for width in [320,360,390,430,1280]:
   page.set_viewport_size({'width':width,'height':844})
   for lang in ['te','en']:
    page.select_option('#language',lang);wait('.identity .mark img');wait('#customerInstallIcon')
    fits()
    assert q('.identity').bounding_box()['x']+q('.identity').evaluate('e=>e.scrollWidth')<=q('#language').bounding_box()['x']+1
    assert q('#customerInstallIcon').evaluate('x=>x.naturalWidth===192')
  page.set_viewport_size({'width':390,'height':844})
  page.evaluate("localStorage.badCard='data:image/jpeg;base64,AAAA'")
  go('index.html?lang=en&broken-image=1');wait('.menu-shelf');has('#dailyVideoUpdated','Coming soon')
  assert q('#milkTestCard').is_hidden() and q('#dailyVideoSection').is_visible()
  page.evaluate("delete localStorage.badCard");visit()
  def card():
   role('owner');go('owner.html?launch=owner#daily-highlight');has('#cardState','Current display')
   assert q('#milkReading').input_value()=='28.75'
  def publish_image(mode,asset,alt):
   q('#cardMode').select_option(mode);q('#cardFile').set_input_files(ROOT/asset);wait('#cardPreview')
   q('#cardAlt').fill(alt);q('#cardEn').fill('Good morning');q('#cardTe').fill('శుభోదయం')
   click('#publishCard');has('#cardState','Saved.');fits()
  has('#milkTestReading','28.75');has('#milkTestCard','density')
  owner();click('[data-home=highlight]');has('#cardState','Current display')
  q('#cardMode').select_option("quote")
  q('#cardFile').set_input_files({'name':'invalid.png','mimeType':'image/png','buffer':b'invalid'})
  has('#cardState','readable')
  publish_image('quote','assets/install/icon-512.png','Morning message')
  shot('highlight-editor','#daily-highlight')
  role('guest');visit('te');has('#milkTestCard','శుభోదయం')
  assert q('#milkTestCard img').get_attribute('alt')=='Morning message'
  assert not q('#milkTestReading').count()
  for width in (360,390,1280):
   page.set_viewport_size({'width':width,'height':844});fits()
   cardBox=q('#milkTestCard').bounding_box();pic=q('#milkTestCard img').bounding_box()
   assert 1<pic['width']<=cardBox['width']<width*.55 and 1<pic['height']<=cardBox['height'],(cardBox,pic)
   shot('image-'+str(width),'#milkTestCard')
  page.set_viewport_size({'width':390,'height':844})
  card();publish_image('quote','assets/install/icon-192.png','Replaced message')
  publish_image('image','assets/install/icon-512.png','Another picture')
  role('guest');visit();wait('#milkTestCard img')
  assert q('#milkTestCard img').get_attribute('alt')=='Another picture'
  assert 'Replaced message' not in json.dumps(query(['guest','daily_highlight',{}]))
  card();click('#removeCard');has('#cardState','Image removed')
  assert query(['guest','daily_highlight',{}])['data']=={'mode':'hidden'}
  q('#cardMode').select_option('quote');assert q('#cardAlt').input_value()=='Replaced message'
  click('#publishCard');has('#cardState','Saved.')
  click('#hideCard');has('#cardState','Hidden. Saved.')
  role('guest');visit();assert q('#milkTestCard').is_hidden() and q('#dailyVideoSection').is_visible()
  card();click('#restoreCard');has('#cardState','Milk Test. Saved.')
  role('customer');visit();has('#milkTestReading','28.75');has('#milkTestCard','density')
  print("PASS milk test, bilingual photo replacement, hiding, removal, restoring and owner-only editing")
  old=q('[data-photo-product="Cow Milk"]').get_attribute("src")
  role('customer');go('owner.html#homepage');has('#loading','Restricted access');assert not q('#homeEn').count()
  owner();click('[data-tab=settings]');click('#packaging summary');wait('#productLogoExamples img')
  assert q('#productLogoExamples figure').count()==49
  fits()
  click('#productLogos');has('#productLogoStatus','visible')
  click('#faqDesk>summary');wait('[data-field=q]')
  q('[data-field=q]').fill('Private question <img src=x>')
  click('[data-faq=save]');has('#faqDesk [role=status]','Private draft saved')
  fits()
  role('guest');visit()
  wait('#faqTitle');has('#faq','Orders and payments are closed')
  assert q('#faq details').count()==14 and 'Private question' not in q('#faq').inner_text()
  assert q('[data-faq-link]').count()==2
  q('#faq input').fill("GST");assert 0<q('#faq details').count()<14
  q('#faq input').fill("");q('#faq select').select_option('farm');click('#faq summary')
  assert q('#faq details[open] p').is_visible()
  shot('questions','#faqTitle')
  for width in (360,390,768,1280):
   page.set_viewport_size({'width':width,'height':844})
   assert '/packaging/cow-milk.webp' in q('[data-photo-product="Cow Milk"]').get_attribute('src')
   assert '/village-products/brinjal.webp' in q('[data-photo-product="Brinjal"]').get_attribute('src')
   fits()
  page.set_viewport_size({'width':390,'height':844})
  assert not q('[data-photo-product="Brinjal"] + .package-view').count()
  click('[data-photo-product="Cow Milk"] + .package-view');wait('.package-dialog[open]')
  assert 'Illustration' in q('.package-dialog').inner_text()
  fits();page.keyboard.press('Escape');q('.package-dialog').wait_for(state='detached')
  visit('te');has('#faqTitle','ప్రశ్నలు');fits()
  q('#faq input').fill('పాలు');assert q('#faq details').count()>0
  click('[data-photo-product="Cow Milk"] + .package-view');wait('.package-dialog[open]')
  click('.package-dialog button');q('.package-dialog').wait_for(state='detached')
  assert page.evaluate("""async()=>{
   const {photoFor,packagingNames}=await import('./village-photos.js');
   return packagingNames.length===49 && ['Chicken Pickle','Eggs','Mutton','Fish','Live Chicken','Spinach'].every(n=>photoFor(n,true)===photoFor(n,false))
   && packagingNames.every(n=>photoFor(n,true)!==photoFor(n,false));
  }""")
  owner();click('[data-tab=settings]');click('#productLogos');has('#productLogoStatus','restored')
  click('#faqDesk>summary');wait('[data-field=q]')
  assert q('[data-field=q]').input_value().startswith('Private question')
  click('[data-faq=publish]');has('#faqDesk [role=status]','FAQs published')
  role('guest');visit();has('#faq','Private question <img src=x>');assert not q('#faq img').count()
  assert q('[data-photo-product="Cow Milk"]').get_attribute("src")==old
  print("PASS owner packaging switch, original photos, mobile and desktop FAQ, English/Telugu, owner draft and public rendering")
  owner();fits();shot('owner','#homeDraft h2')
  q('#homeUpload').set_input_files(str(ROOT/'assets/village-cover.webp'))
  wait('#homeBanner img[src^="blob:"]')
  q('[data-position=category][data-index="1"]').select_option(index=0)
  click('[data-home=edit][data-id="8"]')
  q('#homeEn').fill('Vegetable basket')
  q('#homeTe').fill('కూరగాయల బుట్ట')
  q('[data-position=product][data-index="1"]').select_option(index=0)
  q('[data-visible="15"]').uncheck()
  q('#homeLists').check();q('#homeReminders').check()
  home('preview');has('#homePreview','Vegetable basket');assert 'Mutton' not in q('#homePreview').inner_text()
  home('language');has('#homePreview','కూరగాయల బుట్ట');fits()
  publish()
  role('guest');visit()
  assert shelves()[0]=='shelf-honey' and 'shelf-meat' not in shelves(),shelves()
  assert not q('[data-filter=mutton]').count()
  assert q('#shelf-vegetables h3').first.inner_text()=='Brinjal'
  assert q('[data-photo-product="Cow Milk"]').get_attribute("src")==old
  click('[data-filter="vegetables"]');assert shelves()==['shelf-vegetables']
  q('#language').select_option('te');has('.shelf-caption','కూరగాయల బుట్ట');fits()
  q('#language').select_option('en');click('[data-filter=all]')
  click('.gl-card');has('#groceries','Sign in')
  role("customer");visit()
  click('.gl-card');wait('#groceryPack');fits()
  shop('suggest');has('#groceries','× 2')
  q('#groceryPack').select_option('00000000-0000-4000-8000-000000000021')
  q('#groceryQty').fill('3');shop('save');has('#groceries','× 3')
  q('#groceryDays').fill('4');shop('remind');has('#groceries','4 days')
  shot('list','#groceries')
  query(['customer','tomorrow',None])
  go('account.html#groceries');has('#groceries','Refill due');fits()
  shop('later');has('#groceries','Next refill');shop('stop')
  q('[data-gl=stop]').wait_for(state='detached')
  page.set_viewport_size({'width':1280,'height':900})
  go("index.html#groceries");wait('[data-gl=basket]');fits()
  shop('basket')
  page.wait_for_function("JSON.parse(localStorage.dko_interest_v1||'[]')[0]?.quantity===3")
  assert not page.evaluate("localStorage.dko_order_basket_v1")
  shot('desktop','#shelf-dairy')
  page.evaluate('window.exitFixture()');assert not q('#groceryPack').count()
  owner();home('none');publish()
  role('guest');visit();wait('#home.cover-off')
  owner();home('reset');q('#homeLists').uncheck();q('#homeReminders').uncheck();publish()
  role('guest');visit();assert 'shelf-meat' in shelves() and shelves()[1]=='shelf-honey'
  assert not q('#home.cover-off').count()
  assert not errors,errors
  print('PASS homepage categories, ordering, hiding, cover upload/removal/reset, grocery list, due/refill controls, bilingual mobile and desktop')
 except Exception:
  print(errors,q('#loading,#homeStatus,#groceryStatus,#productCount').all_text_contents())
  raise
 finally:
  browser.close();server.shutdown();db.stdin.close();db.wait(timeout=10)

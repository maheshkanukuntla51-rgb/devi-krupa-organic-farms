"""Run against dist with Playwright. All accounts, API calls and checkout data are fixtures."""
from pathlib import Path
import os, threading, http.server, functools
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_address[1]}/'
stub=r"""
export const createClient=()=>{
 const role=location.pathname.endsWith('/owner.html')?'owner':'customer',user={id:role,email:role+"@example.test"};
 const settings={id:1,ordering_open:!localStorage.preview,registration_open:!!localStorage.preview,catalogue_revision:"S",stock_alerts_enabled:!localStorage.paused,combos_enabled:true,
  daily_video_enabled:true,daily_video_url:"https://example.test/farm.mp4",daily_video_updated_at:"2026-12-24T23:50:00Z",
  delivery_fee:5,delivery_slots:["6:00 AM - 9:00 AM"],plan_delivery_start:"06:00",plan_delivery_end:"09:00",delivery_slot_minutes:60};
 const ids=[1,2,3,4,5].map(i=>"00000000-0000-4000-8000-00000000000"+i);
 const products=["Bay Leaves (Bagara Leaves)","Green Cardamom (Elaichi)","Cloves","Black Pepper"].map((name_en,i)=>({name_en,description:i===1?"Whole green elaichi pods for tea, sweets and rice.":"",id:String(i+1),category_id:9,active:true,availability:true,name_te:["బిర్యానీ ఆకు","యాలకులు","లవంగాలు","మిరియాలు"][i]}));
 const variants=ids.map((id,i)=>({id,product_id:String([1,2,3,4,1][i]),price:[40,70,30,35,80][i],size:i===4?"100 g":"50 g",available:true}));
 const remaining=()=>({[ids[1]]:0,[ids[0]]:1,...JSON.parse(localStorage.stock||"{}")});
 const watches=()=>localStorage.alert?[{user_id:'customer',variant_id:localStorage.alert}]:[];
 const combos=[{id:"mix",label:"Spice pair",telugu:"మసాలా జోడీ",components:[0,2,3].map(i=>({variant_id:ids[i],quantity:1})),pick_count:2,price:55,order_limit:3,enabled:true,revision:localStorage.changed||"A",coupon_ok:false}];
 const bill={user_id:user.id,kind:"invoice",order_id:ids[0],serial_no:53,business:"Fixture Farm",customer:"సుజాత",address:"Customer, Mancherial",
  delivery_date:"2026-12-28",issued_at:"2026-12-24T23:50:00Z",payment_method:"cash",amount:80,gross:80,visits:1,
  lines:[{product:"Cash",size:"Test 100 g",quantity:2,price:40}]};
 const profile={id:user.id,first_name:"Fixture",last_name:"Customer",phone:"9000000000",address:"Test address",area:"Mancherial",pin_code:"504208"};
 return {auth:{getUser:async()=>({data:{user:localStorage.guest?null:user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
 from(table){
  const data=({settings:[settings],billing_documents:[bill],user_roles:[{user_id:user.id,role}],products,variants,profiles:[profile],stock_watches:watches(),combo_offers:combos,
   pack_inventory:ids.map(variant_id=>({variant_id,revision:"r",remaining:remaining()[variant_id]??null}))})[table]||[];
  const o={data,error:null,count:0,eq(k,v){o.data=o.data.filter(r=>r[k]===v);return o},maybeSingle(){o.data=o.data[0]||null;return o},single(){return o.maybeSingle()}};
  for(const k of ["select","order","limit","range","or","neq","not","in","lte","gte","gt","is","match"])o[k]=()=>o;
  if(table==="products"&&new URLSearchParams(location.search).has("slow")){
   o.then=resolve=>{window.releaseCatalogue=()=>resolve({data,error:null})};
  }
  return o;
 },async rpc(name,a){
  const ok=data=>({data,error:null});
  if(name==="catalogue_stock")return ok(remaining());
  if(name==="set_stock_watch"){if(a.p_watch)localStorage.alert=a.p_variant;else delete localStorage.alert;return ok(null);}
  if(name==="owner_stock_report")return ok({waiting:watches().map(x=>({...x,requests:1})),history:[]});
  if(name==="owner_catalogue_switches"){if(!a.p_alerts)localStorage.paused="1";else delete localStorage.paused;return ok(null);}
  if(name==="owner_pack_stock"){localStorage.stock=JSON.stringify({...remaining(),[a.p_variant]:a.p_remaining});return ok(null);}
  if(name==="owner_save_combo"){localStorage.offer=JSON.stringify(a.p_offer);return ok(a.p_id);}
  if(name==="customer_inbox")return ok({items:[],unread:0,total:0});
  if(name==="delivery_check")return ok("covered");
  if(name==="direct_payment_methods")return ok({cash:true,upi:true});
  if(name==="create_direct_order"){localStorage.submitted=JSON.stringify(a);return {error:{message:"Fixture stopped submission"}};}
  return ok([]);
 }};
};
"""
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-gpu'])
 page=browser.new_page(viewport={"width":390,"height":844},service_workers="block")
 page.route("https://**/*",lambda r:r.abort())
 page.route("https://esm.sh/**",lambda r:r.fulfill(content_type="text/javascript",body=stub))
 page.route("**/store-host.js",lambda r:r.fulfill(content_type='text/javascript',body=(ROOT/'store-host.js').read_text().replace('storeOrigin = ""','storeOrigin = location.origin')))
 errors=[]
 page.on('dialog',lambda d:d.accept())
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_default_timeout(5000)
 locate=page.locator
 def go(path):page.goto(base+path,wait_until='domcontentloaded')
 def click(q):locate(q).first.click()
 def has(q,t):page.wait_for_function('a=>document.querySelector(a[0])?.innerText.includes(a[1])',arg=[q,t])
 def fits():assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),page.url
 try:
  # Customer language changes must not reset live inputs, submit forms or change prices.
  go('?lang=en&slow=1&category=spices#products')
  page.wait_for_function("!!window.releaseCatalogue")
  locate('#language').select_option('te')
  has('#wishlistToggle','సేవ్ చేసిన')
  assert locate('#catalogSort').get_attribute('aria-label')=='క్రమం'
  page.evaluate('releaseCatalogue()')
  has('#productGrid','యాలకులు')
  has('#productGrid','పచ్చి యాలకులు')
  has('#dailyVideoUpdated','తాజా వీడియో')
  assert '25' in locate('#dailyVideoUpdated').inner_text()
  locate('#language').select_option('en')
  has('#dailyVideoUpdated','Updated 25')
  has('#productGrid','Whole green elaichi')
  go('?lang=te&category=spices#products')
  has('#productGrid','యాలకులు')
  assert locate('#language').is_visible() and page.evaluate('document.documentElement.lang')=='te'
  locate('[data-size="1"]').select_option(index=1)
  locate('#language').select_option('en')
  assert locate('[data-size="1"]').input_value().endswith('5')
  has('#productCount','4 products')
  locate('#productSearch').fill('బగారా ఆకు');has('#productCount','1 product')
  locate('#productSearch').fill('ఇలాచి');has('#productCount','1 product')
  locate('#language').select_option('te')
  assert locate('#productCount').inner_text().strip()=='1 ఉత్పత్తి'
  locate('#language').select_option('en')
  go('?category=combos#products')
  pick=locate('.combo-option input[type="checkbox"]:enabled').first
  # Wait for the catalogue, then scroll past the sticky navigation as a phone user would.
  pick.wait_for(state='visible',timeout=10000)
  pick.evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
  pick.check(timeout=10000)
  locate('#language').select_option('te')
  assert pick.is_checked()
  page.evaluate("localStorage.preview='1'")
  go('register.html')
  has('#interestList','యాలకులు')
  assert locate('#language').input_value()=='te'
  locate('#interestSearch').fill('ilachi')
  card=locate('.interest-product:visible')
  assert card.count()==1 and card.locator('summary strong').inner_text()=='యాలకులు'
  card.locator('[data-variant]').first.fill('3')
  locate('#firstName').fill('సుజాత')
  locate('#language').select_option('en')
  assert card.locator('[data-variant]').first.input_value()=='3' and locate('#firstName').input_value()=='సుజాత'
  assert card.locator('summary strong').inner_text()=='Green Cardamom (Elaichi)'
  go('area.html')
  locate('#areaPin').fill('504208')
  locate('#language').select_option('te')
  has('#picker','డెలివరీ ఉందో చూడండి')
  assert locate('#areaPin').input_value()=='504208'
  page.evaluate("localStorage.guest='1'")
  go('account.html?lang=te')
  has('h1','నా ఖాతా')
  locate('#login input[type=email]').fill('sample@example.test')
  locate('#language').select_option('en');has('h1','My Account')
  assert locate('#login input[type=email]').input_value()=='sample@example.test'
  locate('#language').select_option('te')
  for width in (360,1280):
   page.set_viewport_size({'width':width,'height':840})
   for path,selector,expected in [('index.html','.notice','ముందస్తు'),('account.html','h1','నా ఖాతా'),('register.html','h1','ఆసక్తి'),('area.html','h1','డెలివరీ'),('checkout.html','#checkoutLoading','ఆర్డర్లు'),('payment.html','h1','చెల్లింపు'),('invoice.html','#billState','లింక్')]:
    go(path);has(selector,expected);fits()
    assert locate('#language').input_value()=='te' and locate('#language').is_visible()
  assert page.title()=='ఫార్మ్ బిల్లులు'
  page.evaluate("delete localStorage.preview;delete localStorage.guest")
  go('invoice.html?invoice=00000000-0000-4000-8000-000000000001')
  has('#billPaper','మొత్తాలన్నీ భారతీయ రూపాయల్లో')
  has('#billPaper','నిర్ణీత డెలివరీ')
  assert '25' in locate('#billPaper time').first.inner_text()
  for lang in ['en','te']:
   locate('#language').select_option(lang)
   has('#billPaper','Amount due' if lang=='en' else 'చెల్లించాల్సిన')
   assert locate('#billPaper tbody td').first.inner_text().startswith('Cash')
   assert 'సుజాత' in locate('#billPaper').inner_text() and '₹80.00' in locate('#billPaper').inner_text()
   fits()
  go('index.html?lang=te')
  has('#productGrid','యాలకులు')
  click('[data-add="3"]')
  has('#oneTimeOffer','డెలివరీ')
  has('#cartContents','సంఖ్య')
  assert '₹30' in locate('#oneTimeOffer').inner_text() and '₹5' in locate('#oneTimeOffer').inner_text()
  click('[data-remove]')
  page.set_viewport_size({'width':390,'height':844})
  go('index.html?lang=hi');assert locate('#language').input_value()=='hi'
  locate('#language').select_option('en')
  assert not page.evaluate('localStorage.submitted')
  print('PASS English/Telugu mobile and desktop, persistent choice, Hindi fallback, bilingual search, editable customer forms, combo and size selections')
  go('?category=spices#products')
  has('#productCount','4 products')
  assert locate('#categoryGrid .selected').get_attribute('data-filter')=='spices'
  fits()
  locate('[data-size="1"]').select_option(index=1)
  click('[data-wish="1"]')
  assert locate('[data-size="1"]').input_value().endswith('5')
  click('#wishlistToggle')
  has('#productCount','1 product')
  click('#wishlistToggle')
  click('#recentToggle')
  click('.clear-recent')
  has('#productCount','4 products')
  locate('#productSearch').fill('unlisted')
  click('#resetSearch')
  locate('#productSearch').fill('ilachi')
  has('#productCount','1 product')
  click('[data-watch]')
  has('.stock-watch','Cancel alert')
  click('[data-watch]')
  has('.stock-watch','Alert cancelled')
  click('[data-watch]')
  has('.stock-watch','Cancel alert')
  fits()
  go('owner.html#combos')
  has('#bundleStatus','loaded')
  has('#stockReport','1 pending')
  fits()
  locate('#alertsMaster').uncheck()
  click('#bundleSwitches button')
  has('#bundleStatus','switches saved')
  locate('#stockSearch').fill('ilachi')
  locate('#unitsLeft').fill('9')
  click('#inventoryForm button.button:not(.secondary)')
  has('#inventoryHint','9 packs')
  click('[data-edit-combo]')
  locate('#bundlePrice').fill('54')
  click('#comboEditor button:not([type=button])')
  has('#bundleStatus','Combo saved')
  assert page.evaluate("JSON.parse(localStorage.offer).price")==54
  go('account.html#myWatches')
  has('#watchInfo','paused')
  click('[data-cancel-watch]')
  page.wait_for_function('()=>!localStorage.alert')
  go('?category=combos#products')
  has('#comboGrid','Spice pair')
  assert not locate('[data-watch]').count()
  for i in [0,1]:locate('.combo-option input').nth(i).check()
  has('[data-saving]','₹15')
  click('[data-buy-combo]')
  has('#cartContents','Spice pair')
  locate('#language').select_option('te')
  has('#cartContents','మసాలా జోడీ')
  has('#cartContents','లవంగాలు')
  has('#cartContents','ఆదా ₹15')
  assert locate('.combo-row input').input_value()=='1'
  locate('#language').select_option('en')
  click('[data-filter="spices"]')
  click('[data-add="1"]')
  has('#toast','insufficient stock')
  assert page.evaluate("JSON.parse(localStorage.dko_order_basket_v1||'[]')")==[]
  fits()
  go('checkout.html')
  has('#checkoutItems','Combo savings ₹15')
  locate('#language').select_option('te')
  has('#checkoutItems','మసాలా జోడీ')
  has('#checkoutItems','కాంబో ఆదా ₹15')
  has('#finalBill','₹60')
  locate('#language').select_option('en')
  has('#finalBill','₹60')
  assert locate('#orderPlan').is_disabled() and locate('#orderPlan').input_value()=='once'
  fits()
  locate('#deliverySlot').select_option(index=1)
  locate('#orderMethod').select_option('cash')
  locate('#requestConfirm').check()
  click('#submitOrder')
  page.wait_for_function('()=>!!localStorage.submitted')
  args=page.evaluate('JSON.parse(localStorage.submitted)')
  assert args['p_lines'][0]['combo_id']=='mix' and args['p_expected_total']==60
  page.evaluate("localStorage.changed='B'")
  go('checkout.html')
  has('#message','changed or paused')
  go('#cart')
  has('#cartContents','Unavailable combo')
  click('.combo-row button')
  has('#cartContents','empty')
  assert not errors,errors
  print("PASS mobile search, saved size, recent reset, alert, owner report & stock, cancellation when paused, mix, stock cap, checkout and stale price")
 finally:
  if errors:print(errors)
  browser.close()
server.shutdown()

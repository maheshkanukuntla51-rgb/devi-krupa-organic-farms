from playwright.sync_api import sync_playwright
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
import os,json
stub="""
export const createClient=()=>{
 const role=location.pathname.endsWith('/owner.html')?'owner':location.pathname.endsWith('/delivery.html')?'delivery':'customer';
 const user={id:role==='owner'?'boss':role==='delivery'?'drv':'cust',email:'test@example.test'};
 const settings={id:1,delivery_slots:['6:00 AM - 9:00 AM'],plan_delivery_start:'06:00',plan_delivery_end:'09:00',registration_open:false,ordering_open:true,delivery_slot_minutes:60,delivery_fee:5,delivery_fee_enabled:false,handling_enabled:true,handling_fee:3,surge_enabled:true,surge_fee:7,surge_from:'2020-01-01',surge_until:'2099-12-31',donation_enabled:true,donation_amount:11,monthly_discount_pct:0,quarterly_discount_pct:0};
 const now=new Date().toISOString(),today=new Date(Date.now()+330*60000).toISOString().slice(0,10);
 const key='00000000-0000-4000-8000-000000000002',id='00000000-0000-4000-8000-000000000019';
 const people=[{id:'drv',email:'driver@example.test',first_name:'Test',last_name:'Agent'},{id:'cust',first_name:'Test',last_name:'Customer',phone:'9000000000',address:'Example',area:'East',pin_code:'504208',maps_url:'https://maps.google.com/?q=18.87,79.44'}];
 const base={id,user_id:'cust',area:'East',pin_code:'504208',delivery_date:today,delivery_updated_at:null,payment_status:'unverified',status:'pending_review',delivery_slot:'6:00 AM - 7:00 AM',delivery_address:'Example',total_amount:121,delivery_fee:0,handling_fee:3,surge_fee:7,donation_amount:11,payment_method:'cash',created_at:now};
 const lines=[{id:'l',order_id:id,quantity:2,product_name:'Milk',size:'1 L',line_total:100}];
 if(!localStorage.dko_order_basket_v1)localStorage.dko_order_basket_v1=JSON.stringify([{variant_id:key,quantity:2}]);
 const get=()=>JSON.parse(localStorage.row||'null');
 const save=o=>localStorage.row=JSON.stringify(o);
 const cfg=()=>({id:1,cod_enabled:Boolean(localStorage.on),upi_enabled:false,bank_enabled:false,updated_at:'T1'});
 return {auth:{getUser:async()=>({data:{user}}),onAuthStateChange(){}},
 storage:{from(bucket){return {async upload(path,photo,opts){localStorage.upload=JSON.stringify({path,size:photo.size,type:photo.type,bucket});return {data:null}}}}},
 from(table){
  const order=get();
  let data=({settings,profiles:people,products:[{id:'p',name_en:'Milk',availability:true,active:true}],variants:[{id:key,size:'1 L',product_id:'p',price:50,available:true}],
    direct_payment_settings:cfg(),user_roles:[{user_id:'drv',role:'delivery'}],vehicles:[{id:'v1',active:true,plate_number:'TEST001'}],
    orders:order?[order]:[],order_items:lines,dispatch_stops:order?[order]:[],
    payments:order?.status==='delivered'?[{amount:105,method:'cash',status:order.payment_status==='paid_cash'?'verified':'unverified',order_id:id}]:[]})[table]||[];
  const o={data,count:0,error:null,eq(field,v){if(table!=='user_roles'&&Array.isArray(o.data))o.data=o.data.filter(r=>r[field]===v);return o},
   maybeSingle(){o.data=table==='user_roles'?{role}:Array.isArray(o.data)?o.data[0]||null:o.data;return o},
   update(z){if(table!=='direct_payment_settings')throw Error(table);if(z.cod_enabled)localStorage.on='1';else delete localStorage.on;o.data=cfg();return o}};
  for(const k of ['select','in','range','order','single','lte','limit','is','or','neq','gt'])o[k]=()=>o;
  return o;
 },
 async rpc(name,a){
  const data=get();
  if(name==='delivery_check')return {data:'covered'};
  if(name==='direct_payment_methods')return {data:{bank:true,upi:true,cash:true}};
  if(name==='available_order_coupons')return {data:[
   {offer_type:"welcome",offer_title:"Welcome!",code:"FIRST10",kind:"amount",minimum:50,value:10,ends_on:"2099-01-01"},
   {offer_type:"festival",offer_title:"Diwali <img>",code:"LIGHTS",kind:"percent",minimum:100,value:12.5,ends_on:"2099-01-01"},
   {offer_type:"festival",offer_title:"Harvest",code:"HARVEST",kind:"amount",minimum:500,value:25,ends_on:"2099-01-01"},
   {code:"REGULAR",kind:"amount",minimum:50,value:5,ends_on:"2099-01-01"}]};
  if(name==='create_direct_order'){
   const code=a.p_lines[0].coupon_code,discount=code?12.50:0;
   if(code&&(code!=='LIGHTS'||a.p_lines[0].expected_coupon_discount!==discount))throw Error('wrong discount');
   if(a.p_method!=='cash'||a.p_expected_total!==121-discount||a.p_lines[0].donation_opt_in!==true||a.p_lines[0].expected_handling_fee!==3||a.p_lines[0].expected_surge_fee!==7||a.p_lines[0].expected_delivery_fee!==0||a.p_lines[0].expected_donation_amount!==11)throw Error('wrong itemized charges');save({...base,total_amount:121-discount,coupon_discount:discount,coupon_code:code});return {data:id}}
  if(name==='review_direct_order'){save({...data,status:'accepted',payment_status:'cash_due'});return {data:null}}
  if(name==='assign_delivery_order'){save({...data,driver_id:a.p_driver,vehicle_id:a.p_vehicle,status:'assigned'});return {data:null}}
  if(name==='update_assigned_delivery'){if(a.p_status==='delivered')throw Error('missing cash');save({...data,status:a.p_status});return {data:null}}
  if(name==='complete_cash_delivery'){if(+a.p_amount!==105||!a.p_proof)throw Error('cash proof');save({...data,status:'delivered',cash_collected:105,delivered_at:now,delivery_proof_path:a.p_proof});return {data:null}}
  if(name==='confirm_cash_handover'){if(+a.p_amount!==105||a.p_driver!=='drv')throw Error('handover');save({...data,payment_status:'paid_cash'});return {data:null}}
  return {data:[]};
 }
 };
};
"""
import http.server, threading, functools
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
httpd=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
base=f'http://127.0.0.1:{httpd.server_address[1]}/'
threading.Thread(target=httpd.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-gpu'])
 page=b.new_page(ignore_https_errors=True,viewport={'width':1280,'height':900})
 page.set_default_timeout(5500)
 page.route('https://esm.sh/**',lambda r:r.fulfill(status=200,content_type='text/javascript',body=stub))
 if not os.getenv('REAL_MAP'):page.route('https://tile.openstreetmap.org/**',lambda r:r.abort())
 page.on('pageerror',lambda e:print('ERROR',e))
 page.on('dialog',lambda dialog:dialog.accept())
 page.on('console',lambda m:print('console',m.text[:120]) if m.type=='error' and 'net::ERR_FAILED' not in m.text else None)
 l=page.locator
 def wait(query):l(query).first.wait_for()
 def click(query):l(query).first.click()
 errors=[]
 page.on("pageerror",lambda e:errors.append(str(e)))
 page.route("**/store-host.js",lambda r:r.fulfill(content_type='text/javascript',body=(ROOT/'store-host.js').read_text().replace('storeOrigin = ""','storeOrigin = location.origin')))
 def check():
  page.wait_for_timeout(180)
  assert page.evaluate('document.documentElement.scrollWidth-window.innerWidth')==0
 def go(target):page.goto(base+target,wait_until='domcontentloaded')
 def has(selector,part):page.wait_for_function('a=>document.querySelector(a[0])?.innerText.includes(a[1])',arg=[selector,part])
 def value(k):return json.loads(page.evaluate("localStorage.row"))[k]

 go('checkout.html');wait('#orderMethod:enabled')
 assert not l('#donationOptIn').is_checked()
 has('#checkoutTotal','Handling charge');has('#checkoutTotal','High-demand surcharge')
 assert 'Voluntary contribution' not in l('#checkoutTotal').inner_text()
 has('#checkoutTotal','₹110')
 assert l('#orderCoupon').input_value()==''
 has('#specialOffers','Add products worth ₹400')
 assert not l('[data-offer-code=HARVEST]').count() and not l('#specialOffers img').count()
 click('[data-offer-code=FIRST10]');has('#finalBill','coupon FIRST10')
 assert l('#orderCoupon').input_value()=='FIRST10' and '₹100' in l('#finalBill').inner_text()
 l('#language').select_option('te')
 has('#specialOffers','మొదటి ఆర్డర్');has('#checkoutTotal','నిర్వహణ రుసుము')
 assert l('#orderCoupon').input_value()=='FIRST10' and '₹100' in l('#finalBill').inner_text()
 assert l('#specialOffers .selected').count()==1
 l('#language').select_option('en');has('#checkoutTotal','Handling charge')
 l('#requestConfirm').check()
 click('[data-offer-code=LIGHTS]');has('#finalBill','₹97.5')
 assert 'FIRST10' not in l('#finalBill').inner_text() and not l('#requestConfirm').is_checked()
 assert l('#specialOffers .selected').count()==1
 click('[data-offer-code=LIGHTS]');has('#finalBill','₹110')
 assert l('#orderCoupon').input_value()==''
 l('#orderCoupon').select_option('REGULAR');has('#finalBill','₹105')
 page.set_viewport_size({'width':360,'height':800});check()
 l('#orderCoupon').select_option('')
 l('#orderPlan').select_option('monthly30');assert l('#specialOffers').is_hidden()
 l('#orderPlan').select_option('once');assert l('#orderCoupon').input_value()==''
 print('PASS special offers, minimum spend, paise rounding, removal, one at a time and subscription exclusion')
 l('#donationOptIn').check();has('#checkoutTotal','₹121');has('#checkoutTotal','Voluntary contribution')
 l('#orderPlan').select_option('monthly30')
 assert not l('#donationOptIn').is_visible()
 assert 'Handling charge' not in l('#checkoutTotal').inner_text()
 l('#orderPlan').select_option('once')
 assert not l('#donationOptIn').is_checked()
 tomorrow=page.evaluate("new Date(Date.now()+330*60000+86400000).toISOString().slice(0,10)")
 l('#orderDate').fill(tomorrow);l('#deliverySlot').select_option(index=1);l('#orderMethod').select_option('cash')
 l('#donationOptIn').check();has('#finalBill','₹121')
 page.set_viewport_size({'width':390,'height':844});check()
 l('#requestConfirm').check();click('#submitOrder')
 page.wait_for_url('**/payment.html?order=*')
 has('#paymentState','Wait for owner approval')
 assert value('donation_amount')==11
 page.evaluate('localStorage.dko_language="te"')
 go('checkout.html');wait('#orderMethod:enabled');has('#specialOffers','పండుగ ప్రత్యేక ఆఫర్');check()
 l('#orderDate').fill(tomorrow);l('#deliverySlot').select_option(index=1);l('#orderMethod').select_option('cash')
 l('#donationOptIn').check();click('[data-offer-code=LIGHTS]');has('#finalBill','₹108.5')
 l('#requestConfirm').check();click('#submitOrder');page.wait_for_url('**/payment.html?order=*')
 assert value('coupon_discount')==12.5 and value('coupon_code')=='LIGHTS' and value('total_amount')==108.5
 assert not errors,errors
 print('PASS real checkout UI with mock server: no default donation, itemized totals, prepaid exclusion, mobile layout and expected charge payload')
 b.close()

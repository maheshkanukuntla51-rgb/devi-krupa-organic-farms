"""Customer and owner fixtures. No online orders, profile updates or payments."""
from playwright.sync_api import sync_playwright
import os, http.server, functools, threading
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_address[1]}/'
stub=r"""
export const createClient=()=>{
 const role=localStorage.role||'customer',user={id:role,email:role+'@example.test'};
 const conf=()=>({id:1,extra_milk_enabled:false,extra_milk_limit:2,extra_milk_notice_minutes:30,...JSON.parse(localStorage.urgent||"{}"),one_time_requests_enabled:!localStorage.noSingles,
 vacation_resume_enabled:!!localStorage.allowResume,bottles_enabled:!!localStorage.bottles,bottle_rate_paise:Number(localStorage.rate||0),ordering_open:!localStorage.closed,family_essentials_enabled:!!localStorage.master,registration_open:true,
 catalogue_revision:'R',combos_enabled:false,monthly_discount_pct:10,quarterly_discount_pct:15,
 delivery_fee:5,delivery_slots:['6:00 AM - 9:00 AM'],delivery_slot_minutes:60,plan_delivery_start:'06:00',plan_delivery_end:'09:00'});
 const ids=[1,2,3].map(i=>'00000000-0000-4000-8000-00000000000'+i);
 const products=['Cow Milk','Curd','Eggs'].map((name_en,i)=>({id:i+1,name_en,name_te:['పాలు','పెరుగు','గుడ్లు'][i],active:true,category_id:1,availability:true}));
 const variants=ids.map((id,i)=>({id,product_id:i+1,available:true,price:[50,30,40][i],size:['1000 ml','500 g','6 pcs'][i]}));
 if(localStorage.buffalo){
  products.push({id:4,name_en:'Buffalo Milk',name_te:'గేదె పాలు',active:true,category_id:2,availability:true});
  variants.push({id:'00000000-0000-4000-8000-000000000004',product_id:4,available:true,price:70,size:'1 L'});
 }
 const boxes=()=>JSON.parse(localStorage.boxes||'[]');
 const profile={id:user.id,first_name:'Sample',last_name:'Buyer',phone:'9000000000',address:'Farm road',pin_code:'504208',area:'East'};
 const log=()=>JSON.parse(localStorage.log||'[]');
 const count=k=>log().filter(x=>x.action===k).reduce((a,x)=>a+x.units,0);
 const register=()=>({order_id:ids[0],delivery_date:'2030-02-01',user_id:'customer',bottle_rate_paise:1250,packs:2,issued:count("issue"),returned:count("return"),refunded:count("refund")});
 const prior={id:ids[2],user_id:role,invoice_id:ids[0],start_date:"2030-01-01",end_date:"2030-01-30",price:765,payment_status:'verified',interval_days:7,deliveries:5,plan:'monthly30',family_id:boxes()[0]?.id,family_label:"Breakfast box",family_telugu:"అల్పాహార బుట్ట",phase:'scheduled',skipped_days:JSON.parse(localStorage.skipDays||"[]"),applied_credit:0,credited_deliveries:0,earned_credit:0,delivered_count:0};
 return {auth:{getUser:async()=>({data:{user:role==='guest'?null:user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
 from(table){
  const data=({orders:JSON.parse(localStorage.fixtureOrders||'[]'),plan_balances:[{user_id:user.id,available_credit:localStorage.spent?0:prior.skipped_days.length*153,available_reward:0}],daily_harvest:[JSON.parse(localStorage.harvest||'{"id":1,"enabled":false,"revision":"first","harvest_day":"","product_ids":[]}')],bottle_register:[register()],bottle_movements:log(),settings:[conf()],profiles:[profile],user_roles:[{role,user_id:role}],products,variants,plan_progress:localStorage.renew?[prior]:[],family_bundles:boxes().filter(b=>role==='owner'||(b.enabled&&localStorage.master))})[table]||[];
  let add,patch;
  const o={data,error:null,count:0,eq(k,v){o.data=o.data.filter(r=>r[k]===v);return o},
   update(v){patch=v;return o},insert(v){add=v;return o},
   maybeSingle(){
    if(add||patch){
     if(role!=='owner')throw Error('owner only');
     if(table==='settings'&&o.data.length&&'extra_milk_enabled' in patch){
      localStorage.urgent=JSON.stringify(patch);o.data=[conf()];
     }else if(table==='settings'&&o.data.length&&'vacation_resume_enabled' in patch){
      localStorage.allowResume=patch.vacation_resume_enabled?"1":"";
      o.data=[conf()];
     }else if(table==='daily_harvest'&&o.data.length){
      o.data=[{id:1,...patch,revision:crypto.randomUUID()}];localStorage.harvest=JSON.stringify(o.data[0])
     }else if(table==='settings'&&o.data.length&&'bottles_enabled' in patch){
      if(patch.bottles_enabled)localStorage.bottles=1;else delete localStorage.bottles;
      localStorage.rate=patch.bottle_rate_paise;
     }else if(table==='settings'&&o.data.length){
      if(Object.keys(patch).join('')!=='family_essentials_enabled')throw Error('unrelated settings');
      if(patch.family_essentials_enabled)localStorage.master=1;else delete localStorage.master;
     }else if(table==='family_bundles'){
      const list=boxes();
      if(add){const row={...add,id:crypto.randomUUID(),revision:crypto.randomUUID()};list.push(row);o.data=[row]}
      if(patch&&o.data.length){const row=list.find(b=>b.id===o.data[0].id);Object.assign(row,patch,{revision:crypto.randomUUID()})}
      localStorage.boxes=JSON.stringify(list);
     }
    }
    o.data=o.data[0]||null;return o;
   },single(){return o.maybeSingle()}};
  for(const k of ["select","order","limit","range","or","neq","not","in","lte","gte","gt","is","match"])o[k]=()=>o;
  return o;
 },async rpc(k,a){
  if(k==='pause_deliveries'){
   if(a.p_from!=='2030-01-08'||a.p_to!=='2030-01-15')throw Error('wrong vacation range');
   localStorage.skipDays='[8,15]';return {data:2}
  }
  if(k==='resume_deliveries'){
   if(a.p_days.join()!=="8"||a.p_expected_credit!==153)throw Error('wrong restored days or credit');
   localStorage.skipDays='[15]';return {data:1}
  }
  if(k==='log_bottles'){
   if(role!=='owner'||a.p_rate!==1250)throw Error('inconsistent rate or role');
   const all=log();all.unshift({id:a.p_key,action:a.p_action,order_id:a.p_order,method:a.p_method,units:a.p_units,unit_paise:a.p_rate,user_id:'customer',recorded_at:new Date().toISOString()});
   localStorage.log=JSON.stringify(all);
   return {data:a.p_key};
  }
  if(k==='visible_product_labels')return {data:[{product_id:products[0].id,classification:'organic',valid_until:'2032-01-01'}]};
  if(k==='catalogue_stock')return {data:{[ids[0]]:Number(localStorage.milk||50)}};
  if(k==='customer_inbox')return {data:{items:[],unread:0,total:0}};
  if(k==='delivery_check')return {data:'covered'};
  if(k==='direct_payment_methods')return {data:{cash:true,upi:true}};
  if(k==='request_prepaid_plan'){localStorage.submitted=JSON.stringify(a);return {error:{message:"Fixture only"}}}
  if(k==='create_direct_order'&&a.p_lines[0]?.extra_milk){localStorage.extraSent=JSON.stringify(a);return {error:{message:"Fixture only"}}}
  if(k==='create_direct_order')throw Error('unexpected single order');
  return {data:[]}
 }};
};
"""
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
 try:
  go('index.html');role('owner');go('owner.html#family')
  has('#familyState','hidden')
  q('[data-family-starter="0"]').click()
  has('#familyPrices','₹765')
  assert q('[data-units]').count()==3
  q('[data-units="0"]').fill('3');has('#familyPrices','₹990');q('[data-units="0"]').fill('2')
  fits()
  page.evaluate('window.scrollTo(0,document.body.scrollHeight)')
  q('#familyEditor button[type=submit]').click();has('#familySaved','Draft')
  q('#familyMaster').click();has('#familyState','enabled')
  q('[data-tab="harvest"]').click();has('#harvestStatus','hidden')
  q('#harvestSearch').fill("Cow Milk");q('#harvestChoices input').check()
  q('#harvestVisible').check();q('#harvestForm button[type=submit]').click();has('#harvestStatus','until midnight')
  fits()
  q('[data-tab="bottles"]').click();has('#bottleSummary','Paused')
  q('#bottlesEnabled').check();q('#bottleRate').fill('12.50')
  q('#bottleConfig button').click();has('#bottleSummary','Enabled')
  q('#bottleOrder').select_option(index=1);has('#bottleSum','₹25')
  q('#bottleMethod').select_option('upi');q('#bottleEntry button').click()
  has('#bottleBalance','outstanding 2');has('#bottleLog','Issued')
  q('#bottlesEnabled').uncheck();q('#bottleConfig button').click();has('#bottleSummary','Paused')
  q('#bottleOrder').select_option(index=1)
  q('#bottleUnits').fill('1');q('#bottleEntry button').click();has('#bottleSummary','₹12.5 due back')
  q('#bottleAction').select_option('refund');q('#bottleMethod').select_option('cash');q('#bottleEntry button').click()
  has('#bottleLog','Refund paid');has('#bottleSummary','₹0 due back');fits()
  q('#bottlesEnabled').check();q('#bottleConfig button').click();has('#bottleSummary','Enabled')
  q('[data-tab="settings"]').click();has('#resumeStatus','Early returns off')
  q('#allowResume').click();has('#resumeStatus','Early returns enabled')
  role('customer');go('account.html')
  has('#myBottles','₹12.5')
  q('#myBottles summary').click();has('#myBottles','Refund paid')
  assert 'Issued × 2' in q('#myBottles').inner_text()
  role('guest');go('index.html');has('#productCount','3 products');assert q('#family').is_hidden()
  role('owner');go('owner.html#family');q('[data-family-edit]').click()
  q('#familyEnabled').check();q('#familyEditor button[type=submit]').click();has('#familySaved','Published')
  role('guest');page.evaluate("localStorage.closed=1");go('?lang=te#family')
  has('#family','అల్పాహార బుట్ట')
  has('#productGrid','ధృవీకరించిన సేంద్రీయ')
  assert q('.organic-disclosure').count()==3 and q('.organic-disclosure [lang=te]:visible').count()==3
  assert not q('.organic-disclosure [lang=en]:visible').count()
  assert not q('[data-family-plan],[data-single-box]').count()
  q('[data-filter="harvest"]').click()
  assert q('#productGrid h3').count()==1 and 'పాలు' in q('#productGrid h3').inner_text()
  page.evaluate("localStorage.milk=0");go('index.html?lang=en&stock=0');has('#productCount','3 products')
  assert not q('[data-filter="harvest"]').count()
  page.evaluate("delete localStorage.milk")
  page.evaluate("delete localStorage.closed")
  go('?lang=en#family');has('#family','₹765')
  fits()
  q('[data-term="quarterly90"]').click();has('#family','₹1,878.5')
  q('#language').select_option('te');has('#family','13 వారపు')
  fits()
  q('#language').select_option('en')
  link=q('[data-family-plan]').get_attribute('href')
  go(link);has('#checkoutLoading','Sign in')
  assert 'family%3D' in q('#checkoutLoading a').get_attribute('href')
  role('customer');go('index.html#family')
  q('[data-single-box]').click()
  has('#cartContents','Cow Milk')
  basket=page.evaluate('localStorage.dko_order_basket_v1')
  assert len(page.evaluate('JSON.parse(localStorage.dko_order_basket_v1)'))==3
  go(link);has('#finalBill','₹1,878.5')
  has('#bottleTerms','₹25 per delivery')
  assert q('#planInterval').input_value()=='7' and q('#planInterval').is_disabled()
  assert not q('#orderMethod option[value=cash]').count()
  assert q('#orderPlan option').count()==2
  q('#familySchedule summary').click()
  assert q('#familySchedule time').count()==13
  q('#orderPlan').select_option('monthly30');has('#finalBill','₹765')
  q('#orderDate').fill('2030-02-01')
  assert q('#familySchedule time').last.get_attribute('datetime')=='2030-03-01'
  q('#language').select_option('te');has('#familySchedule','వారపు');has('#bottleTerms','డిపాజిట్')
  fits()
  q('#language').select_option('en')
  q('#orderMethod').select_option('manual_upi')
  q('#requestConfirm').check();q('#submitOrder').click()
  page.wait_for_function('!!localStorage.submitted')
  a=page.evaluate('JSON.parse(localStorage.submitted)')
  assert a['p_interval']==7 and a['p_plan']=='monthly30' and a['p_expected_total']==765
  assert len(a['p_lines'])==3 and a['p_lines'][0]['family_revision'] in link
  assert a['p_lines'][0]['expected_unit_price']==50 and a['p_lines'][0]['quantity']==2
  assert page.evaluate('localStorage.dko_order_basket_v1')==basket
  page.evaluate('localStorage.renew=1');go('checkout.html?renew=00000000-0000-4000-8000-000000000003')
  has('#finalBill','₹765');assert q('#orderDate').get_attribute('min')=='2030-02-05'
  go('account.html')
  q('[data-vacation-title]').click()
  q('[data-pause] input[name=first]').fill('2030-01-08')
  q('[data-pause] input[name=last]').fill('2030-01-15')
  has('[data-vacation-preview]','₹306');has('[data-vacation-preview]','2030-01-22')
  q('#language').select_option('te');has('[data-vacation-preview]','క్రెడిట్');fits();q('#language').select_option('en')
  q('[data-pause] button[type=submit]').click();has('#message','Deliveries skipped')
  page.evaluate('localStorage.spent=1');page.reload()
  q('[data-vacation-title]').click();q('[data-pause] select').select_option('resume')
  has('[data-vacation-preview]','insufficient');assert q('[data-pause] button[type=submit]').is_disabled()
  page.evaluate('delete localStorage.spent');page.reload()
  q('[data-vacation-title]').click();q('[data-pause] select').select_option('resume')
  has('[data-vacation-preview]','₹153')
  q('[data-pause] button[type=submit]').click();has('#message','Deliveries restored')
  assert page.evaluate("localStorage.skipDays")=='[15]'
  page.set_viewport_size({'width':1330,'height':880});fits()
  page.evaluate('localStorage.milk=15');go('index.html#family')
  q('[data-family-plan]').wait_for();q('[data-term=quarterly90]').click()
  has('#family','Not enough stock');assert not q('[data-family-plan]').count()
  role('owner');go('owner.html#family');q('[data-family-pause]').click();has('#familySaved','paused')
  role('customer');go(link);has('#checkoutLoading','paused')
  go('owner.html#family');has('#loading','Restricted access');assert not q('#familyEditor').is_visible()
  page.set_viewport_size({'width':390,'height':844})
  page.evaluate("delete localStorage.renew; delete localStorage.spent")
  go('index.html');has('#productCount','3 products');assert q('#extraMilkLink').is_hidden()
  go('checkout.html?milk=1');has('#checkoutLoading','paused')
  role('owner');go('owner.html#extra-milk');has('#extraMilkStatus','off')
  q('#extraMilkEnabled').check();q('#extraMilkLimit').fill("3");q('#extraMilkNotice').fill("45")
  q('#extraMilkSettingsForm button').click();has('#extraMilkStatus','Saved.');fits()
  role('guest');go('index.html?lang=te');has('#extraMilkLink','అదనంగా')
  q('#extraMilkLink').click();q('#checkoutLoading a').first.wait_for()
  assert 'milk%3D1' in q('#checkoutLoading a').first.get_attribute('href')
  role('customer');go('account.html?lang=en')
  q('#extraMilkLink').click();q('#milkPicker').wait_for()
  assert q('#milkPack option').count()==1
  assert 'Cow Milk' in q('#milkPack option').inner_text()
  assert q('#milkUnits').get_attribute("max")=='3'
  has('#milkPolicy','45 minutes')
  q('#milkDay').select_option(index=q('#milkDay option').count()-1)
  target=q('#milkDay').input_value()
  q('#milkUnits').fill("4");assert q('#milkReview').is_disabled()
  q('#milkUnits').fill("2");has('#milkSubtotal','₹100')
  q('#language').select_option('te');has('#milkIntro','అదనపు పాలు');fits()
  q('#language').select_option('en')
  q('#milkReview').click();has('#finalBill','₹105');has('#bottleTerms','₹25 per delivery')
  assert q('#orderPlan').is_disabled() and q('#orderPlan').input_value()=='once'
  assert q('#orderDate').input_value()==target and not q('#orderDate').is_editable()
  assert q('#orderPlan option').count()==1 and q('#deliverySlot option').count()==4
  q('#deliverySlot').select_option(index=1);q('#orderMethod').select_option('cash')
  q('#requestConfirm').check();q('#submitOrder').click()
  page.wait_for_function('!!localStorage.extraSent')
  sent=page.evaluate('JSON.parse(localStorage.extraSent)')
  assert sent['p_method']=='cash' and sent['p_delivery_date']==target and sent['p_expected_total']==105
  assert len(sent['p_lines'])==1 and sent['p_lines'][0]['extra_milk'] and sent['p_lines'][0]['quantity']==2
  assert sent['p_lines'][0]['expected_unit_price']==50 and 'p_interval' not in sent
  assert page.evaluate('localStorage.dko_order_basket_v1')==basket
  page.evaluate('localStorage.milk=1;localStorage.buffalo=1');go('checkout.html?milk=1')
  q('#milkPack').select_option(value='00000000-0000-4000-8000-000000000001');has('#milkBounds','1 pack')
  assert q('#milkPack option').count()==2
  q('#milkPack').select_option(value='00000000-0000-4000-8000-000000000004');has('#milkSubtotal','₹70')
  q('#milkUnits').fill("3");has('#milkSubtotal','₹210')
  assert q('#milkPhoto').get_attribute("src").endswith("buffalo-milk.webp")
  q('#language').select_option('te');has('#milkPack','గేదె పాలు');fits()
  q('#language').select_option('en');page.evaluate('delete localStorage.buffalo')
  page.evaluate('localStorage.milk=0');go('checkout.html?milk=1&lang=en');has('#checkoutLoading','No extra milk')
  page.evaluate("localStorage.milk=10;localStorage.noSingles=1");go('checkout.html?milk=1');has('#checkoutLoading','paused')
  page.evaluate("delete localStorage.noSingles");go('checkout.html?milk=1&registration=1');has('#checkoutLoading','paused')
  page.evaluate('''day=>localStorage.fixtureOrders=JSON.stringify([2,0].map((packs,i)=>({
   id:"00000000-0000-4000-8000-00000000000"+(i+1),user_id:"customer",extra_milk_units:packs,created_at:new Date().toISOString(),
   delivery_date:day,delivery_slot:"6:00 AM - 7:00 AM",payment_method:"cash",payment_status:"unverified",status:"pending_review",total_amount:105,delivery_fee:5,area:"East",pin_code:"504208",delivery_address:"Farm road"
  })))''',target)
  go('checkout.html?milk=1');q('#milkDay').select_option(value=target);has('#milkBounds','1 pack')
  q('#milkUnits').fill('2');assert q('#milkReview').is_disabled()
  role('owner');go('owner.html#orders');has('#milkPending','1 awaiting review')
  assert q('#ordersTable tbody tr').count()==2
  q('#milkOrdersOnly').check();has('#orderCount','1 of 2');has('#ordersTable','Extra milk × 2')
  assert q('#ordersTable tbody tr').count()==1
  print('PASS emergency milk controls, pack eligibility, sign-in, paused, stock, term, price, deposit, basket isolation and mobile Telugu')
  assert not errors,errors
  print('PASS vacation preview, early return, spent credit block, bottle register, partial returns, deposit notice and refund history, weekly boxes, templates, private drafts, public switch, stock, pricing, checkout isolation, dates, renewals and access')
 finally:
  if errors:print(errors)
  browser.close()
server.shutdown()

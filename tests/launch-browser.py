"""Simulate the final HTTPS site entirely offline. Every request is intercepted."""
from pathlib import Path
import mimetypes,os,tempfile,subprocess
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
base='https://devikrupaorganicfarm.in'
root=Path(__file__).resolve().parents[1]
stub=r"""
export const createClient=()=>{
 const user={id:"example-owner",email:"owner@example.test"};
 const settings={id:1,ordering_open:false,catalogue_revision:"test",delivery_slots:["6:00 AM - 7:00 AM"],delivery_slot_minutes:60,registration_open:true};
 if(location.hash==="#delivery-review")Object.assign(settings,{delivery_fee:25,delivery_fee_enabled:true,free_delivery_minimum:199,handling_enabled:true,handling_fee:3});
 if(location.hash==="#plan-preview")window.savedRules=Object.assign(settings,{delivery_fee:null,delivery_fee_enabled:true,free_delivery_minimum:199,handling_enabled:true,handling_fee:3,monthly_discount_pct:10,quarterly_discount_pct:15});
 const product={id:"fish",name_en:"Fish",name_te:"చేప",active:true,availability:true,category_id:1,requires_preferred_date:true,preorder_weekdays:[3,7],preorder_skips:[]};
 const date="2030-01-02";
 return {auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
 from(table){
  const data=({direct_payment_settings:[{id:1,upi_enabled:false,bank_enabled:false,cod_enabled:true}],settings:[settings],user_roles:[{user_id:user.id,role:"owner"}],products:[product],categories:[{id:1,name_en:"Meat",slug:"meat"}],
    variants:[{product_id:"fish",id:"pack",size:"500 g",price:99,available:true},{product_id:"fish",id:"large",size:"1000 g",price:175,available:true}],
    pack_inventory:[{variant_id:"pack",remaining:null},{variant_id:"large",remaining:0}],
    store_delivery_dates:product.preorder_skips.length?[]:[{product_id:"fish",id:null,available_on:date}]})[table]||[];
  const o={data,error:null,count:0,eq(k,v){o.data=o.data.filter(r=>r[k]===v);return o},maybeSingle(){o.data=o.data[0]||null;return o},single(){return o.maybeSingle()}};
  for(const k of ["select","order","limit","range","or","neq","not","in","lte","gte","gt","is","match"])o[k]=()=>o;
  return o;
 },async rpc(name,args){
  const ok=data=>({data,error:null});
  if(name==="verified_delivery_candidate")return ok(args.p_email==="agent@example.test"?{id:"fixture-agent",first_name:"Test",last_name:"Agent"}:null);
  if(name==="grant_verified_delivery"){window.granted=args;return ok(true);}
  if(["create_direct_order","request_prepaid_plan"].includes(name))window.orderAttempts=true;
  if(name==="owner_opening_stock"){
   const rows=window.counted??=[
    {pack:"milk",product:"p1",name:"Cow Milk",price:49,size:"500 ml",remaining:null,revision:"m1"},
    {pack:"ghee",product:"p2",name:"Ghee <img>",price:30,size:"50 g",remaining:4,revision:"g1"},
    {pack:"oil",product:"p3",name:"Oil",price:450,size:"1000 ml",remaining:6,revision:"o1"}
   ];
   if(window.countOffline)return {error:{message:"offline"}};
   if(window.countBroken)return ok({});
   if(window.countBlocked)return ok({open:true,rows:[],saved:0});
   const edits=args.p_counts;
   if(edits){
    (window.countWrites??=[]).push(edits);
    if(window.countConflict)return {error:{message:"stale inventory"}};
    for(const e of edits){
     const r=rows.find(r=>r.pack===e.pack);
     if(r.revision!==e.revision)throw Error("stale");
     r.remaining=e.units;r.revision+="x";
    }
   }
   return ok({open:false,saved:edits?.length||0,rows:structuredClone(rows)});
  }
  if(name==="delivery_area_state"){
   if(window.offlineRoute)return {error:{message:"unavailable"}};
   return ok(window.emptyRoute?{points:[],pins:[],revision:"draft",draft:null,draft_pins:["504208"]}:{points:[[18.8,79.4],[18.9,79.4],[18.9,79.5]],pins:["504208"],draft:[[18,79]]});
  }
  if(name==="delivery_check"){
   window.checkedAddress=args;
   return ok(window.emptyRoute?"pending":args.p_pin==="504208"?"covered":"outside");
  }
  if(name==="owner_stock_report")return ok({waiting:[],history:[]});
  if(name==="owner_pack_review"){
   window.reviewCount=(window.reviewCount||0)+1;
   if(window.offlineReview)return {error:{message:"unavailable"}};
   const base={name:"Fish",product:"fish",pack:"pack",category:"Meat",telugu:"చేప",size:"500 g",price:99,priced:true,issues:[],stock:"unlimited",remaining:null,next_day:date};
   const rows=[base,{...base,pack:"large",size:"1000 g",price:175,issues:["empty"],stock:"counted",remaining:0},
     {...base,name:"Ghee",pack:"ghee",product:"p3",category:"Dairy",telugu:"నెయ్యి",issues:["category","stock"],next_day:null},
     {...base,name:"Mutton",pack:"mutton",product:"p4",telugu:"",issues:["date"],next_day:null},
     ...Array.from({length:10},(_,i)=>({...base,name:"=Apple <img> "+i,pack:"apple"+i,product:"a"+i,category:"Fruit",
       telugu:"",price:null,priced:false,issues:["price","listing"],next_day:null}))];
   if(location.hash==="#plan-preview")rows.push(
     {...base,name:"Cow Milk",product:"c",pack:"m1",size:"500 ml",price:49,issues:["stock"],next_day:null},
     {...base,name:"Ghee <img>",product:"g",pack:"g1",size:"50 g",price:30,remaining:4,stock:"counted",next_day:null});
   return ok({day:"2026-12-30",checked_at:"2026-12-30T00:00:00Z",rows});
  }
  if(name==="owner_store_readiness")return ok({open:settings.ordering_open,slots:settings.delivery_slots,packs:1,priced:4,unavailable:3,products:1,drivers:1,vehicles:1,area_ready:!window.emptyRoute,fee:settings.delivery_fee===undefined?0:settings.delivery_fee,payments:{upi:true},fssai:!!window.cleared,review:{fssai:!!window.cleared,gst:window.cleared?"documented":"pending",unresolved:0,confirmed:!!window.cleared,ready:!!window.cleared}});
  if(name==="change_store_ordering"){
   if(args.p_expected_open!==settings.ordering_open)throw Error("stale owner");
   (window.switches??=[]).push(args.p_open);
   return ok(settings.ordering_open=args.p_open);
  }
  if(name==="set_delivery_weekdays"){
   window.saved=args;
   product.preorder_weekdays=args.p_days;
   product.preorder_skips=args.p_skips;
   return ok(true);
  }
  return ok([]);
 }};
};
"""
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
 out=Path(tmp)
 subprocess.run(['node','-e',"""require('./scripts/build-store.cjs').build({URL:process.argv[1],CONTEXT:'production'},process.argv[2]);""",base,tmp],cwd=root,check=True)
 policy=(out/'_headers').read_text().splitlines()[1].split(': ',1)[1]
 b=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),headless=True,args=['--no-sandbox','--disable-gpu'])
 p=b.new_page(viewport={"width":360,"height":800},service_workers='block')
 def route(r):
  url=urlsplit(r.request.url)
  if url.hostname=="esm.sh":
   return r.fulfill(content_type='text/javascript',body=stub,headers={'Access-Control-Allow-Origin':'*'})
  f=out/url.path.lstrip('/')
  if url.hostname!='devikrupaorganicfarm.in' or not f.is_file() or not f.resolve().is_relative_to(out):
   return r.abort()
  return r.fulfill(body=f.read_bytes(),content_type=mimetypes.guess_type(f.name)[0] or "application/octet-stream",headers={'Content-Security-Policy':policy} if f.suffix=='.html' else {})
 p.route('**/*',route)
 errors=[]
 p.on("pageerror",lambda e:errors.append(str(e)))
 p.on("dialog",lambda d:d.accept())
 p.on("console",lambda m:errors.append((p.url,m.text[-360:])) if m.type=='error' and 'security policy' in m.text.lower() else None)
 p.set_default_timeout(6500)
 q=p.locator
 p.goto(base+'/owner.html#launch',wait_until='domcontentloaded')
 q('#launchReview').wait_for()
 assert '1 orderable' in q('#launchStock').inner_text()
 assert 'No quantity limit' in q('#stockLinks').inner_text() and 'Sold out' in q('#stockLinks').inner_text()
 assert 'No current' in q('#launchLicence').inner_text()
 assert q('#storeAction').is_disabled() and p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 assert not p.evaluate('window.reviewCount')
 q('#packReview summary').click()
 q('#packRows article').first.wait_for()
 def fits():
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  assert p.evaluate('document.querySelector("#packReview").scrollWidth<=document.querySelector("#packReview").clientWidth+1')
 for width in (320,360,390,768,1280):
  p.set_viewport_size({'width':width,'height':825});fits()
  if os.getenv("PACK_SHOT") and width in (360,1280):
   q('#packReview').screenshot(path='/tmp/stock-'+str(width)+'.png')
 p.set_viewport_size({'width':360,'height':800})
 assert q('#packRows article').count()==4 and "No quantity limit" in q('#packRows').inner_text()
 assert 'Zero packs left' in q('#packRows').inner_text() and 'No upcoming delivery date' in q('#packRows').inner_text()
 q('#packFilter').select_option('blocked')
 assert q('#packRows article').count()==3
 q('#packCategory').select_option('Dairy')
 assert 'Category hidden' in q('#packRows').inner_text() and q('#packRows article').count()==1
 q('#packQuery').fill('చేప')
 assert q('#packExport').is_disabled() and not q('#packRows article').count()
 q('#packClear').click()
 assert q('#packRows article').count()==8 and not q('#packRows img').count()
 q('#packNext').click();assert q('#packRows article').count()==6
 q('#packPrev').click()
 q('#packFilter').select_option('price')
 assert q('#packRows article').count()==8
 import zipfile
 with p.expect_download() as down:q('#packExport').click()
 with zipfile.ZipFile(down.value.path()) as x:
  sheet=x.read('xl/worksheets/sheet1.xml').decode()
  assert sheet.count('<row ')==11 and 'Apple &lt;img&gt; 9' in sheet and '<f>' not in sheet and 'Fish' not in sheet
 q('#packClear').click();q('#packQuery').fill('చేప 1000')
 assert q('#packRows article').count()==1 and '175' in q('#packRows').inner_text()
 q('[data-pack-action=quantity]').click()
 q('#stockVariant').wait_for()
 p.wait_for_function("()=>document.querySelector('#stockVariant').value==='large'")
 assert q('#unitsLeft').input_value()=='0' and q('#trackStock').is_checked()
 q('[data-tab=launch]').click();q('[data-pack-action=price]').click()
 p.wait_for_function("()=>document.activeElement.closest('[data-variant-id]')?.dataset.variantId==='large'")
 assert q('[data-variant-id=large] [data-price]').input_value()=='175'
 assert not p.evaluate('window.switches')
 q('[data-tab=launch]').click();q('#packExport').wait_for()
 p.evaluate("window.offlineReview=true")
 q('#packReload').click()
 p.wait_for_function("()=>document.querySelector('#packStatus').textContent.includes('unavailable')")
 assert q('#packExport').is_hidden() and not q('#packRows article').count()
 p.evaluate("window.offlineReview=false")
 q('#packReload').click();q('#packExport').wait_for()
 q('#packReview summary').click()
 q('#packRows article').first.wait_for(state='detached')
 print('PASS on-demand owner pack review, bilingual filters, width, safe paged Excel, exact price/stock edit links, no writes, retry')
 q('#launchConfirm').check()
 assert q('#storeAction').is_disabled() and not p.evaluate('window.switches')
 assert 'GST applicability' in q("#launchChecks").inner_text()
 q('[data-tab="payments"]').click()
 p.wait_for_function('document.querySelector("#collectionStatus").innerText.includes("missing")')
 assert q('#upiEnabled').is_disabled() and q('#bankEnabled').is_disabled()
 assert q('#codEnabled').is_enabled() and q('#upiId').is_enabled()
 p.evaluate('window.cleared=true')
 q('#checkCollection').click()
 p.wait_for_function('document.querySelector("#launchSummary").innerText.includes("10 of 10")')
 assert not q('#launchConfirm').is_checked()
 q('#launchConfirm').check()
 q('#storeAction').click()
 p.wait_for_function('document.querySelector("#storeAction").innerText.includes("Pause")')
 p.evaluate('window.cleared=false')
 q('#refreshLaunch').click()
 p.wait_for_function('document.querySelector("#launchLicence").innerText.includes("No current")')
 assert q('#storeAction').is_enabled()
 q('#storeAction').click()
 p.wait_for_function('window.switches?.length===2')
 assert p.evaluate('window.switches')==[True,False]
 q('[data-tab="dates"]').click()
 q('[data-skip]').click()
 q('[data-restore]').wait_for()
 assert p.evaluate('window.saved.p_skips')==['2030-01-02']
 q('[data-restore]').click();q('[data-skip]').wait_for()
 assert not q('#preferredDateForm').is_visible()
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 q('[data-day="3"]').uncheck()
 q('[data-days]').click()
 p.wait_for_function('window.saved.p_days.length===1')
 assert p.evaluate('window.saved.p_days')==[7]
 p.set_viewport_size({'width':1366,'height':860})
 q('[data-tab="launch"]').click()
 q('#launchReview').wait_for()
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 p.goto(base+'/owner.html?launch=owner#pack-review',wait_until='domcontentloaded')
 q('#packRows article').first.wait_for()
 assert p.evaluate('window.reviewCount')==1 and q('#storeAction').is_disabled()
 p.goto('about:blank')
 p.goto(base+'/owner.html?launch=owner#delivery-review',wait_until='domcontentloaded')
 q('#drBody').wait_for()
 for width in (320,360,390,768,1280):
  p.set_viewport_size({'width':width,'height':825})
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  assert p.evaluate("document.querySelector('#deliveryReview').scrollWidth<=document.querySelector('#deliveryReview').clientWidth+1")
 assert '504208' in q('#drArea').inner_text() and 'proposed' in q('#drArea').inner_text()
 assert '6:00 AM - 9:00 AM' in q('#drPlans').inner_text()
 assert '1 active vehicle' in q('#drTeam').inner_text()
 q('#drAmount').fill('198.50')
 assert '₹0.5 more' in q('#drCost').inner_text() and '₹226.5' in q('#drCost').inner_text()
 q('#drAmount').fill('199')
 assert 'Delivery ₹0' in q('#drCost').inner_text() and '₹202' in q('#drCost').inner_text()
 q('#drPin').fill('504208');q('#drPoint').fill('18.871,79.444');q('#drTest').click()
 q('#drResult').filter(has_text='Covered by').wait_for()
 assert p.evaluate("window.checkedAddress.p_link")=="https://maps.google.com/?q=18.871000,79.444000"
 q('#drPin').fill('504209')
 assert q('#drResult').inner_text()==''
 q('#drTest').click();q('#drResult').filter(has_text='Outside').wait_for()
 p.evaluate('window.emptyRoute=true')
 q('#refreshLaunch').click();q('#drArea').filter(has_text='No approved').wait_for()
 assert q('#drPoint').input_value()==''
 assert 'Draft PIN codes · 504208' in q('#drArea').inner_text() and q('#drPin').input_value()=='504208'
 assert q('#storeAction').is_disabled()
 q('#drPoint').fill('18.871,79.444');q('#drTest').click()
 q('#drResult').filter(has_text='No route').wait_for()
 p.evaluate("window.offlineRoute=true")
 q('#refreshLaunch').click();q('#drState').filter(has_text='could not be confirmed').wait_for()
 assert q('#drBody').is_hidden() and not p.evaluate('window.switches')
 assert q('#drPin').input_value()==''
 p.evaluate("window.offlineRoute=false")
 q('#tabs [data-tab="area"]').click()
 q('[data-current]').filter(has_text='Draft PIN codes · 504208').wait_for()
 assert q('[data-pins]').input_value()=='504208' and q('[data-discard]').is_visible()
 q('[data-approve]').click()
 assert 'at least three corners' in q('[data-feedback]').inner_text()
 assert not p.evaluate('window.switches')
 print('PASS private draft PIN, missing boundary block, route approval, pending/outside/covered, cleared stale data, threshold amounts and phone widths')
 p.goto('about:blank')
 p.goto(base+'/owner.html?launch=owner#opening-stock',wait_until='domcontentloaded')
 boxes=q('#countRows input')
 boxes.first.wait_for()
 assert boxes.count()==3 and '1 without' in q('#countStatus').inner_text()
 assert not q('#countRows img').count() and 'Ghee <img>' in q('#countRows').inner_text()
 def fits_counts():
  assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
  assert p.evaluate("document.querySelector('#openingStock').scrollWidth<=document.querySelector('#openingStock').clientWidth+1")
 for width in (1280,768,390,360,320):
  p.set_viewport_size({'width':width,'height':820})
  fits_counts()
 assert q('#countReview').is_disabled()
 boxes.nth(1).fill('4')
 assert q('#countReview').is_disabled()
 boxes.nth(1).fill('0')
 for value in ('-1','0.5','1e2','100000001'):
  boxes.first.fill(value)
  assert boxes.first.get_attribute('aria-invalid')=='true' and q('#countReview').is_disabled()
 boxes.first.fill('12')
 q('#countReview').click()
 assert q('#countDiff li').count()==2 and 'No limit → 12' in q('#countDiff').inner_text()
 assert '4 → 0' in q('#countDiff').inner_text() and not q('#countDiff img').count()
 fits_counts()
 q('#countBack').click()
 assert not p.evaluate('window.countWrites') and boxes.first.input_value()=='12'
 boxes.first.fill('10')
 q('#countReview').click();q('#countSave').click()
 q('#countStatus').filter(has_text='Saved 2').wait_for()
 assert p.evaluate('window.counted.map(r=>r.remaining)')==[10,0,6]
 assert p.evaluate('window.countWrites.map(batch=>batch.map(r=>r.units))')==[[10,0]]
 assert q('#countReview').is_disabled() and not boxes.first.input_value()
 p.evaluate('window.countConflict=true')
 boxes.first.fill('1')
 q('#countReview').click();q('#countSave').click()
 q('#countStatus').filter(has_text='could not be confirmed').wait_for()
 assert q('#countSave').is_disabled() and not boxes.count()
 for flag in ('countOffline','countBroken'):
  p.evaluate('window.'+flag+'=true')
  q('#countReload').click()
  q('#countStatus').filter(has_text='Could not load').wait_for()
  assert not boxes.count() and q('#countReload').is_enabled()
  p.evaluate('window.'+flag+'=false')
 q('#countReload').click()
 boxes.first.wait_for()
 assert 'Saved 10' in q('#countRows').inner_text()
 p.evaluate('window.countBlocked=true')
 q('#countReload').click()
 q('#countStatus').filter(has_text='closed while ordering').wait_for()
 assert q('#countReload').is_disabled() and not boxes.count()
 assert p.evaluate('window.countWrites.length')==2 and not p.evaluate('window.switches')
 print('PASS opening stock, phone to desktop, zero, blanks, preview, edits, stale counts, offline and ordering lock')
 p.goto('about:blank')
 p.goto(base+'/owner.html?launch=owner#delivery-preview',wait_until='domcontentloaded')
 q('#deliveryPreview figure').first.wait_for()
 p.wait_for_function('Array.from(document.querySelectorAll("#deliveryPreview img")).every(i=>i.complete&&i.naturalWidth>300)')
 for width in (320,390,1280):
  p.set_viewport_size({'width':width,'height':860})
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 q('#staffEmail').fill('absent@example.test')
 q('#findStaff').click()
 q('#staffResult').filter(has_text='No eligible account').wait_for()
 assert q('#grantDelivery').is_disabled() and q('#staffMatch').is_hidden()
 q('#staffEmail').fill('AGENT@example.test');q('#findStaff').click()
 q('#staffMatch').wait_for()
 assert q('#matchedEmail').inner_text()=='agent@example.test'
 assert q('#grantDelivery').is_disabled()
 q('#staffConfirmed').check()
 assert q('#grantDelivery').is_enabled()
 q('#staffEmail').fill('someone@example.test')
 assert q('#staffMatch').is_hidden() and q('#grantDelivery').is_disabled()
 assert not p.evaluate('window.granted')
 q('#staffEmail').fill('agent@example.test');q('#findStaff').click()
 q('#staffConfirmed').check();q('#grantDelivery').click()
 q('#staffResult').filter(has_text='Access granted').wait_for()
 assert p.evaluate('window.granted')=={'p_email':'agent@example.test','p_user_id':'fixture-agent'}
 assert q('#staffEmail').input_value()=='' and q('#staffMatch').is_hidden()
 print('PASS mobile staff guide, exact lookup, edited email clears confirmation, explicit access grant to matched account')
 p.goto('about:blank')
 p.goto(base+'/owner.html?launch=owner#plan-preview',wait_until='domcontentloaded')
 q('#exampleCards article').first.wait_for()
 def option(key):
  return q('#exampleCards [data-term="'+key+'"]')
 def bill(key):
  return option(key).locator('strong').inner_text()
 assert q('#examplePacks option').count()==2
 assert 'out of stock' in q('#exampleNote').inner_text()
 assert bill('once')=='Fee needed' and bill('trial7')=='₹343'
 assert bill('monthly30')=='₹1,323' and bill('quarterly90')=='₹3,748.5'
 assert 'Day 6' in option('trial7').inner_text() and 'no quantity limit' in option('trial7').inner_text()
 assert q('#exampleCards img').count()==0
 for width in (320,360,390,768,1280):
  p.set_viewport_size({'width':width,'height':840})
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  assert p.evaluate("document.querySelector('#planPreview').scrollWidth<=document.querySelector('#planPreview').clientWidth+1")
 p.set_viewport_size({'width':360,'height':840})
 q('#exampleDate').fill('2032-02-25');q('#exampleStep').select_option('2')
 assert bill('trial7')=='₹196' and option('trial7').locator('ol li').count()==4
 assert '29 Feb' in option('trial7').locator('ol li').nth(2).text_content()
 assert '1 Mar 2032' in option('trial7').inner_text()
 assert option('monthly30').locator('ol li').count()==15 and option('quarterly90').locator('ol li').count()==45
 assert '24 Mar 2032' in option('monthly30').inner_text() and '25 Mar 2032' in option('monthly30').inner_text()
 option('monthly30').locator('summary').click()
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 q('#examplePlus').click()
 assert q('#examplePlus').is_disabled() and q('#examplePacks select').count()==2
 assert bill('trial7')=='₹316' and '11 short' in option('monthly30').inner_text()
 amount=q('#examplePacks input').last
 for invalid in ('0','-5','1.5','1001','1e2',''):
  amount.fill(invalid)
  assert not q('#exampleCards article').count()
 amount.fill('2')
 assert bill('trial7')=='₹436' and '4 short' in option('trial7').inner_text()
 q('#examplePacks button').last.click()
 assert bill('trial7')=='₹196'
 q('#exampleDate').fill('2020-01-01');assert not q('#exampleCards article').count()
 p.evaluate('window.savedRules.delivery_fee=25')
 q('#planReload').click();option('once').locator('strong').filter(has_text='₹77').wait_for()
 assert bill('trial7')=='₹343'
 q('#examplePacks input').first.fill('5')
 assert bill('once')=='₹248' and bill('trial7')=='₹1,715'
 p.evaluate('window.offlineReview=true')
 q('#planReload').click();q('#planState').filter(has_text='unavailable').wait_for()
 assert not q('#exampleCards article').count() and q('#planExample').is_hidden()
 assert not p.evaluate('window.switches||window.countWrites||window.orderAttempts')
 print('PASS order and plan comparison, daily/alternate schedules, short stock, fees, leap day, discounts, empty and stale data, no checkout')
 for f in out.glob('*.html'):
  p.goto(base+'/'+f.name,wait_until='domcontentloaded')
  p.wait_for_timeout(100)
 assert not errors,errors
 b.close()
print("PASS offline HTTPS site, script policies on all pages, launch confirmation, pause and weekly calendar edits")

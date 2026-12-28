# Isolated browser test: local fixture, no live Supabase or real awards.
from playwright.sync_api import sync_playwright
from pathlib import Path
import http.server,threading,functools,os
ROOT=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
httpd=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
base=f'http://127.0.0.1:{httpd.server_address[1]}/'
threading.Thread(target=httpd.serve_forever,daemon=True).start()
stub=r'''
export const createClient=()=>{
 const role=localStorage.testRole||"owner",u={id:role,email:role+"@example.test"},today=new Date(Date.now()+330*60000).toISOString().slice(0,10);
 const read=(k,d)=>JSON.parse(localStorage.getItem(k)||JSON.stringify(d)),write=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
 const config=()=>read("testProgram",{id:1,revision:"rev0",wheel_version:"rev0",spin_enabled:false,daily_enabled:false,membership_enabled:false,referral_enabled:false,streak_days:3,daily_prize:null,silver_days:10,gold_days:30,referrer_amount:10,referee_amount:5,referral_minimum:100,referral_personal:10,referral_total:100});
 const prizes=()=>read("testPrizes",[]),awards=()=>read("testAwards",[]);
 const settings={id:1,ordering_open:false,registration_open:true,delivery_fee:5,delivery_slots:["6:00 AM - 9:00 AM"],delivery_slot_minutes:60};
 const profile={id:u.id,first_name:"Test",last_name:"Customer",phone:"9000000000",area:"Mancherial",pin_code:"504208",address:"Fixture address"};
 const review=()=>read("testReview",[{id:"ref-test",referrer:"customer",referee:"friend",referral_code:"ABCDEF123456",status:"pending",qualifying_candidate:"receipt-1",referrer_amount:10,referee_amount:5,minimum_products:100}]);
 const order={id:"order-test",user_id:"customer",area:"Mancherial",delivery_date:today,status:"assigned",payment_status:"verified"};
 return {auth:{getUser:async()=>({data:{user:u}}),getSession:async()=>({data:{session:{user:u}}}),onAuthStateChange(){},signOut:async()=>({error:null})},
 from(table){
  const coupons=read("testCoupons",[]);
  if(table==="order_coupons"&&role==="owner"){
   const save=row=>{write("testCoupons",[...coupons.filter(c=>c.id!==row.id),row]);write("couponHistory",[row,...read("couponHistory",[])]);return row;};
   let fields={},values;
   return {insert(v){values={...v,id:crypto.randomUUID(),revision:crypto.randomUUID(),reserved_uses:0,reserved_discount:0,changed_at:new Date().toISOString()};return this;},
    update(v){values=v;return this;},eq(k,v){fields[k]=v;return this;},select(){return this;},
    maybeSingle(){const prior=coupons.find(c=>c.id===fields.id&&c.revision===fields.revision);return {data:values.id?save(values):prior?save({...prior,...values}):null}}};
  }
  let d=table==="owner_coupon_usage"&&role==="owner"?coupons:table==="settings"?[settings]:table==="user_roles"?[{role,user_id:u.id}]:table==="profiles"?[profile,{id:"customer",first_name:"Test",last_name:"Customer"},{id:"friend",first_name:"Friend"}]:table==="reward_program"&&role==="owner"?[config()]:table==="reward_prizes"&&role==="owner"?prizes():table==="reward_awards"?awards():table==="orders"?[order]:[];
  const o={data:d,count:0,error:null,select(){return o},eq(k,v){o.data=o.data.filter(r=>r[k]===v);return o},is(k,v){o.data=o.data.filter(r=>r[k]===v);return o},not(k,op,v){o.data=o.data.filter(r=>r[k]!==v);return o},in(k,v){o.data=o.data.filter(r=>v.includes(r[k]));return o},lte(k,v){o.data=o.data.filter(r=>r[k]<=v);return o},gte(k,v){o.data=o.data.filter(r=>r[k]>=v);return o},maybeSingle(){o.data=o.data[0]||null;return o},single(){return o.maybeSingle()},order(){return o},range(a,b){o.data=o.data.slice(a,b+1);return o},limit(n){o.data=o.data.slice(0,n);return o}};
  for(const k of ["or","neq","gt","update","match"])o[k]=()=>o;return o;
 },
 async rpc(name,a={}){
  const c=config(),p=prizes(),result=data=>({data,error:null}),fail=message=>({error:{message}});
  if(name.startsWith("owner_")&&role!=="owner")return fail("Denied");
  if(name==="owner_offer_changes")return result(read("couponHistory",[]));
  if(name==="available_order_coupons")return result(read("testCoupons",[]).filter(c=>c.active));
  const offers=read("testOccasions",["birthday","anniversary"].map(occasion=>({occasion,enabled:false,days:7,greeting:"Celebrate!",revision:"1",enrolled:0,upcoming:0,pending:0,handed:0})));
  const dates=read("testDates",{}),offer=offers.find(row=>row.occasion===a.p_occasion);
  if(name==="owner_occasion_offers")return result({offers,changes:[]});
  if(name==="owner_save_occasion"){
   if(!offer||a.p_revision!==offer.revision)return fail("Stale");
   Object.assign(offer,{enabled:a.p_enabled,prize_id:a.p_prize,days:a.p_days,greeting:a.p_greeting,revision:crypto.randomUUID()});
   write("testOccasions",offers);return result(null);
  }
  if(name==="owner_check_occasion_gifts"){write("checkedOrder",a.p_order);return result(1);}
  if(name==="my_occasions")return result(offers.filter(x=>x.enabled||dates[x.occasion]).map(x=>{
   const gift=p.find(item=>item.id===x.prize_id)?.label,d=dates[x.occasion];
   return {occasion:x.occasion,enabled:x.enabled,available:true,gift,days:x.days,offer_revision:x.revision,revision:d?.revision||null,month_day:d?.md||null,accepted:d?.label===gift};
  }));
  if(name==="save_occasion_date"){
   if(a.p_revision!==(dates[a.p_occasion]?.revision||null)||a.p_offer_revision!==offer.revision)return fail("Stale");
   if(a.p_month_day===null)delete dates[a.p_occasion];
   else dates[a.p_occasion]={md:a.p_month_day,label:a.p_label,revision:crypto.randomUUID()};
   write("testDates",dates);return result(null);
  }
  if(name==="owner_reward_referrals")return result(review());
  if(name==="owner_save_reward_prize"){
   if(a.p_revision!==c.revision)return fail("Stale");
   const row={id:a.p_id,label:a.p_label,kind:a.p_kind,credit_amount:a.p_credit,weight:a.p_weight,remaining:a.p_remaining,enabled:a.p_enabled,wheel:a.p_wheel};
   write("testPrizes",[...p.filter(x=>x.id!==row.id),row]);c.revision=c.wheel_version=crypto.randomUUID();write("testProgram",c);return result(row.id);
  }
  if(name==="owner_set_reward_program"){
   if(a.p_revision!==c.revision)return fail("Stale");
   for(const [x,y] of Object.entries({spin:"spin_enabled",daily:"daily_enabled",membership:"membership_enabled",referral:"referral_enabled",streak:"streak_days",daily_prize:"daily_prize",silver:"silver_days",gold:"gold_days",referrer:"referrer_amount",referee:"referee_amount",minimum:"referral_minimum",personal:"referral_personal",total:"referral_total"}))c[y]=a["p_"+x];c.revision=c.wheel_version=crypto.randomUUID();write("testProgram",c);return result(c.revision);
  }
  if(name==="owner_review_referral"){write("testReview",review().map(r=>({...r,status:a.p_approve?"approved":"rejected"})));return result(null);}
  if(name==="customer_reward_overview"){
   if(role!=="customer")return fail("Denied");const own=awards().filter(r=>r.user_id===u.id);
   return result({...c,today,prizes:p.filter(x=>x.enabled&&x.wheel&&x.remaining>0),today_spin:own.find(x=>x.source==="spin")||null,awards:own,available_reward:own.reduce((n,x)=>n+x.credit_amount,0),daily_label:p.find(x=>x.id===c.daily_prize)?.label,daily_eligible:true,membership:"Silver",delivery_days:12,referral_code:read("testCode",null),can_enter_referral:!read("testIncoming",null),incoming_referral:read("testIncoming",null),pending_referrals:1,approved_referrals:0,minimum:c.referral_minimum});
  }
  if(name==="spin_customer_reward"){
   if(role!=="customer"||!c.spin_enabled)return fail("Denied");const old=awards().find(r=>r.source==="spin"&&r.user_id===u.id);if(old)return result(old);if(a.p_version!==c.wheel_version)return fail("Stale");
   const win=p.find(x=>x.kind==="credit"&&x.remaining>0);if(!win)return fail("No stock");win.remaining--;write("testPrizes",p);
   const award={id:crypto.randomUUID(),prize_id:win.id,user_id:u.id,source:"spin",kind:win.kind,credit_amount:win.credit_amount,label:win.label,earned_day:today};write("testAwards",[award]);return result(award);
  }
  if(name==="get_customer_referral_code"){write("testCode","ABCDEF123456");return result("ABCDEF123456");}
  if(name==="apply_customer_referral"){write("testIncoming",{status:"pending",credit:c.referee_amount});return result(null);}
  if(name==="owner_reserve_daily_reward"){const x=p.find(x=>x.id===c.daily_prize);write("testAwards",[...awards(),{id:"daily-test",user_id:"customer",label:x.label,source:"daily",kind:"gift",credit_amount:0,earned_day:today,fulfillment_order:order.id,fulfilled_at:null}]);return result("daily-test");}
  return result([]);
 }};
};
'''
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-gpu'])
 page=b.new_page(viewport={'width':390,'height':844},service_workers='block',reduced_motion='reduce')
 page.route('https://**/*',lambda r:r.abort())
 page.route('https://esm.sh/**',lambda r:r.fulfill(status=200,content_type='text/javascript',body=stub))
 page.set_default_timeout(12000);page.on('dialog',lambda d:d.accept());errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 l=page.locator
 page.goto(base+'owner.html#advanced-rewards');l('#rewardProgramFields:enabled').wait_for()
 assert not l('#rewardSpinEnabled').is_checked()
 def prize(label,kind,credit,weight,quantity):
  l('#prizeLabel').fill(label);l('#prizeKind').select_option(kind)
  if kind=='credit':l('#prizeCredit').fill(str(credit))
  l('#prizeWeight').fill(str(weight));l('#prizeRemaining').fill(str(quantity));l('#prizeEnabled').check();l('#prizeWheel').check()
  l('#prizeForm button[type=submit]').click();l('#prizeList').get_by_text(label,exact=True).wait_for();l('#prizeFields:enabled').wait_for()
 prize('Sprouts + banana','gift',0,2,5);prize('Plan credit','credit',10,1,1)
 assert '66.67%' in l('#prizeList').inner_text() and '33.33%' in l('#prizeList').inner_text()
 for id in ['rewardSpinEnabled','rewardDailyEnabled','rewardMembershipEnabled','rewardReferralEnabled']:l('#'+id).check()
 l('#rewardDailyPrize').select_option(label='Sprouts + banana · 5 available')
 l('#rewardProgramForm button[type=submit]').click();page.wait_for_function('JSON.parse(localStorage.testProgram).spin_enabled')
 l('#rewardProgramFields:enabled').wait_for()
 l('#dailyAssignOrder').select_option('order-test');l('#dailyAssignForm button[type=submit]').click();l('#giftQueue').get_by_text('Sprouts + banana',exact=True).wait_for()
 l('[data-referral-approve]').click();page.wait_for_function('JSON.parse(localStorage.testReview)[0].status==="approved"')
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.evaluate('localStorage.testRole="customer"');page.goto(base+'account.html');l('#customerRewards').wait_for()
 assert 'Silver member' in l('#rewardTier').inner_text()
 assert 'Sprouts + banana' in l('#rewardDailyTitle').inner_text()
 assert '33.33%' in l('#rewardLegend').inner_text()
 l('#rewardSpin').click();l('#rewardSpinResult').get_by_text("Today's reward:",exact=False).wait_for();assert '₹10' in l('#rewardSpinResult').inner_text();assert l('#rewardSpin').is_disabled()
 assert 'odds shown at your spin' in l('#rewardOddsCaption').inner_text().lower()
 assert 'Plan credit' in l('#rewardHistory').inner_text()
 l('#referralGenerate').click();l('#myReferralCode').get_by_text('ABCDEF123456').wait_for()
 l('#referralCodeInput').fill('ABCDEF654321');l('#referralApply').click();l('#incomingReferral').get_by_text('Referral pending',exact=False).wait_for()
 page.reload();l('#customerRewards').wait_for();assert l('#rewardSpin').is_disabled();assert 'Today' in l('#rewardSpinResult').inner_text()
 assert page.evaluate('JSON.parse(localStorage.testAwards).filter(a=>a.source==="spin").length===1')
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.set_viewport_size({'width':1366,'height':900});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.goto(base+'owner.html#advanced-rewards');l('#loading').get_by_text('Restricted access').wait_for();assert l('#dashboard').is_hidden()
 page.set_viewport_size({'width':360,'height':800})
 page.evaluate('localStorage.testRole="owner"')
 page.goto(base+'owner.html?test=occasions#occasions')
 form=l('[data-offer=birthday]');form.wait_for()
 assert not form.locator('[name=enabled]').is_checked()
 assert form.locator('[name=prize] option').count()==2
 form.locator('[name=enabled]').check()
 form.locator('[type=submit]').click();form.get_by_text('Choose an enabled physical gift first.').wait_for()
 form.locator('[name=prize]').select_option(index=1)
 form.locator('[name=days]').fill("5")
 l('[data-offer=anniversary] [name=days]').fill('11')
 form.locator('[name=greeting]').fill('Happy birthday! <img src=x>')
 form.locator('[type=submit]').click();form.get_by_text('Birthday gift settings saved.').wait_for()
 assert not form.locator('img').count()
 assert l('[data-offer=anniversary] [name=days]').input_value()=='11'
 assert l('#occasionDesk').evaluate('(e)=>e.scrollWidth<=e.clientWidth')
 l('#occasionCheck select').select_option('order-test');l('#occasionCheck button').click()
 page.wait_for_function('JSON.parse(localStorage.checkedOrder)==="order-test"')
 page.evaluate('localStorage.testRole="customer"')
 page.goto(base+'account.html#occasions')
 d=l('[data-occasion=birthday]');d.wait_for();assert not l('[data-occasion=anniversary]').count()
 assert 'Sprouts + banana' in d.inner_text() and '· 5' in d.inner_text()
 d.locator('[name=month]').select_option('2');assert d.locator('[name=day] option').count()==30
 d.locator('[name=day]').select_option('29');d.locator('[type=submit]').click()
 assert page.evaluate('!localStorage.testDates')
 d.locator('[name=consent]').check();d.locator('[type=submit]').click();d.locator('[data-remove]').wait_for()
 assert page.evaluate('JSON.parse(localStorage.testDates).birthday.md===229')
 assert l('#occasions').evaluate('(e)=>e.scrollWidth<=e.clientWidth')
 page.evaluate('const p=JSON.parse(localStorage.testPrizes);p.find(x=>x.kind==="gift").label="Other gift";localStorage.testPrizes=JSON.stringify(p)')
 page.reload();d.get_by_text('The gift has changed.',exact=False).wait_for()
 assert d.locator('[name=day]').input_value()=='29' and not d.locator('[name=consent]').is_checked()
 page.evaluate('localStorage.testRole="owner"');page.goto(base+'owner.html?test=occasions#occasions')
 form.locator('[name=enabled]').uncheck();form.locator('[type=submit]').click()
 form.get_by_text('Birthday gift settings saved.').wait_for()
 page.evaluate('localStorage.testRole="customer"');page.goto(base+'account.html#occasions')
 d.get_by_text('This offer is paused.').wait_for();d.locator('[data-remove]').click()
 l('#occasions').get_by_text('Date removed').wait_for();page.reload();l('#customerRewards').wait_for();assert l('#occasions').is_hidden()
 print('PASS owner occasion offers, delivery recheck, mobile consent, private date persistence, changed gift and withdrawal during pause')
 # Exercise editing both offers in one visit, with no loss of the other draft.
 page.evaluate('const o=JSON.parse(localStorage.testOccasions);for(const a of o){a.enabled=true;a.prize_id=o[0].prize_id};localStorage.testOccasions=JSON.stringify(o)')
 page.reload();d.wait_for();other=l('[data-occasion=anniversary]')
 other.locator('[name=month]').select_option('12');other.locator('[name=day]').select_option('31')
 other.locator('[name=consent]').check()
 l('#language').select_option('te')
 l('#occasions').get_by_text('వివాహ వార్షికోత్సవం',exact=True).wait_for()
 assert other.locator('[name=day]').input_value()=='31' and other.locator('[name=consent]').is_checked()
 l('#language').select_option('en')
 d.locator('[name=month]').select_option('2');d.locator('[name=day]').select_option('29')
 d.locator('[name=consent]').check();d.locator('[type=submit]').click();d.locator('[data-remove]').wait_for()
 assert other.locator('[name=day]').input_value()=='31' and other.locator('[name=consent]').is_checked()
 other.locator('[type=submit]').click();other.locator('[data-remove]').wait_for()
 assert page.evaluate('JSON.parse(localStorage.testDates).anniversary.md===1231')
 for lang in ['te','hi']:
  page.evaluate('lang=>localStorage.dko_language=lang',lang);page.reload();d.wait_for()
  assert l('#occasions').get_attribute('lang')==lang and l('#occasions').evaluate('(e)=>e.scrollWidth<=e.clientWidth')
 page.evaluate('localStorage.testRole="owner";localStorage.dko_language="en"')
 page.goto(base+'owner.html#offers');l('#saveCoupon:enabled').wait_for()
 assert l('#offerDesk').is_visible()
 def add_offer(kind,code,title):
  l('#couponType').select_option(kind);l('#offerName').fill(title)
  l('#couponCode').fill(code);l('#couponEnd').fill("2099-01-01")
  assert not l('#couponActive').is_checked()
  assert l('#couponPersonal').is_disabled()==(kind=="welcome")
  l('#couponValue').fill("10");l('#couponMinimum').fill('50')
  l('#couponActive').check();l('#saveCoupon').click()
  l('#couponResult').get_by_text(code+" saved.").wait_for()
  l('#saveCoupon:enabled').wait_for()
 add_offer('welcome','FIRST10','Welcome')
 add_offer('festival','DIWALI','Diwali <img src=x>')
 assert not l('#couponList img').count()
 l('#offerHistory summary').click()
 assert 'DIWALI' in l('#offerChanges').inner_text()
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 first=l('#couponList .item').filter(has_text='FIRST10')
 first.get_by_text('Disable',exact=True).click()
 first.get_by_text('Disabled',exact=True).wait_for()
 first.get_by_text('Enable',exact=True).click()
 first.get_by_text('Active',exact=True).wait_for()
 first.get_by_text('Edit',exact=True).click()
 assert l('#couponType').is_disabled() and l('#couponPersonal').is_disabled()
 page.evaluate('localStorage.testRole="customer"');page.goto(base+'account.html')
 l('#myOffers .welcome').wait_for();assert 'DIWALI' in l('#myOffers .festival').inner_text()
 assert not l('#myOffers img').count() and page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 print('PASS mobile welcome and festival creation, toggle, fixed eligibility, history, customer offers and escaped titles')
 assert not errors,errors
 print('PASS owner prize setup, weighted odds, reward switches, daily gift assignment and referral review; customer membership, one confirmed spin across reload, correct exhausted-prize animation, referral form and owner denial; mobile and desktop')
 b.close()

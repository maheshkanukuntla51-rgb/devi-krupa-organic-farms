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

 const config=()=>JSON.parse(localStorage.cfg||'{"enabled":false,"published":false,"revision":"v0"}');
 const settings={id:1,ordering_open:false,registration_open:true,review_revision:config().revision,reviews_enabled:config().enabled,
   reviews_public:config().published,delivery_fee:5,delivery_slots:["6:00 AM - 9:00 AM"],delivery_slot_minutes:60};
 const profile={id:user.id,first_name:"Sample",last_name:"Customer",phone:"9000000000",address:"Test address",area:"Mancherial",pin_code:"504208"};
 const product={name_en:"Green Cardamom (Elaichi)",name_te:"యాలకులు",id:"a",category_id:9,active:true,availability:true};
 const review=()=>JSON.parse(localStorage.feedback||'null');
 return {auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
 from(table){
  const data=({settings:[settings],user_roles:[{user_id:user.id,role}],products:[product],profiles:[profile]})[table]||[];
  const o={data,error:null,count:0,eq(k,v){o.data=o.data.filter(r=>r[k]===v);return o},maybeSingle(){o.data=o.data[0]||null;return o},single(){return o.maybeSingle()}};
  for(const k of ["select","order","limit","range","or","neq","not","in","lte","gte","gt","is","match"])o[k]=()=>o;
  return o;
 },async rpc(name,a){
  const ok=data=>({data,error:null});

  const cfg=config(),r=review(),show=cfg.published&&r?.state==="approved";
  if(name==="owner_review_settings"){
   if(a.p_revision!==cfg.revision)throw Error("stale");
   localStorage.cfg=JSON.stringify({revision:crypto.randomUUID(),enabled:a.p_enabled,published:a.p_public});return ok(null);
  }
  if(name==="review_dashboard"){
   const counts={pending:0,approved:0,hidden:0};if(r)counts[r.state]++;
   return ok({settings:cfg,counts,items:r&&a.p_state===r.state?[{...r,active:true,product:product.name_en,id:"review-id",revised_at:new Date().toISOString()}]:[],history:[]});
  }
  if(name==="moderate_review"){
   if(r.revision!==a.p_revision)throw Error("stale");
   localStorage.feedback=JSON.stringify({...r,state:a.p_approve?"approved":"hidden",reason:a.p_reason,revision:crypto.randomUUID()});return ok(null);
  }
  if(name==="my_product_reviews")return ok({enabled:cfg.enabled,products:cfg.enabled||r?[{id:product.id,name:product.name_en,te:product.name_te,eligible:cfg.enabled,...r}]:[]});
  if(name==="save_product_review"){
   if(a.p_product!==product.id||(r?.revision??null)!==a.p_revision)throw Error("wrong review");
   if(a.p_withdraw)delete localStorage.feedback;
   else localStorage.feedback=JSON.stringify({rating:a.p_rating,body:a.p_body,state:"pending",revision:crypto.randomUUID()});
   return ok(null);
  }
  if(name==="product_ratings")return ok(show?{a:{count:1,average:r.rating}}:{});
  if(name==="published_reviews")return ok(show?[{rating:r.rating,body:r.body}]:[]);
  if(name==="customer_inbox")return ok({items:[],unread:0,total:0});
  if(name==="delivery_check")return ok("covered");
  return ok([]);
 }};
};
"""
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-gpu'])
 page=browser.new_page(viewport={"width":390,"height":844},service_workers="block")
 page.route("https://**/*",lambda r:r.abort())
 page.route("https://esm.sh/**",lambda r:r.fulfill(content_type="text/javascript",body=stub))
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
  go("owner.html#reviews")
  has("#reviewStatus","approved reviews")
  assert not locate("#reviewEnabled").is_checked() and not locate("#reviewPublic").is_checked()
  locate("#reviewEnabled").check()
  locate("#reviewPublic").check()
  click("#reviewSettings button")
  has("#reviewStatus","settings saved")
  fits()
  go("account.html#reviews")
  locate("#reviewStars").select_option("4")
  sample="Strong <b>aroma</b> · తాజా"
  locate("#reviewBody").fill(sample)
  click("#reviewDraft button[type=submit]")
  has("#reviews","Awaiting approval")
  fits()
  go("?category=spices#products")
  has("#productCount","1 product")
  assert locate('a[href="account.html#reviews"]').is_visible()
  assert not locate(".review-score").count()
  go("owner.html#reviews")
  has("#moderationQueue",sample)
  assert not locate(".review-copy b").count()
  fits()
  click("[data-approve]")
  has("#reviewStatus","approved.")
  click("[data-review-state=approved]")
  has("#moderationQueue",sample)
  go("?category=spices#products")
  click(".review-score")
  has(".review-list",sample)
  assert locate(".review-dialog [data-close]").evaluate("b=>b.scrollWidth<=b.clientWidth")
  assert not locate(".review-list b").count()
  assert not locate(".review-dialog [data-more]").is_visible()
  fits()
  page.keyboard.press("Escape")
  click("#menu")
  locate("#language").select_option("te")
  has(".review-score","సమీక్షలు")
  go("account.html#reviews")
  has("#reviewDraft","ఆమోదించబడింది")
  locate("#reviewBody").fill("చాలా బాగుంది")
  click("#reviewDraft button[type=submit]")
  has("#reviews","ఆమోదం కోసం వేచి ఉంది")
  fits()
  go("owner.html#reviews")
  has("#moderationQueue","చాలా బాగుంది")
  locate("#moderationQueue select").select_option("Needs clarification")
  click("[data-hide-review]")
  has("#reviewStatus","Review hidden")
  locate("#reviewEnabled").uncheck()
  click("#reviewSettings button")
  has("#reviewStatus","settings saved")
  page.set_viewport_size({"width":1280,"height":840})
  go("account.html#reviews")
  has("#reviewDraft","Needs clarification")
  assert not locate("#reviewBody").count()
  click("[data-withdraw]")
  page.wait_for_function("()=>!localStorage.feedback")
  locate("#reviews").wait_for(state="hidden")
  fits()
  assert not errors,errors
  print("PASS mobile and desktop verified reviews, owner switches, safe text, approval, Telugu edit, hiding and paused withdrawal")
 finally:
  if errors:print(errors)
  browser.close()
server.shutdown()

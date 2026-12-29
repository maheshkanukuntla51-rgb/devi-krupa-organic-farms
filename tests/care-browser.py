"""Browser interaction tests with simulated identities. No orders or messages leave the fixture."""
from pathlib import Path
import os, threading, http.server, functools
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def handle(self):
  try:super().handle()
  except (BrokenPipeError,ConnectionResetError):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_address[1]}/'
stub=r"""
export const createClient=()=>{
 const role=location.pathname.endsWith('owner.html')?'owner':'customer',user={id:role,email:role+"@example.test"};
 const get=()=>JSON.parse(localStorage.careSettings||'{"revision":"a","hours":24,"policy_en":"","policy_te":"","cutoff":"20:00"}');
 const cases=()=>JSON.parse(localStorage.cases||"[]");
 const slot="6:00 AM - 7:00 AM",day="2027-01-03";
 const item={id:"milk",name:"Cow Milk",product_name:"Cow Milk",variant:"cow",size:"1 L",quantity:2,paid:2,credit:0,order_id:"previous",
  delivered_at:"2027-01-01T05:00:00Z",expires:"2027-01-02T05:00:00Z"};
 const profile={id:user.id,first_name:'Test',last_name:'Sample',phone:'0000000000',address:'Example',area:'Mancherial',pin_code:'504208'};
 const settings={id:1,ordering_open:false,delivery_slots:[],delivery_slot_minutes:60,registration_open:true};
 return {auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
 from(table){
  const data=({settings:[settings],user_roles:[{user_id:user.id,role}],profiles:[profile]})[table]||[];
  const o={data,error:null,count:0,eq(k,v){o.data=o.data.filter(r=>r[k]===v);return o},maybeSingle(){o.data=o.data[0]||null;return o},single(){return o.maybeSingle()}};
  for(const k of ["select","order","limit","range","or","neq","not","in","lte","gte","gt","is","match"])o[k]=()=>o;
  return o;
 },async rpc(name,a){
  const ok=data=>({data,error:null}),r=get(),f=cases();
  const policy=r.published?{en:r.policy_en,te:r.policy_te,hours:r.hours,refunds:r.refunds,replacements:r.replacements}:{};
  if(name==="care_policy")return ok(policy);
  if(name==="support_queue")return ok({items:[],orders:[],changes:[],complaints:true,counts:{total:0,open:0}});
  if(name==="customer_inbox")return ok({items:[],total:0,unread:0});
  if(name==="care_desk"){
   const op=a.p_action,d=a.p_data;
   const packed=localStorage.packed||"2";
   if(op==="board")return ok({role,rules:r,complaints:true,cases:f,policy,revision:r.revision,cutoff:r.cutoff,quantities:r.quantities,extras:r.extras,
    visits:[{id:"tomorrow",delivery_slot:slot,plan_day:2,packs:[{...item,quantity:+packed,credit:packed==="1"?45:0}]}],
    eligible:f.length?[]:[item],tomorrow:day,before_cutoff:true,open:true,history:[],activity:[],methods:{manual_upi:true},
    slots:[slot],products:[{id:"cow",name:"Cow Milk",size:"1 L",price:50}]});
   if(op==='settings'){localStorage.careSettings=JSON.stringify(d);return ok({});}
   if(op==='claim'){
    localStorage.cases=JSON.stringify([{...item,terms:policy,ref:123,ticket:crypto.randomUUID(),issue:d.note,units:d.units,state:"pending",remedy:d.remedy,delivery_date:day,ceiling:45}]);return ok({});
   }
   if(["approve","complete"].includes(op)){
    if(op==='approve'){f[0].state='approved';f[0].amount=d.amount;f[0].decision=d.note}
    else {f[0].state='completed';f[0].completion=d.note}
    localStorage.cases=JSON.stringify(f);return ok({});
   }
   if(op.startsWith("quote_"))return ok({...d,date:day,price:50,product:"Cow milk",size:"1 L",credit:45,delivery:5,handling:2,surge:3,total:50*d.quantity+10});
   if(!d.quote||!d.request||d.quote.quantity!==d.quantity)throw Error('Quote not confirmed');
   if(op==='pack'){localStorage.packed=d.quantity;return ok({});}
   if(op==='extra'){localStorage.extra=+localStorage.extra+1||1;return ok({order:"sample01"});}
  }
  return ok([]);
 }};
};
"""
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-gpu'])
 p=b.new_page(viewport={"width":360,"height":780},service_workers="block")
 p.route("https://**/*",lambda r:r.abort())
 p.route("https://esm.sh/**",lambda r:r.fulfill(content_type="text/javascript",body=stub))
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('dialog',lambda d:d.accept())
 p.set_default_timeout(8000)
 q=p.locator
 def go(path):p.goto(base+path,wait_until='domcontentloaded')
 def click(sel):q(sel).first.click()
 def has(sel,msg):p.wait_for_function('a=>document.querySelector(a[0])?.innerText.includes(a[1])',arg=[sel,msg])
 def fits():assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),p.url
 go('owner.html#care')
 click('#tab-care .care-box > summary')
 for k in ['published','refunds','replacements','quantities','extras']:q('#tab-care [name="'+k+'"]').check()
 q('[name=policy_en]').fill('Quality review <img src=x> within one day')
 q('[name=policy_te]').fill('నాణ్యత సమస్య ఉంటే ఒక రోజులో చెప్పండి')
 q('#tab-care [name=cutoff]').fill('19:30')
 fits()
 click('#tab-care form button[type=submit]')
 has('.care-status','settings saved')
 go('index.html')
 click('#farmFreshness summary');has('#farmFreshness','Quality review')
 assert not q('#farmFreshness img').count()
 p.evaluate('''document.documentElement.lang='te';window.dispatchEvent(new CustomEvent('farm:language',{detail:{lang:'te'}}))''')
 assert 'నాణ్యత' in q('#farmFreshness').text_content()
 p.evaluate("localStorage.removeItem('dko_language')")
 go('account.html#care')
 has('#care','closed on this site')
 assert not q('form[data-op=pack]').count()
 p.route('**/store-host.js',lambda r:r.fulfill(content_type='text/javascript',body=(ROOT/'store-host.js').read_text().replace('storeOrigin = ""','storeOrigin = location.origin')))
 go('account.html?store#care')
 pack='form[data-op=pack] '
 q(pack+'input').fill('1');click(pack+'button')
 has(pack+'[data-quote]','₹45');fits()
 click(pack+'button[value=confirm]');has('.care-status','packing list')
 click('#care .care-box details:not(.care-policy) summary')
 extra='form[data-op=extra] '
 click(extra+'button');has(extra+'[data-quote]','₹60')
 q(extra+'input').fill('2')
 assert not q(extra+'[value=confirm]').count()
 click(extra+'button');has(extra+'[data-quote]','₹110')
 click(extra+'button[value=confirm]');has('.care-status','sample01')
 assert p.evaluate('localStorage.extra')=='1'
 claim='form[data-op=claim] '
 q(claim+'select[name=remedy]').select_option('refund')
 q(claim+'textarea').fill("Problem <img src=x>")
 q(claim+'[type=checkbox]').check()
 click(claim+'button');has('.care-status','review')
 go('owner.html#care')
 click('#tab-care details:has([data-op=review]) > summary')
 assert not q('#tab-care img').count()
 review='form[data-op=review] '
 q(review+'textarea').fill('Approved for one pack');click(review+'button[value=approve]')
 has('.care-status','Decision recorded')
 click('#tab-care details:has([data-op=review]) > summary')
 q(review+'textarea').fill('Customer received the refund')
 q(review+'input[type=checkbox]').check()
 click(review+'button[value=complete]');has('.care-status','Fulfilment recorded')
 p.set_viewport_size({"width":1280,"height":840})
 go('account.html?store#care');has('#care','Completed');fits()
 assert not q('#care form[data-op=review]').count()
 assert not errors,errors
 b.close()
server.shutdown()
print('PASS policy, translation, staff settings, customer complaint, approval, recorded refund, quantity and extra bill confirmation, preview gate and responsive layout.')

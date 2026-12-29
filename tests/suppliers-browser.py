"""Exercise the real Owner Desk against a local fake. No outside connections or payments."""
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
 const role=localStorage.role||"customer",user={id:role,email:role+"@example.test"};
 const settings={id:1,enabled:false,revision:"first"};
 const all=[],products=[{id:"cow-milk",name_en:"Cow Milk",name_te:"పాలు",active:true,category_id:1}];
 const events=[],listeners=[];
 window.exitFixture=()=>listeners.forEach(fn=>fn("SIGNED_OUT",null));
 return {
  auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(fn){listeners.push(fn)}},
  from(table){
   if(table.startsWith("supplier")&&role!=="owner")throw Error("private data was requested without access");
   const dues=events.filter(e=>e.kind!=="payment"&&!e.voided_at).map(b=>{
    const paid=events.reduce((v,p)=>v+(p.bill_id===b.id&&!p.voided_at?Number(p.amount):0),0);
    return {...b,paid,outstanding:Number(b.amount)-paid};
   });
   const data=structuredClone(({supplier_settings:[settings],suppliers:all,supplier_entries:events,supplier_payables:dues,
    products,profiles:[user],user_roles:[{user_id:role,role}],settings:[{id:1,ordering_open:false,delivery_slots:[],delivery_slot_minutes:60}]})[table]||[]);
   const o={data,error:null,count:0,eq(k,v){o.data=o.data.filter(r=>r[k]===v);return o},
    single(){return o.maybeSingle()},maybeSingle(){return {data:o.data[0]||null,error:null}}};
   for(const k of ["select","order","limit","range","or","neq","not","in","lte","gte","gt","is","match"])o[k]=()=>o;
   return o;
  },
  async rpc(k,a){
   if(k==="customer_inbox")return {data:{items:[],unread:0,total:0}};
   if(k==="catalogue_stock")return {data:{}};
   if(k!=="manage_supplier")return {data:[]};
   const {p_action:op,p_data:v}=a;
   const s=all.find(r=>r.id===v.id),target=s||settings;
   if(role!=="owner"||target.revision!==v.revision||(!settings.enabled&&op!=="toggle"))throw Error("bad action");
   if(v.reference==="duplicate")return {error:{code:"23505"}};
   if(op==="toggle")settings.enabled=v.enabled;
   else if(op==="create"||op==="edit"){
    v.terms_days=Number(v.terms_days);
    v.quotes.forEach(q=>{if(q.product_id)q.item=products.find(p=>p.id===q.product_id).name_en});
    if(s)Object.assign(s,v);else all.push({...v,active:true,revision:crypto.randomUUID()});
   }else if(op==="status")s.active=v.active;
   else if(op==="void")Object.assign(events.find(e=>e.id===v.entry_id),{voided_at:"now",void_reason:v.reason});
   else events.unshift({...v,id:crypto.randomUUID(),supplier_id:s.id,kind:op});
   if(op!=="create")target.revision=crypto.randomUUID();
   return {data:v.id||"ok"};
  }
 };
}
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
 def act(a):q('[data-sd="'+a+'"]').first.click()
 def f(name):return q('#sdForm [name="'+name+'"]').last
 def fill(name,val):f(name).fill(val)
 def save():
  q('#sdSubmit').click()
  q('#sdForm').wait_for(state='detached')
  q('#sdDetail').wait_for()
 def fit_form():
  assert q('#sdDialog').evaluate('d=>d.scrollWidth<=d.clientWidth+1')
 try:
  go('index.html')
  for r in ['customer','delivery']:
   role(r);go('owner.html?fixture='+r+'#suppliers');has('#loading','Restricted access')
   assert q('#dashboard').is_hidden() and not q('#sdList').count()
  role('owner');go('owner.html#suppliers')
  has('#tab-suppliers','Read only');fits()
  assert not q('[data-sd="new"]').count()
  act('toggle');act('new');fit_form()
  fill('name','Test Grower');fill('phone','9000000000');fill('terms_days','5')
  fill('notes','<img src=x onerror="throw Error()">')
  act('add-rate');f('product_id').select_option('cow-milk');fill('unit','1 L');fill('price','45.75')
  act('add-rate');fill('item','Cartons');fill('unit','10 pcs');fit_form()
  act('add-rate');q('[data-sd="remove-rate"]').last.click();save()
  has('#sdDetail','Cow Milk');has('#sdDetail','₹45.75');has('#sdDetail','Cartons')
  assert not q('#sdDetail img').count()
  act('edit');fill('contact','Sample Contact');save();has('#sdList','Sample Contact')
  q('#sdSearch').fill('absent');has('#sdList','No matches')
  q('#sdSearch').fill('cartons');has('#sdList','Test Grower');fits()
  act('bill');fill('entry_date','2025-01-01');fill('amount','600.50')
  assert f('due_date').input_value()=='2025-01-06'
  fill('reference','duplicate');q('#sdSubmit').click();has('#sdError','already exists')
  fill('reference','A-123');save()
  has('.sd-metrics .sd-late','₹600.5')
  act('payment');fill('amount','601')
  assert f('amount').evaluate('x=>x.validity.rangeOverflow')
  fill('amount','250.5');f('method').select_option('upi');fill('reference','payment1');save()
  has('.sd-metrics .sd-late','₹350');fits()
  act('status');has('#sdDetail','Reactivate')
  assert not q('[data-sd="bill"]').count()
  act('payment');fill('amount','350');f('method').select_option('cash');save()
  has('#sdDetail','No unpaid bills')
  q('#sdHistory summary').click();act('void');fill('reason','Duplicate cash entry');save()
  has('.sd-metrics .sd-late','₹350');q('#sdHistory summary').click();has('#sdHistory','Duplicate cash entry')
  q('#sdFilter').select_option('paused');has('#sdList','Test Grower')
  q('#sdFilter').select_option('late')
  q('#sdLanguage').select_option('te');has('#sdDetail','బకాయి');fits()
  act('edit');fit_form();act('cancel')
  q('#sdLanguage').select_option('en')
  page.set_viewport_size({'width':1280,'height':880})
  act('status');act('opening');fill('amount','40');save()
  has('.sd-total','₹390');assert not q('[data-sd="opening"]').count();fits()
  act('toggle');has('#tab-suppliers','Read only')
  assert not q('[data-sd="payment"],[data-sd="edit"],[data-sd="bill"]').count()
  act('toggle');act('new');fill('name','Test Two');save()
  q('#sdFilter').select_option('late');assert q('.sd-person').count()==1
  q('.sd-person').click();has('#sdDetail','Test Grower')
  act('edit');page.evaluate('window.exitFixture()')
  assert not q('#sdForm,#sdList').count()
  assert not page.evaluate('JSON.stringify(localStorage).includes("Test Grower")')
  assert not errors,errors
  print('PASS private supplier controls, directory, rates, bills, payments, corrections, bilingual mobile and desktop, logout')
 except Exception:
  print(errors,page.locator('#loading,#sdError,#sdStatus').all_text_contents())
  raise
 finally:
  browser.close()
  server.shutdown()

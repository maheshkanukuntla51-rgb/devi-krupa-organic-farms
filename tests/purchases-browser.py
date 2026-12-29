"""Local purchase workflow fixtures. External requests and service workers are blocked."""
from zipfile import ZipFile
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
 const settings={id:1,enabled:true,revision:"s"},control={id:1,enabled:false,revision:"first"};
 const all=[{id:'vendor',name:'Local Dairy',revision:"one",active:true,phone:'',terms_days:7,
  quotes:[{item:'Cow Milk',unit:'1 L',price:41.25,product_id:'cow-milk'}]}];
 const products=[{id:"cow-milk",name_en:"Cow Milk",name_te:"పాలు",active:true,category_id:1}];
 const events=[{id:'old',kind:'bill',reference:'Old-1',entry_date:'2025-01-01',due_date:'2025-01-08',amount:100,supplier_id:'vendor'},
  {id:'cash',kind:'payment',bill_id:'old',amount:100,supplier_id:'vendor',entry_date:'2025-01-02',method:'cash'}],listeners=[];
 const variants=[{id:'tracked',size:'1 L',product_id:'cow-milk'},{id:'untracked',size:'500 ml',product_id:'cow-milk'}];
 const pack_inventory=[{variant_id:'tracked',remaining:3},{variant_id:'untracked',remaining:null}];
 const purchase_receipts=[];
 window.fixture={events,purchase_receipts,pack_inventory};
 window.exitFixture=()=>listeners.forEach(fn=>fn("SIGNED_OUT",null));
 return {
  auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(fn){listeners.push(fn)}},
  from(table){
   if(/^(supplier|purchase)/.test(table)&&role!=="owner")throw Error("private data was requested without access");
   const dues=events.filter(e=>e.kind!=="payment"&&!e.voided_at).map(b=>{
    const paid=events.reduce((v,p)=>v+(p.bill_id===b.id&&!p.voided_at?Number(p.amount):0),0);
    return {...b,paid,outstanding:Number(b.amount)-paid};
   });
   const business_entries=purchase_receipts.filter(r=>r.cost_id).map(r=>({id:r.cost_id,booked_on:r.purchased_on,category:'goods',amount:r.amount,note:r.reference,voided_at:r.voided_at}));
   const data=structuredClone(({business_entries,purchase_receipts,variants,pack_inventory,purchase_settings:[control],supplier_settings:[settings],suppliers:all,supplier_entries:events,supplier_payables:dues,
    products,profiles:[user],user_roles:[{user_id:role,role}],settings:[{id:1,ordering_open:false,delivery_slots:[],delivery_slot_minutes:60}]})[table]||[]);
   const o={data,error:null,count:0,eq(k,v){o.data=o.data.filter(r=>r[k]===v);return o},
    single(){return o.maybeSingle()},maybeSingle(){return {data:o.data[0]||null,error:null}}};
   for(const k of ["select","order","limit","range","or","neq","not","in","lte","gte","gt","is","match"])o[k]=()=>o;
   return o;
  },
  async rpc(k,a){
   if(k==="product_accounts"&&a.p_action==="report")return {data:{revision:"a",enabled:false,changes:[],pending:[]}};
   if(k==="customer_inbox")return {data:{items:[],unread:0,total:0}};
   if(k==="catalogue_stock")return {data:{}};
   if(k!=="manage_purchase")return {data:[]};
   const {p_action:op,p_data:v}=a;
   if(role!=="owner"||v.revision!==control.revision||(!control.enabled&&op!=="toggle"))throw Error("invalid control");
   if(op==="toggle"){
    control.enabled=v.enabled;control.revision=crypto.randomUUID();return {data:control.revision};
   }
   if(all[0].revision!==v.supplier_revision)throw Error("invalid vendor");
   if(op==='receive'){
    if(v.reference==='duplicate')return {error:{code:"23505"}};
    if(!v.bill_id)events.push({id:'new',kind:'bill',supplier_id:v.supplier_id,entry_date:v.purchased_on,due_date:v.due_date,reference:v.reference,amount:v.amount});
    const b=events.find(e=>e.id===(v.bill_id||'new'));
    const purchase_lines=v.lines.map((l,i)=>({...l,position:i+1,amount:Math.floor((Math.round(l.quantity*1000)*Math.round(l.unit_price*100)+500)/1000)/100,stock_added:l.variant_id?Number(l.quantity):0}));
    if(Math.round(v.amount*100)!==purchase_lines.reduce((a,l)=>a+Math.round(l.amount*100),0)+Math.round(v.charges*100)-Math.round(v.discount*100))throw Error("receipt total differs from line totals");
    for(const l of purchase_lines)pack_inventory[0].remaining+=l.stock_added;
    purchase_receipts.push({...v,reference:b.reference,purchased_on:b.entry_date,supplier_name:all[0].name,bill_id:b.id,
     created_bill:!v.bill_id,cost_id:v.post_cost?'cost':null,purchase_lines});
   }else if(op==='void'){
    const r=purchase_receipts.find(r=>r.id===v.id);
    r.voided_at='now';r.void_reason=v.reason;
    if(r.created_bill)events.find(e=>e.id===r.bill_id).voided_at='now';
    for(const l of r.purchase_lines)pack_inventory[0].remaining-=l.stock_added;
   }
   all[0].revision=crypto.randomUUID();return {data:v.id};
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
 def act(op):q('[data-pd="'+op+'"]').first.click()
 def f(name):return q('#pdForm [name="'+name+'"]').last
 def fill(name,val):f(name).fill(val)
 def save():
  q('#pdSubmit').click()
  q('#pdForm').wait_for(state='detached')
  q('#pdList').wait_for()
 def fit_form():assert q('#pdDialog').evaluate('d=>d.scrollWidth<=d.clientWidth+1')
 try:
  go('index.html')
  for r in ['delivery','customer']:
   role(r);go('owner.html?fixture='+r+'#purchases');has('#loading','Restricted access')
   assert q('#dashboard').is_hidden() and not q('#pdList').count()
  role('owner');go('owner.html#purchases')
  has('#tab-purchases','Read only');assert not q('[data-pd="new"]').count();fits()
  act('toggle');act('new');fit_form()
  fill('purchased_on','2025-02-10');fill('reference','duplicate')
  assert f('due_date').input_value()=='2025-02-17'
  f('source').select_option('q0')
  assert f('unit').input_value()=='1 L' and f('price').input_value()=='41.25'
  assert f('variant').input_value()=='' and f('variant').locator('option').count()==2
  f('variant').select_option('tracked');fill('quantity','1.5')
  assert f('quantity').evaluate('e=>e.validity.stepMismatch')
  fill('quantity','2');fill('notes','<img src=x onerror=alert(1)>')
  q('.pd-item summary').click();fill('batch','Milk-B1');fill('expiry','2099-03-01')
  act('add');fill('item','Grain');fill('unit','kg');fill('quantity','1.005');fill('price','7')
  fill('charges','5');fill('discount','1.25');f('post_cost').check();fit_form()
  has('#pdPreview','₹93.29');has('#pdPreview','Packs to add · 2')
  q('#pdSubmit').click();has('#pdError','already exists')
  fill('reference','D-022');save();has('#pdList','D-022');has('#pdTotals','₹93.29');fits()
  assert page.evaluate('fixture.pack_inventory[0].remaining')==5
  q('.pd-receipt summary').click();has('#pdList','Linked product cost');has('#pdList','₹7.04');assert q('#pdList img').count()==0
  q('.pd-receipt [data-pd="supplier"]').click();has('#sdDetail','Local Dairy')
  q('#sdHistory summary').click();has('#sdHistory','Linked purchase')
  assert not q('[data-sd="void"][data-key="new"]').count()
  q('[data-tab="reports"]').click();q('#bookResults').wait_for()
  q('#booksFrom').fill('2025-01-01');q('#refreshReports').click()
  has('#bookJournal','Linked purchase');has('#bookJournal','D-022')
  assert not q('#bookJournal [data-void]').count()
  q('[data-tab="purchases"]').click();act('new');q('#pdBill').select_option('old')
  assert f('reference').is_hidden() and not f('post_cost').is_checked()
  fill('item','Sacks');fill('unit','box');fill('price','99')
  assert q('#pdSubmit').is_disabled()
  fill('price','100');save();has('#pdList','Old-1')
  assert page.evaluate('fixture.events.length')==3
  has('#pdTotals','₹193.29')
  q('#pdFilters [name=search]').fill('Milk-B1');assert q('.pd-receipt').count()==1
  with page.expect_download() as received:act('export')
  with ZipFile(received.value.path()) as z:
   blob=b''.join(z.read(n) for n in z.namelist() if n.endswith('.xml'))
   assert b'Milk-B1' in blob and b'D-022' in blob and b'Old-1' not in blob
  act('reset');q('#pdFilters [name=state]').select_option('paid')
  assert q('.pd-receipt').count()==1;has('#pdList','Old-1')
  q('#pdLanguage').select_option('te');has('#tab-purchases','కొనుగోళ్లు');fits()
  act('new');fit_form();act('cancel')
  q('#pdLanguage').select_option('en')
  page.set_viewport_size({'width':1280,'height':880});act('reset')
  q('#pdFilters [name=from]').fill('2025-02-01')
  assert q('.pd-receipt').count()==1
  q('.pd-receipt summary').click();act('void');fill('reason','Incorrect delivery');save()
  has('#pdList','Voided');has('#pdTotals','₹0')
  assert page.evaluate('fixture.pack_inventory[0].remaining')==3
  act('toggle');has('#tab-purchases','Read only');assert not q('[data-pd="new"]').count();fits()
  act('toggle');act('new');page.evaluate('window.exitFixture()')
  assert q('#pdForm,#pdList').count()==0 and not page.evaluate('JSON.stringify(localStorage).includes("D-022")')
  assert not errors,errors
  print('PASS owner-only purchases, bill link, item totals, stock choice, corrections, Excel, English & Telugu phone/desktop')
 except Exception:
  print(errors,page.locator('#loading,#pdStatus,#pdError,#pdPreview').all_text_contents())
  raise
 finally:
  browser.close()
  server.shutdown()

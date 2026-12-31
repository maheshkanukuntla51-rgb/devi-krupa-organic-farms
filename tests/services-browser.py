"""Mobile and desktop exercises with simulated Supabase sessions. No outbound messages or orders."""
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
 const settings={id:1,ordering_open:false,delivery_slots:[],delivery_slot_minutes:60,registration_open:true};
 const rules=Object.fromEntries("daily reconciliation statement preferences compliance tax branding status qr labels survey season bulk group story visit attendance salary vehicle".split(" ").map(x=>[x,{on:x!=="branding",rev:1,data:{}}]));
 if(location.hash==="#compliance")rules.compliance.on=false;
 return {storage:{from(){return {
  async upload(path,file){(window.uploads??=[]).push([path,file.type]);return {error:null}},
  getPublicUrl(path){return {data:{publicUrl:"/assets/install/icon-192.png?"+path}}}
 }}},auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
 from(table){
  if(table==="payments" && window.checkReceipts){
   const rows=[{order_id:"bank-id",method:"bank_transfer",status:"verified",amount:125,reference:"BANK000123"},
    {order_id:"upi-id",method:"manual_upi",status:"unverified",amount:125,reference:"UPI000456"}];
   return {data:rows,error:null,count:window.truncated?3:2,
    select(cols,opts){window.creditQueries.push([cols,opts]);return this},
    in(key,ids){window.creditQueries.push([key,ids]);return this}};
  }
  const data=({settings:[settings],user_roles:[{user_id:user.id,role}],variants:[{id:"v1",product_id:"p",price:60,size:"250 g"}],products:[{id:"p",category_id:11,name_en:"Gongura Pachadi",active:true}]})[table]||[];
  const o={data,error:null,count:0,eq(k,v){o.data=o.data.filter(r=>r[k]===v);return o},maybeSingle(){o.data=o.data[0]||null;return o},single(){return o.maybeSingle()}};
  for(const k of ["select","order","limit","range","or","neq","not","in","lte","gte","gt","is","match"])o[k]=()=>o;
  return o;
 },async rpc(name,a){
  if(name==="owner_compliance_register"){
   const r=rules.compliance;
   const reg=window.registerMock??={day:"2026-12-31",entries:[],version:"v1",documents:[],
    review:{fssai:false,gst:"pending",unresolved:0,ready:false,confirmed:false}};
   if(a.p_action==="read"){
    if(window.failedRead)return {error:{message:"offline"}};
    return {data:structuredClone({...reg,enabled:r.on,revision:r.rev})};
   }
   (window.regWrites??=[]).push(a);
   if(window.stale||a.p_expected!==reg.version)return {error:{code:"P0001",message:"Register or documents changed. Refresh and review the latest records."}};
   if(a.p_action==="record"){
    const row=a.p_entry;
    reg.entries=reg.entries.filter(e=>e.type!==row.type).concat([{...row,day:reg.day}]);
    if(row.type==="GST")reg.review.gst=row.applies==="Required"?"required":row.applies==="Check"?"pending":"documented";
    reg.review.ready=reg.review.confirmed=false;
   }else if(a.p_action==="confirm"){reg.review.ready=reg.review.confirmed=true}
   reg.version+="x";return {data:true};
  }
  if(name==="invoice_reconciliation"){
   const bill={serial:27,order:"fake-id",day:"2026-12-15",method:"cash",phase:"Cash handover pending",credit:0,cost:12500,received:0,net:0,sales_refund:0,donation_refund:0,snapshot:true,receipts:1,visits:1,issues:["Cash record mismatch"]};
   if(a.op==="month"){
    if(window.checkReceipts)window.creditQueries.push([name,a]);

    const rows=a.args.month==="2026-11"?[]:a.args.before?[{...bill,serial:2}]:Array.from({length:25},(_,i)=>({...bill,serial:27-i}));
    if(rows.length===25){
     rows[1]={...bill,serial:26,method:"bank_transfer",order:"bank-id",phase:"Verified",received:12500,net:12500,issues:[]};
     rows[2]={...bill,serial:25,method:"manual_upi",order:"upi-id",phase:"Verification pending",issues:[]};
     if(window.staleInvoice)rows[1].cost=12499;
    }
    return {data:{invoices:rows,unallocated:{count:1,amount:12400}}};
   }
   window.compareInput=a.args;
   return {data:{serial:12,kind:"invoice",created:"2026-12-30T00:01:00Z",snapshot:{source_serial:a.args.serial,original_due:12500,method:"cash",place:"36",state:"36",visits:1,lines:[],total:12500,due:12500,credit:0,gst:0}}};
  }
  if(name==="gst_documents"){
   const act=a.action;
   const doc={serial:1,kind:'invoice',created:'2026-12-30T00:01:00Z',snapshot:{method:'manual_upi',place:'36',state:'36',visits:1,lines:[{line:1,units:2,unit:6000,item:'Gongura Pachadi',hsn:'0000',rate:5,base:12000,cgst:300,sgst:300,igst:0,amount:12600,discount:0}],total:12600,due:12600,credit:0,gst:600}};
   if(act==='history')return {data:[{...doc,total:12600}]};
   if(act==='ledger')return {data:[]};
   if(act==='invoice')window.invoiceInput=a.payload.input;
   if(act==='return'||act==='cancel'){doc.kind=act;doc.parent=1;doc.serial=2;doc.snapshot.reason=a.payload.input.reason;}
   return {data:doc};
  }
  if(name==="farm_service"){
   if(a.action==="desk")return {data:{rules,logs:[{feature:'hsn',detail:{product:'p',hsn:'0000',mode:'exclusive',rate:5}}],documents:[],staff:[],vehicles:[],tax:[]}};
   if(a.action==="account")return {data:{features:{statement:{},preferences:{},survey:{questions:["Quality?"],rev:1}},requests:[]}};
   if(a.action==="summary")return {data:{verified:127.5,pending:3,rows:[]}};
   if(a.action==="configure"){
    const {feature,enabled,data}=a.payload;rules[feature]={on:enabled,data,rev:rules[feature].rev+1};
   }
   window.last=a;return {data:true};
  }
  if(name==="farm_public")return {data:{}};
  return {data:[]};
 }};
};
"""
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-gpu'])
 p=b.new_page(viewport={"width":360,"height":780},service_workers="block")
 p.route("https://**/*",lambda r:r.abort())
 p.route("https://esm.sh/**",lambda r:r.fulfill(content_type="text/javascript",body=stub))
 p.set_default_timeout(8000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('dialog',lambda d:d.accept())
 q=p.locator
 def go(path):p.goto(base+path,wait_until='domcontentloaded')
 def click(sel):q(sel).first.click()
 def has(sel,msg):p.wait_for_function('a=>document.querySelector(a[0])?.innerText.includes(a[1])',arg=[sel,msg])
 def fits():assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),p.url
 go('owner.html#services')
 has('#tab-services','127.5')
 assert q('.svc-nav button').count()==19
 for f in ['daily','reconciliation','compliance','statement','preferences','tax','branding','status','qr','labels','survey','season','group','bulk','visit','story','attendance','salary','vehicle']:
  click('[data-feature='+f+']')
  assert q('[data-feature='+f+']').get_attribute('aria-pressed')=='true',f
  fits()
 click('[data-feature=qr]');click('[data-action=qr]')
 assert q('#tab-services canvas').count()==1
 with p.expect_download() as download:click('[data-action=svg]')
 assert download.value.path().read_text().startswith('<svg')
 click('[data-feature=status]')
 q('[name=product]:visible').select_option("p")
 q('[name=en]:visible').fill("Today's pick from Mancherial")
 click('form[data-do=status] button')
 q('#tab-services canvas').wait_for()
 assert q('#tab-services canvas').evaluate('n=>[n.width,n.height]')==[1080,1920]
 click('[data-tab=settings]');click('#openAppLogo');has('#tab-services','Original Devi Krupa logo in use')
 fits()
 go('owner.html?launch=owner#app-logo');has('#tab-services','Original Devi Krupa logo in use')
 q('#tab-services input[type=file]').set_input_files(ROOT/'assets/install/icon-512.png')
 click('[data-do=icon] button');q('[data-action=upload]').wait_for()
 click('[data-action=upload]');has('#tab-services','Custom logo published')
 assert p.evaluate("uploads.length===3 && uploads.every(x=>x[1]==='image/png') && last.payload.feature==='branding'")
 click('#tab-services [data-action=disable]');has('#tab-services','Original Devi Krupa logo in use')
 assert p.evaluate("last.payload.enabled===false")
 print('PASS customer icon shortcut, preview, publication of three sizes and restoration')
 p.set_viewport_size({"width":1280,"height":800})
 click('[data-tab=payments]');click('#openTaxReview');has('#tab-services','Collection locked');fits()
 p.set_viewport_size({"width":360,"height":780})
 q("#tab-services summary").filter(has_text="New invoice draft").click()
 q('[data-do=quote] select[name=method]').select_option('manual_upi')
 q('[data-do=quote] input[name=place]').fill('36')
 q('[data-do=quote] select[name=pack0]').select_option('v1')
 q('[data-do=quote] input[name=qty0]').fill('2')
 click('[data-do=quote] button')
 has('.gst-proof','SIM-I-000001');fits()
 assert p.evaluate("invoiceInput.lines[0].qty===2 && invoiceInput.method==='manual_upi'")
 with p.expect_download() as download:click('[data-action=gst-sheet]')
 import zipfile
 with zipfile.ZipFile(download.value.path()) as file:
  assert b'Gongura Pachadi' in file.read('xl/worksheets/sheet2.xml')
 q('#tab-services summary').filter(has_text="Return items").click()
 q('[data-do=return] select[name=line]').select_option('1')
 q('[data-do=return] input[name=reason]').fill('Return one jar')
 click('[data-do=return] button')
 has('.gst-proof','SIM-C-000002');has('.gst-proof','Return one jar')
 click('[data-action=original]');has('.gst-proof','SIM-I-000001')
 click('[data-action=history]');q('[data-do=read] select').select_option("1")
 click('[data-do=read] button');has('.gst-proof','SIM-I-000001')
 q('#tab-services summary').filter(has_text="Return items").click()
 q('[data-do=cancel] input[name=reason]').fill('Cancel balance')
 click('[data-do=cancel] button')
 has('.gst-proof','Cancellation credit draft')
 with p.expect_download() as download:click('[data-action=tax-export]')
 with zipfile.ZipFile(download.value.path()) as file:
  assert b'Recorded refunds' in file.read('xl/workbook.xml')
 p.set_viewport_size({"width":1280,"height":800})
 print('PASS practice invoice, Excel lines, credit, history, cancellation and separate ledger')
 click('[data-tab=payments]');click('#openReconciliation');has('#tab-services','Review payments')
 p.set_viewport_size({"width":360,"height":780})
 q('[data-do=check-books] input').fill('2026-11')
 click('[data-do=check-books] button');has('[data-books]','No invoices issued')
 q('[data-do=check-books] input').fill('2026-12')
 click('[data-do=check-books] button');has('[data-books]','Partial report')
 has('[data-books]','Cash record mismatch');fits()
 assert not q('[data-credit-input]').count()
 click('[data-credit-example] summary')
 has('[data-credit-example]','Duplicate credit reference')
 has('[data-credit-example]','Amount mismatch');fits()
 click('[data-credit-example] summary')
 click('[data-action=more-books]');has('[data-books]','26 invoices');fits()
 assert not q('[data-action=more-books]').count()
 assert q('[data-books] a').first.get_attribute('href')=='invoice.html?invoice=fake-id'
 p.evaluate("window.checkReceipts=true;window.creditQueries=[]")
 click('[data-credit-pane] summary')
 area=q('[data-credit-input]')
 area.fill('PRIVATE654,0.001')
 click('[data-action=compare-credits]');has('[data-credit-results]','Check line 1')
 assert not p.evaluate("creditQueries.length")
 assert 'PRIVATE654' not in q('[data-credit-results]').inner_text()
 sample="Reference,Amount\nBANK000123,125\nUPI000456,125\nPRIVATE654,7.75"
 area.fill(sample)
 click('[data-action=compare-credits]')
 has('[data-credit-results]','Verified payment matches')
 has('[data-credit-results]','Credit found · review in Orders')
 has('[data-credit-results]','No receipt in this invoice month');fits()
 assert area.input_value()==''
 assert 'PRIVATE654' not in q('[data-credit-results]').inner_text()
 assert not p.evaluate("/PRIVATE654|BANK000123|UPI000456/.test(JSON.stringify([creditQueries,localStorage,sessionStorage]))")
 assert p.evaluate("creditQueries.some(x=>x[0]==='order_id'&&x[1].length===2)")
 p.set_viewport_size({"width":1280,"height":830});fits()
 with p.expect_download() as download:click('[data-action=match-export]')
 with zipfile.ZipFile(download.value.path()) as file:
  assert b'Cash record mismatch' in file.read('xl/worksheets/sheet1.xml')
  assert b'Unallocated' in file.read('xl/workbook.xml')
  assert all(b'PRIVATE654' not in file.read(f) for f in file.namelist())
 area.fill(sample)
 assert not q('[data-credit-results]').inner_text()
 p.evaluate('window.truncated=true')
 click('[data-action=compare-credits]');has('[data-credit-results]','Could not check all receipts')
 p.evaluate('window.truncated=false;window.staleInvoice=true')
 click('[data-action=compare-credits]');has('[data-credit-results]','invoice list changed')
 p.evaluate('window.staleInvoice=false')
 click('[data-action=clear-credits]')
 assert area.input_value()=='' and not q('[data-credit-results]').inner_text()
 area.fill(sample);click('[data-credit-pane] summary')
 p.wait_for_function("!document.querySelector('[data-credit-input]').value")
 p.evaluate("window.checkReceipts=false")
 p.set_viewport_size({"width":360,"height":780})
 print('PASS private bank comparison, no pasted references in calls, storage or Excel, stale invoice checks and clearing')
 q('[data-do=gst-from-invoice] select').select_option('27')
 q('[data-do=gst-from-invoice] input').fill('36')
 click('[data-do=gst-from-invoice] button');has('.gst-proof','Based on invoice #27');fits()
 assert p.evaluate("compareInput.place==='36' && compareInput.serial===27 && !!compareInput.request_id")
 click('#tab-services [data-action=disable]');has('#tab-services','Enable Payment reconciliation')
 assert not q('[data-books]').count()
 assert q('[data-credit-example]').count()==1 and not q('[data-credit-input]').count()
 print('PASS reconciliation paging, invoice links, original bill comparison, pausing and Excel')
 go('about:blank')
 go('owner.html?launch=owner#compliance')
 has('[data-register]','Read only')
 assert q('.cr-item').count()==15 and q('[data-cr=edit]').count()==0
 assert not p.evaluate("window.regWrites||window.last")
 for width in (320,360,390,768,1366):
  p.set_viewport_size({'width':width,'height':840});fits()
  assert p.evaluate('document.querySelector("[data-register]").scrollWidth<=document.querySelector("[data-register]").clientWidth+1')
 p.set_viewport_size({'width':360,'height':810})
 click('[data-cr=enable]');has('[data-register]','Register enabled')
 assert p.evaluate("last.payload.feature==='compliance' && last.payload.enabled===true && !last.payload.data.reviewed")
 assert q('[data-cr=confirm]').is_disabled()
 click('[data-cr=edit][data-index="1"]')
 choice=q('[data-cr-form] select[name=applies]');note=q('[data-cr-form] textarea')
 choice.select_option('Exempt')
 assert note.evaluate("n=>n.required")
 note.fill('   ');click('[data-cr-form] button[type=submit]')
 has('[data-cr-status]','Enter the basis')
 assert not p.evaluate('window.regWrites')
 choice.select_option('Required');note.fill('Discuss with adviser');click('[data-cr-form] button[type=submit]')
 has('[data-register]','Taxable checkout is unavailable')
 assert p.evaluate('regWrites[0].p_expected==="v1" && regWrites[0].p_entry.type==="GST"')
 click('[data-cr=edit][data-index="1"]')
 assert choice.input_value()=='Required' and note.input_value()=='Discuss with adviser'
 choice.select_option('Not applicable');note.fill('Fixture only <img>');click('[data-cr-form] button[type=submit]')
 has('[data-register]','Fixture only <img>');assert not q('[data-register] img').count()
 assert q('[data-cr=confirm]').is_disabled()
 p.evaluate("""()=>{
  registerMock.documents=[
   {id:"valid",title:"Sample <img> licence",ref:"Test ref",kind:"fssai",issue:"2026-01-01",expiry:"2027-01-03"},
   {id:"unrelated",title:"Other document",kind:"tax",issue:null,expiry:null},
   {id:"expired",title:"Expired licence",kind:"licence",issue:"2024-01-01",expiry:"2025-12-31"}];
  registerMock.entries.push({type:"Trade licence",applies:"Required",document:"expired",day:"2026-12-01"},
   {type:"Organic certification",applies:"Required",document:"archived",day:"2026-11-01"});
  registerMock.review.fssai=true;registerMock.review.unresolved=2;
 }""")
 click('#tab-services [data-action=refresh]');has('[data-register]','Expires in 3 days')
 has('[data-register]','File archived or missing');has('[data-register]','Expired')
 assert q('[data-cr=confirm]').is_disabled()
 click('[data-cr=edit][data-index="0"]')
 docs=q('[data-cr-form] [name=document]')
 assert docs.locator('option').count()==2
 docs.select_option('valid');choice.select_option('Required');fits()
 click('[data-cr-form] button[type=submit]');has('[data-register]','Sample <img> licence')
 assert not q('[data-register] img').count()
 assert p.evaluate('regWrites.at(-1).p_entry.document==="valid"')
 p.evaluate("registerMock.entries=registerMock.entries.slice(0,1).concat(registerMock.entries.slice(-1));registerMock.review.unresolved=0")
 click('#tab-services [data-action=refresh]');has('[data-register]','Review every applicable')
 assert q('[data-cr=confirm]').is_enabled()
 click('[data-cr=confirm]');has('[data-register]','Review recorded')
 assert p.evaluate('regWrites.at(-1).p_action==="confirm" && regWrites.at(-1).p_entry===null')
 assert q('[data-cr=confirm]').is_disabled()
 click('[data-cr=edit][data-index="0"]')
 assert docs.input_value()=='valid'
 p.evaluate('window.stale=true')
 note.fill('unsaved');click('[data-cr-form] button[type=submit]')
 has('[data-cr-status]','Register or documents changed')
 assert q('[data-cr-form] button[type=submit]').is_disabled() and note.input_value()=='unsaved'
 p.evaluate('window.failedRead=true')
 click('#tab-services [data-action=refresh]');has('[data-cr-status]','Could not load')
 assert not q('.cr-item').count() and not q('[data-cr=confirm]').count()
 p.evaluate('window.failedRead=false;window.stale=false')
 click('#tab-services [data-action=refresh]');has('[data-register]','Review recorded')
 click('[data-cr=pause]');has('[data-register]','Read only')
 assert p.evaluate("last.payload.enabled===false && last.payload.feature==='compliance'")
 assert not q('[data-cr=edit]').count()
 print('PASS paused private register, phone and desktop, saved decision editing, file validity, GST guard, explicit confirmation, stale and offline handling')
 go('account.html')
 click('#myServices details summary')
 click('#myServices [data-do=statement] button')
 has('#myServices','127.5');fits()
 q('#myServices details summary').nth(1).click()
 q('#myServices select[name=mode]').select_option("Ring bell")
 q('#myServices textarea[name=note]').fill('Gate')
 click('#myServices [data-do=preferences] button')
 has('#myServices','Saved.')
 assert p.evaluate('last.payload.data.mode')=='Ring bell'
 assert not errors,errors
 b.close()
print('PASS mobile Owner Desk services, QR export, Status graphic, icon preview, GST link, statement and delivery preference')

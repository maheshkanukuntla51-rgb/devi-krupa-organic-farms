# Isolated browser test using local demo data, no real certificates or Supabase writes.
from playwright.sync_api import sync_playwright
from pathlib import Path
import http.server,threading,functools,os,base64
ROOT=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
httpd=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
base=f'http://127.0.0.1:{httpd.server_address[1]}/'
threading.Thread(target=httpd.serve_forever,daemon=True).start()
stub=r'''
export const createClient=()=>{
 const role=localStorage.testRole||"owner",u={id:role,email:role+"@example.test"};
 const settings={id:1,ordering_open:false,registration_open:true,delivery_fee:5,delivery_slots:["6:00 AM - 9:00 AM"],delivery_slot_minutes:60};
 const day=new Date(Date.now()+330*60000).toISOString().slice(0,10);
 const read=(key,def)=>JSON.parse(localStorage.getItem(key)||JSON.stringify(def));
 const write=(key,val)=>localStorage.setItem(key,JSON.stringify(val));
 const getDocs=()=>read("testDocs",[]),getPub=()=>read("testPub",{id:1,visible:false,revision:"rev0"}),getFiles=()=>read("testFiles",{}),getEvents=()=>read("testEvents",[]);
 const publishable=p=>p.visible&&p.issued_on<=day&&p.expires_on>=day;
 function log(d,action){const rows=getEvents();rows.unshift({id:rows.length+1,document_id:d,action,occurred_at:new Date().toISOString()});write("testEvents",rows);}
 function hide(){write("testPub",{id:1,visible:false,revision:crypto.randomUUID()});}
 return {auth:{getUser:async()=>({data:{user:u}}),onAuthStateChange(){},signOut:async()=>({error:null})},
 from(table){
  const p=getPub();
  let d=table==="products"?[{id:"p",name_en:"Test Milk",active:true}]:table==="product_origin_labels"?read("testOrigin",[]):table==="settings"?[settings]:table==="user_roles"?[{role,user_id:u.id}]:table==="business_documents"?(role==="owner"?getDocs():[]):table==="fssai_publication"?(role==="owner"||publishable(p)?[p]:[]):table==="business_document_events"?(role==="owner"?getEvents():[]):[];
  const o={data:d,count:0,error:null,select(){return o},eq(k,v){if(Array.isArray(o.data))o.data=o.data.filter(r=>r[k]===v);return o},
   is(k,v){if(Array.isArray(o.data))o.data=o.data.filter(r=>r[k]===v);return o},
   lte(k,v){if(Array.isArray(o.data))o.data=o.data.filter(r=>r[k]<=v);return o},gte(k,v){if(Array.isArray(o.data))o.data=o.data.filter(r=>r[k]>=v);return o},
   insert(row){o.data=[{...row,revision:crypto.randomUUID()}];write("testOrigin",o.data);return o},
   maybeSingle(){o.data=Array.isArray(o.data)?o.data[0]||null:o.data;return o},single(){return o.maybeSingle()},
   order(){return o},range(a,b){if(Array.isArray(o.data))o.data=o.data.slice(a,b+1);return o},limit(n){if(Array.isArray(o.data))o.data=o.data.slice(0,n);return o}};
  for(const k of ["in","or","neq","gt","update"])o[k]=()=>o;return o;
 },
 storage:{from(bucket){return {
  async upload(path,file,options){if(role!=="owner"||bucket!=="business-documents")return {error:{message:"Denied"}};
   const files=getFiles();if(files[path])return {error:{message:"Already exists"}};files[path]={bytes:[...new Uint8Array(await file.arrayBuffer())],mime:options.contentType};write("testFiles",files);return {data:{path}};
  },
  async download(path){const p=getPub(),f=getFiles()[path];if(!f||bucket!=="business-documents"||!(role==="owner"||publishable(p)&&p.copy_path===path))return {error:{message:"Denied"}};return {data:new Blob([new Uint8Array(f.bytes)],{type:f.mime})};}
 }}},
 async rpc(name,a){
  if(role!=="owner")return {error:{message:"Denied"}};
  if(name==="register_business_document"){
   const docs=getDocs(),path="private/"+a.p_id+"."+a.p_extension;
   if(!getFiles()[path])return {error:{message:"Missing file"}};
   if(!docs.find(d=>d.id===a.p_id)){
    if(a.p_supersedes){const prev=docs.find(d=>d.id===a.p_supersedes);prev.archived_at=new Date().toISOString();log(prev.id,"archived");if(getPub().document_id===prev.id){hide();log(prev.id,"hidden");}}
    docs.unshift({id:a.p_id,kind:a.p_kind,title:a.p_title,reference_number:a.p_reference,issued_on:a.p_issued,expires_on:a.p_expires,notes:a.p_notes,extension:a.p_extension,object_path:path,archived_at:null,supersedes_id:a.p_supersedes,created_at:new Date().toISOString()});write("testDocs",docs);log(a.p_id,a.p_supersedes?"replaced":"registered");
   }return {data:a.p_id};
  }
  if(name==="set_fssai_publication"){
   const p=getPub();if(p.revision!==a.p_revision)return {error:{message:"Publication changed elsewhere"}};
   if(!a.p_visible){hide();if(p.document_id)log(p.document_id,"hidden");return {data:getPub().revision};}
   const d=getDocs().find(d=>d.id===a.p_document);
   if(!d||d.archived_at||d.kind!=="fssai"||d.issued_on>day||d.expires_on<day)return {error:{message:"Ineligible"}};
   if(a.p_copy_path&&!getFiles()[a.p_copy_path])return {error:{message:"Missing copy"}};
   write("testPub",{id:1,visible:true,revision:crypto.randomUUID(),document_id:d.id,license_number:d.reference_number,issued_on:d.issued_on,expires_on:d.expires_on,copy_path:a.p_copy_path});log(d.id,"published");return {data:getPub().revision};
  }
  if(name==="archive_business_document"){
   const docs=getDocs(),d=docs.find(d=>d.id===a.p_id);d.archived_at=new Date().toISOString();write("testDocs",docs);log(d.id,"archived");if(getPub().document_id===d.id){hide();log(d.id,"hidden");}return {data:null};
  }
  return {data:[]};
 }};
};
'''
png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0RkAAAAASUVORK5CYII=')
file={'name':'mock-certificate.png','mimeType':'image/png','buffer':png}
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-gpu'])
 page=b.new_page(viewport={'width':390,'height':844},service_workers='block')
 page.route('https://**/*',lambda r:r.abort())
 page.route('https://esm.sh/**',lambda r:r.fulfill(status=200,content_type='text/javascript',body=stub))
 page.set_default_timeout(12000);page.on('dialog',lambda d:d.accept());page.on('pageerror',lambda e:print('PAGE ERROR',e,flush=True));page.on('console',lambda x:print('CONSOLE',x.text,flush=True) if x.type=='error' and 'net::ERR_FAILED' not in x.text else None)
 l=page.locator
 page.goto(base+'owner.html#documents')
 l('#documentFields:enabled').wait_for()
 assert 'Public display is off' in l('#publicationCurrent').inner_text()
 assert 'No FSSAI certificate' in l('#documentAlertText').inner_text()
 day=page.evaluate("new Date(Date.now()+330*60000-86400000).toISOString().slice(0,10)")
 expiry=page.evaluate("new Date(Date.now()+330*60000+5*86400000).toISOString().slice(0,10)")
 later=page.evaluate("new Date(Date.now()+330*60000+90*86400000).toISOString().slice(0,10)")
 l('#docTitle').fill('Test licence');l('#docReference').fill('12345678901234')
 l('#docIssued').fill(day);l('#docExpires').fill(expiry);l('#docNotes').fill('PRIVATE OWNER NOTE')
 l('#docFile').set_input_files(file);l('#docSelectedImage').wait_for();l('#docSave').click()
 l('.doc-record').first.wait_for()
 assert 'Expires in 5 days' in l('#docRecords').inner_text()
 assert 'needs attention' in l('#documentAlertText').inner_text()
 l('[data-doc-preview]').click();l('#privateDocPreview').wait_for();l('#privateDocClose').click()
 with page.expect_download() as dl:l('[data-doc-download]').click()
 assert dl.value.suggested_filename=='Test licence.png'
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 if os.getenv('DOC_SCREENSHOT_DIR'):page.screenshot(path=str(Path(os.environ['DOC_SCREENSHOT_DIR'])/'owner-mobile.png'),full_page=True)
 docid=page.evaluate('JSON.parse(localStorage.testDocs)[0].id')
 # Presence of a private certificate alone must not expose anything.
 page.goto(base+'index.html');assert l('#fssaiSection').is_hidden();assert l('#fssaiNav').is_hidden()
 page.goto(base+'owner.html#documents');l('#documentFields:enabled').wait_for()
 l('#publicationDocument').select_option(docid);l('#publicationConfirm').check();l('#publicationSave').click()
 page.wait_for_function('JSON.parse(localStorage.testPub).visible===true')
 page.evaluate('localStorage.testRole="customer"');page.goto(base+'index.html')
 l('#fssaiSection').wait_for();assert l('#fssaiNumber').inner_text()=='12345678901234';assert l('#fssaiDownload').is_hidden()
 assert 'PRIVATE OWNER NOTE' not in page.locator('body').inner_text()
 page.evaluate('localStorage.testRole="owner"');page.goto(base+'owner.html#documents');l('#documentFields:enabled').wait_for()
 l('#publicationCopy').set_input_files(file);l('#publicationSelectedImage').wait_for();l('#publicationConfirm').check();l('#publicationSave').click()
 page.wait_for_function('!!JSON.parse(localStorage.testPub).copy_path')
 pub=page.evaluate('JSON.parse(localStorage.testPub)')
 assert pub['copy_path'].startswith('certificate-copy/'+docid+'/')
 page.evaluate('localStorage.testRole="customer"');page.goto(base+'index.html');l('#fssaiDownload').wait_for()
 number=l('#fssaiNumber').inner_text()
 l('#language').select_option('te')
 assert 'గడువు తేదీ' in l('#fssaiDates').inner_text() and l('#fssaiNumber').inner_text()==number
 l('#language').select_option('en')
 assert 'recorded expiry' in l('#fssaiDates').inner_text()
 with page.expect_download() as dl:l('#fssaiDownload').click()
 assert dl.value.suggested_filename=='Devi-Krupa-FSSAI-public-copy.png'
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 if os.getenv('DOC_SCREENSHOT_DIR'):l('#fssaiSection').screenshot(path=str(Path(os.environ['DOC_SCREENSHOT_DIR'])/'customer-mobile.png'))
 page.evaluate('localStorage.testRole="owner"');page.goto(base+'owner.html#documents');l('#documentFields:enabled').wait_for()
 page.set_viewport_size({'width':1366,'height':900});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 if os.getenv('DOC_SCREENSHOT_DIR'):page.screenshot(path=str(Path(os.environ['DOC_SCREENSHOT_DIR'])/'owner-desktop.png'),full_page=True)
 l('#publicationHide').click();page.wait_for_function('JSON.parse(localStorage.testPub).visible===false')
 page.goto(base+'index.html');assert l('#fssaiSection').is_hidden()
 page.goto(base+'owner.html#documents');l('#documentFields:enabled').wait_for()
 l('#publicationDocument').select_option(docid);l('#publicationConfirm').check();l('#publicationSave').click()
 page.wait_for_function('JSON.parse(localStorage.testPub).visible===true')
 l('[data-doc-replace]').click();l('#docExpires').fill(later);l('#docIssued').fill(day);l('#docFile').set_input_files(file);l('#docSave').click()
 page.wait_for_function('JSON.parse(localStorage.testDocs).length===2')
 assert page.evaluate('JSON.parse(localStorage.testPub).visible===false')
 l('#docFilter').select_option('archived');assert 'Archived' in l('#docRecords').inner_text()
 l('#docKind').select_option("organic");l('#docTitle').fill("Test organic certificate")
 l('#docReference').fill("CERT-0001");l('#docIssued').fill(day);l('#docExpires').fill(later)
 l('#docFile').set_input_files(file);l('#docSave').click()
 l('#originDesk summary').click()
 page.wait_for_function('document.querySelector("#originCertificate").options.length===2')
 l('#originProduct').select_option('p');l('#originKind').select_option('organic');l('#originCertificate').select_option(index=1)
 l('#originForm button').click();l('#originStatus').get_by_text('Product label saved.').wait_for()
 assert page.evaluate('JSON.parse(localStorage.testOrigin)[0].classification==="organic"')
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.evaluate('localStorage.testRole="customer"');page.reload();l('#loading').get_by_text('Restricted access').wait_for();assert l('#dashboard').is_hidden()
 page.evaluate('localStorage.testRole="delivery"');page.reload();l('#loading').get_by_text('Restricted access').wait_for();assert l('#dashboard').is_hidden()
 print('PASS owner upload and image preview/download, expiry alert, explicit metadata and file publication, public copy download, hide, replacement and archived history, mobile/desktop layout, customer and delivery denial')
 b.close()

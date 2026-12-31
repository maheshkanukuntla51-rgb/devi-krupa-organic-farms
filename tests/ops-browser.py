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
 const profile={id:user.id,first_name:'Test',last_name:'Sample',phone:'0000000000',address:'Example',area:'Mancherial',pin_code:'504208'};
 const settings={id:1,ordering_open:false,delivery_slots:[],delivery_slot_minutes:60,registration_open:true};
 return {auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
 from(table){
  const data=({settings:[settings],user_roles:[{user_id:user.id,role}],profiles:[profile]})[table]||[];
  const o={data,error:null,count:0,eq(k,v){o.data=o.data.filter(r=>r[k]===v);return o},maybeSingle(){o.data=o.data[0]||null;return o},single(){return o.maybeSingle()}};
  for(const k of ["select","order","limit","range","or","neq","not","in","lte","gte","gt","is","match"])o[k]=()=>o;
  return o;
 },async rpc(name,a){

  const ok=data=>({data,error:null}),op=a?.op,d=a?.d||{};
  const state=window.state??={now:'2026-12-31T04:00:00Z',scheduler:'2026-12-31T03:59:00Z',daily:{scheduled:true,retained:1,latest:{at:'2026-12-31T00:30:00Z',bytes:227407,tables:79}},rules:{target:"preview",revision:"a"},cases:[{id:"case",screen:"payment",code:"probe",source:"monitor",revision:"v",occurrences:2,state:"open"}],checks:[],files:[],orders:false,problems:0,awaiting:0};
  if(name==="client_health"){
   if(op==="flags")return ok({logs:true,recover:true,reports:true});
   (window.sent??=[]).push(d);return ok(true);
  }
  if(name==="owner_releases")return ok({rules:{revision:"b",managed:false},history:[]});
  if(name==="maintenance"){
   if(op==="settings")state.rules=d;
   if(op==="case")state.cases[0].state=d.state;
   if(op==="check")state.checks=[{screen:"home",ok:true,checked:state.now}];
   if(op==="snapshot"){
    const text=JSON.stringify({format:"farm-records-v1",id:"xyz",records:{orders:[],order_items:[]}});
    window.digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,"0")).join("");
    return ok({id:"xyz",text});
   }
   if(op==="verify"&&(d.digest!==window.digest||Object.keys(d).length!==2))return {error:{message:"File differs"}};
   return ok(state);
  }
  if(name==="product_accounts"){
   const book=window.book??={enabled:false,revision:"a",rows:[{name:"Cow milk",size:"500 ml",units:2,replaced:0,sales:90,refunds:0,cost:0,missing:2}],catalog:[{id:"cow",name:"Cow milk",size:"500 ml"}],unallocated:0,pending:[],changes:[]};
   if(a.p_action==="switch")book.enabled=a.p_data.enabled;
   if(a.p_action==="cost")Object.assign(book.rows[0],{cost:2*a.p_data.cost,missing:0,profit:90-2*a.p_data.cost});
   return ok(book);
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
 go('owner.html#ops')
 has('#tab-ops','Website health');fits()
 click('[data-op=diagnose]');has('#tab-ops .ops-message','six public')
 click('[data-op=investigating]');has('#tab-ops','investigating')
 click('[data-op=resolved]');has('#tab-ops','resolved')
 click('[data-op=check]');has('#tab-ops','Passed')
 click('#tab-ops details summary')
 q('#ops-settings [name=target]').select_option('netlify')
 q('#ops-settings [name=backups]').check()
 q('#ops-settings [name=monitor]').check()
 click('#ops-settings button');has('#tab-ops','Monitoring on');has('#tab-ops','devikrupaorganicfarm.netlify.app')
 has('#recoveryStatus','Current');has('#recoveryStatus','79 tables');has('#tab-ops','1 / 10')
 p.evaluate("state.now='2027-01-02T03:00:00Z'")
 click('[data-op=refresh]');has('#recoveryStatus','Overdue');has('#tab-ops','Outdated')
 has('#tab-ops','no recent successful run');has('#tab-ops','0 / 10')
 p.evaluate("state.now='2026-12-31T04:00:00Z';state.daily.scheduled=false")
 click('[data-op=refresh]');has('#recoveryStatus','Check schedule')
 p.evaluate("state.daily.scheduled=true")
 click('[data-op=refresh]');has('#recoveryStatus','Current');fits()
 with p.expect_download() as download:click('[data-op=snapshot]')
 file=download.value.path()
 q('#ops-file').set_input_files(file)
 has('#tab-ops .ops-message','Saved file verified')
 q('#ops-file').set_input_files({"name":"bad.json","mimeType":"application/json","buffer":file.read_bytes()+b' '})
 has('#tab-ops .ops-message','File differs')
 fits()
 click('[data-tab=reports]')
 click('#marginPanel [data-switch]')
 has('#marginPanel','Cost needed')
 click('#marginPanel summary');fits()
 q('#marginPanel [name=cost]').fill("24")
 click('#marginPanel [data-rate] button')
 has('#marginPanel','42')
 with p.expect_download() as download:click('#booksExcel')
 import zipfile
 with zipfile.ZipFile(download.value.path()) as book:
  assert b'Product margin' in book.read('xl/workbook.xml')
 p.set_viewport_size({'width':1280,'height':810});fits()
 click('[data-tab=ops]');has('#tab-ops','Website health');fits()
 go('account.html')
 assert not q('#tab-ops,#marginPanel,[data-tab=ops]').count()
 click('#siteIssue summary')
 q('#siteIssue select').select_option("totals");click('#siteIssue button');has('#siteIssue','Report received')
 assert p.evaluate('window.sent.find(e=>e.code==="totals")')=={'screen':'account','code':'totals'}
 assert p.evaluate("""async()=>{
  const moduleUrl=performance.getEntriesByType('resource').find(x=>new URL(x.name).pathname.endsWith('/health-client.js')).name;
  const {safeRead}=await import(moduleUrl);
  const old=window.fetch;
  try{
   let count=0;
   window.fetch=async()=>new Response('',{status:++count%2?503:200});
   const url="https://vtvephfhepofkqvvsjwz.supabase.co/rest/v1/";
   const attempts=[];
   for(const [path,method] of [['products','GET'],['products','POST'],['orders','GET'],['payments','POST'],['rpc/book_entry','POST']]){
    count=0;await safeRead(url+path,{method});attempts.push(count);
   }
   return attempts;
  }finally{window.fetch=old}
 }""")==[2,1,1,1,1]
 assert not errors,errors
 b.close()
server.shutdown()
print('PASS mobile and desktop health controls, incident updates, local file checks, margin workbook, issue privacy and read-only retries')

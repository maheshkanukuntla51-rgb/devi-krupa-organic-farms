"""Staff portals with local identity and route fixtures. No live users, push or location."""
from playwright.sync_api import sync_playwright
from pathlib import Path
from functools import partial
import os,http.server,threading
ROOT=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def handle(self):
  try: super().handle()
  except (BrokenPipeError,ConnectionResetError):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(ROOT/'dist')))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_address[1]}/'
stub=r"""
export const createClient=()=>{
 const role=localStorage.role||"owner",user={id:role,email:"demo@example.test"};
 let rules=JSON.parse(localStorage.settings||'null')||{revision:"1",topics:[],push:false,routes:false,gps:false,eta:false,reminders:false,escalate_min:10,low_units:3,repeat_min:5};
 const stops=Array.from({length:30},(_,i)=>({id:"stop"+(i+1),area:"Test Road",driver_id:"delivery",user_id:"test",status:i<27?"delivered":i===27?"not_delivered":"out_for_delivery",
  delivery_slot:"6:00 AM - 8:00 AM",delivery_date:"2026-01-02",delivery_address:"Test address",payment_status:"verified",total_amount:120,
  maps_url:"https://maps.google.com/?q="+(18.89+(29-i)/100)+",79.44"}));
 const due=stops.slice(-3).map(o=>({ref:o.id,area:o.area,day:o.delivery_date,slot:o.delivery_slot,state:o.status,attempt:'1',late_min:30,tick:3}));
 window.ops=[];
 return {auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
  from(k){
   const data=({user_roles:[{role}],settings:[{id:1,ordering_open:false,delivery_slots:[]}],dispatch_stops:stops})[k]||[];
   const o={async maybeSingle(){return {data:data[0]}},single(){return o.maybeSingle()},then(ok,fail){return Promise.resolve({data,count:data.length}).then(ok,fail)}};
   for(const m of ["select","order","limit","range","or","neq","not","in","eq","lte","gte","gt","is","match"])o[m]=()=>o;
   return o;
  },
  async rpc(k,a){
   if(k==="team_device"){
    window.deviceCalls.push(a);
    if(a.p_action==="test")window.probe="queued";
    return {data:window.probe};
   }
   if(k==="team_panel"){
    rules.public_key='fixture';
    if(a.p_action==='save'){
     rules={...a.p_data,revision:"2"};localStorage.settings=JSON.stringify(rules);return {data:{ok:true}};
    }
    if(a.p_action==='resolve'){due.shift();return {data:{ok:true}}}
    return {data:{role,rules,due:rules.reminders?due:[],events:[],today:'2026-01-03',stock:0,expiry:0}};
   }
   if(k==="route_share"){window.ops.push(a);return {data:[]}}
   return {data:[]};
  }
 };
}"""
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),headless=True,args=['--no-sandbox','--disable-gpu'])
 p=b.new_page(viewport={"width":390,"height":844},permissions=["geolocation"],geolocation={"latitude":18.89,"longitude":79.44,"accuracy":10},service_workers="block")
 p.set_default_timeout(7500)
 p.route("https://**/*",lambda r:r.abort())
 p.route("https://esm.sh/**",lambda r:r.fulfill(content_type='text/javascript',body=stub))
 errors=[]
 p.on("pageerror",lambda e:errors.append(str(e)))
 p.on("dialog",lambda d:d.accept("Called and rescheduled" if d.type=="prompt" else None))
 p.add_init_script("""(()=>{
  window.deviceCalls=[];window.probe='ready';
  Object.defineProperty(window,'Notification',{value:{permission:'granted'}});
  Object.defineProperty(window,'PushManager',{value:function(){}});
  Object.defineProperty(navigator.serviceWorker,'getRegistration',{value:async()=>({pushManager:{getSubscription:async()=>({endpoint:'https://example.test/self'})}})});
 })()""")
 q=p.locator
 def fits():
  assert p.evaluate("document.documentElement.scrollWidth<=window.innerWidth"),p.url
 p.goto(base+"owner.html?launch=owner#alerts")
 q(".team-settings").wait_for()
 assert not q('[name="reminders"]').is_checked()
 q('.team-devices summary').click()
 assert q('[data-test-push]').is_disabled()
 for k in ("order","reminders","gps","routes","eta","push"):
  q('.team-settings [name="'+k+'"]').check()
 q('[name="repeat_min"]').fill("8")
 q(".team-settings [type=submit]").click()
 p.wait_for_function('document.querySelectorAll("[data-stop]").length===3')
 assert p.evaluate("JSON.parse(localStorage.settings).topics.includes('delay')")
 assert q("#teamBanner").is_visible()
 p.evaluate("Notification.permission='denied'")
 q('.team-head [data-refresh]').click()
 q('.team-devices small').filter(has_text='Allow notifications').wait_for()
 assert q('[data-test-push]').is_disabled()
 assert not p.evaluate("deviceCalls.some(d=>d.p_action==='test')")
 p.evaluate("Notification.permission='granted'")
 q('.team-head [data-refresh]').click()
 q('[data-test-push]').click()
 q('[data-test-result]').filter(has_text="Test queued").wait_for()
 assert q('[data-test-push]').is_disabled()
 assert p.evaluate("deviceCalls.filter(d=>d.p_action==='test').map(d=>d.p_data)")==[{'endpoint':'https://example.test/self'}]
 p.evaluate("window.probe='accepted'")
 q('.team-head [data-refresh]').click()
 q('[data-test-result]').filter(has_text="accepted the test").wait_for()
 assert q('[data-test-push]').is_disabled()
 print('PASS per-device push control, paused, queued and provider acceptance states')
 fits()
 q("[data-resolve]").click()
 p.wait_for_function('document.querySelectorAll("[data-stop]").length===2')
 p.set_viewport_size({"width":1280,"height":860});fits()
 p.evaluate("localStorage.role='delivery'")
 p.set_viewport_size({"width":360,"height":780})
 p.goto(base+"delivery.html?launch=delivery#reminders")
 q(".team-plan li").first.wait_for()
 assert q(".team-plan li").count()==2
 assert q("[data-stop]").count()==3
 assert not q("[data-resolve],.team-settings").count()
 q('.team-devices summary').click()
 q('[data-test-push]').click()
 q('[data-test-result]').filter(has_text="Test queued").wait_for()
 fits()
 assert not p.evaluate("window.ops.length")
 q("[data-share]").click()
 p.wait_for_function('window.ops.some(x=>x.p_action==="point")')
 assert p.evaluate("window.ops.find(x=>x.p_action==='point').p_data.estimates.stop30===1")
 assert 'stop30' in q(".team-plan li").first.inner_text()
 q("[data-share]").click()
 p.wait_for_function('window.ops.some(x=>x.p_action==="stop")')
 fits()
 q('form[data-delivery="stop29"] [name="reason"]').evaluate("e=>e.value='Draft for dispatch'")
 q("[data-stop]").first.click()
 assert q('form[data-delivery="stop29"] [name="reason"]').input_value()=="Draft for dispatch"
 q('form[data-delivery="stop29"] [name="reason"]').evaluate("e=>e.value=''")
 q("[data-stop]").first.click()
 assert q("#deliverySearch").input_value()=="stop28"
 assert q(".delivery-card").count()==1
 assert not errors,errors
 print("Owner and delivery alerts passed on phone and desktop widths. Driver consent, nearest stop, ETA and stop sharing passed.")
 b.close()
server.shutdown()

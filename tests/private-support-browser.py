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

 const config=()=>JSON.parse(localStorage.cfg||'{"complaints":false,"feedback":false,"revision":"s0"}');
 const settings={id:1,ordering_open:false,registration_open:true,support_revision:config().revision,complaints_enabled:config().complaints,feedback_enabled:config().feedback,delivery_fee:5,delivery_slots:["6:00 AM - 9:00 AM"],delivery_slot_minutes:60};
 const tickets=()=>JSON.parse(localStorage.fixtures||'[]');
 const order={id:"22222222-0000-4000-8000-000000000009",delivery_date:"2026-12-27"};
 const profile={id:user.id,first_name:"Sample",last_name:"Customer",phone:"9000000000",address:"Test address",area:"Mancherial",pin_code:"504208"};
 const product={name_en:"Green Cardamom (Elaichi)",name_te:"యాలకులు",id:"a",category_id:9,active:true,availability:true};
 return {auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
 from(table){
  const data=({settings:[settings],user_roles:[{user_id:user.id,role}],products:[product],profiles:[profile]})[table]||[];
  const o={data,error:null,count:0,eq(k,v){o.data=o.data.filter(r=>r[k]===v);return o},maybeSingle(){o.data=o.data[0]||null;return o},single(){return o.maybeSingle()}};
  for(const k of ["select","order","limit","range","or","neq","not","in","lte","gte","gt","is","match"])o[k]=()=>o;
  return o;
 },async rpc(name,a){
  const ok=data=>({data,error:null});

  const cfg=config(),all=tickets();
  if(name==="owner_support_settings"){
   if(role!=="owner"||a.p_revision!==cfg.revision)throw Error("Invalid support settings");
   localStorage.cfg=JSON.stringify({revision:crypto.randomUUID(),complaints:a.p_complaints,feedback:a.p_feedback});return ok(null);
  }
  if(name==="support_queue"){
   const counts={total:0,open:0,progress:0,waiting:0,resolved:0};
   const rows=all.filter(r=>(a.p_kind==="all"||a.p_kind===r.kind)&&(a.p_topic==="all"||a.p_topic===r.topic)&&(!a.p_ref||a.p_ref===String(r.ref)));
   for(const r of rows){counts[r.state]++;counts.total++;}
   return ok({...cfg,counts,items:rows.filter(r=>a.p_state==="all"||a.p_state===r.state).slice(a.p_offset,a.p_offset+10),orders:[order],changes:[],has_history:!!all.length});
  }
  if(name==="support_thread")return ok(all.find(r=>r.id===a.p_ticket));
  if(name==="support_post"){
   if(!a.p_key||a.p_owner!==(role==="owner"))throw Error("Incorrect role or missing request key");
   let row=all.find(r=>r.id===a.p_ticket);
   if(a.p_action==="new"){
    row={...a.p_details,id:crypto.randomUUID(),ref:all.length+1,messages:[]};
    all.unshift(row);
   }else if(row.revision!==a.p_revision)return {error:{message:"This conversation changed."}};
   row.revision=crypto.randomUUID();
   row.state=a.p_owner?a.p_action:"open";row.updated_at=new Date().toISOString();
   row.messages.unshift({id:row.messages.length+1,from_owner:a.p_owner,action:a.p_action,body:a.p_body,sent_at:row.updated_at});
   localStorage.fixtures=JSON.stringify(all);
   if(a.p_owner)localStorage.lastNotice=row.id;
   return ok(row.id);
  }
  if(name==="customer_inbox"){
   const n=localStorage.lastNotice;
   return ok(n?{items:[{id:"notice",kind:"support_ticket",related_id:n,message:"Ticket updated",created_at:new Date().toISOString()}],total:1,unread:1}:{items:[],total:0,unread:0});
  }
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
  go('owner.html#support')
  locate('#allowComplaints').wait_for()
  assert not locate('#allowComplaints').is_checked() and not locate('#allowFeedback').is_checked()
  locate('#allowComplaints').check();locate('#allowFeedback').check()
  click('#supportSettings button')
  has('#supportNotice','settings saved')
  fits()
  go('index.html#account')
  click('#supportLink')
  locate('#newComplaint').wait_for()
  fits()
  assert not locate('#ticketFilters').count()
  click('#newComplaint')
  locate('#caseTopic').select_option('delivery')
  locate('#caseOrder').select_option(index=1)
  locate('#caseSubject').fill('Late <b>delivery</b>')
  locate('#caseBody').fill('Please check <img src=x> my delivery. '+('word'*46))
  click('#caseSend')
  has('#supportNotice','Message sent')
  has('#supportView','Late <b>delivery</b>')
  assert not locate('#supportView h3 b,#supportView img').count()
  assert not locate('#caseAction').count()
  fits()
  click('#caseBack')
  click('#newFeedback')
  locate('#caseTopic').select_option('website')
  locate('#caseRating').select_option("4")
  locate('#caseSubject').fill('Suggestion')
  locate('#caseBody').fill('తెలుగు వివరాలు')
  click('#caseSend')
  has('#supportNotice','Message sent')
  has('#supportView','★ 4/5')
  go('owner.html#support')
  has('#supportBadge','2')
  locate('#ticketFilters [name=p_kind]').select_option('complaint')
  click('#ticketFilters button[type=submit],#ticketFilters button:not([type])')
  has('.case-list','Late <b>delivery</b>')
  assert locate('[data-ticket]').count()==1
  click('[data-ticket]')
  has('#supportView','Order #22222222')
  fits()
  locate('#caseAction').select_option('waiting')
  locate('#caseBody').fill('Has the parcel arrived?')
  click('#caseSend')
  has('#supportView','Has the parcel arrived?')
  has('#supportBadge','1')
  click('#caseBack')
  click('.case-settings>summary')
  locate('#allowComplaints').uncheck();locate('#allowFeedback').uncheck()
  click('#supportSettings button')
  has('#supportNotice','settings saved')
  go('account.html#updates')
  click('#inboxItems a[href^="#support-"]')
  has('#supportView','Has the parcel arrived?')
  locate('#caseBody').fill('Yes, it arrived.')
  click('#caseSend')
  has('#supportView','Awaiting farm reply')
  click('#caseBack')
  has('#supportView','New tickets are paused')
  assert not locate('#newComplaint,#newFeedback').count()
  page.set_viewport_size({"width":1280,"height":850})
  go('owner.html#support')
  locate('#ticketFilters input').fill("1")
  click('#ticketFilters button:not([type])')
  has('.case-list','Late <b>delivery</b>')
  click('[data-ticket]')
  has('#supportView','Yes, it arrived.')
  locate('#caseAction').select_option('resolved')
  locate('#caseBody').fill('Thank you for confirming delivery.')
  click('#caseSend')
  has('#supportNotice','Resolution sent')
  assert not locate('#caseBody').count()
  fits()
  page.evaluate("localStorage.dko_language='te'")
  go('account.html#support')
  click('[data-ticket]:has-text("Late")')
  has('#caseSend','మళ్లీ తెరిచి')
  locate('#caseBody').fill('ఒక వస్తువు రాలేదు.')
  click('#caseSend')
  has('#supportView','ఒక వస్తువు రాలేదు.')
  assert page.evaluate("JSON.parse(localStorage.fixtures).find(t=>t.ref===1).state")== 'open'
  fits()
  assert not errors,errors
  print("PASS mobile and desktop intake, rating, linked order, owner filters, escaped messages, private inbox link, resolution, Telugu reopening while paused")
 finally:
  if errors:print(errors)
  browser.close()
server.shutdown()

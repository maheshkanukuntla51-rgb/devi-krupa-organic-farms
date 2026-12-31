"""Offline production build and installed Supabase SDK. Every network request is intercepted."""
import os, subprocess, time, mimetypes, base64, json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
dist=root/'dist'
policy=(dist/'_headers').read_text().splitlines()[1].split(': ',1)[1]
module=Path(subprocess.check_output(['node','-p',"require.resolve('@supabase/supabase-js')"],cwd=root,text=True).strip())
sdk=(module.parents[1]/'umd/supabase.js').read_text()+'\nexport const createClient=self.supabase.createClient;'
base='https://devikrupaorganicfarm.netlify.app'
owner=base+'/owner.html?launch=owner#security'
uid='00000000-0000-4000-8000-000000000007'
user=dict(id=uid,email='owner@example.test',email_confirmed_at='2026-12-30T00:00:00Z',user_metadata={},factors=[])
level='aal1'
def encoded(value):return base64.urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip('=')
def session():
 token=encoded({'alg':'HS256','typ':'JWT'})+'.'+encoded({'exp':int(time.time())+3600,'sub':uid,'aal':level})+'.bW9jaw'
 return {'access_token':token,'refresh_token':'fixture','expires_in':3600,'token_type':'bearer','user':user}
events=[]
def handle(route):
 global level
 req=route.request
 url=urlsplit(req.url)
 headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':req.headers.get('access-control-request-headers','*'),'Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS'}
 if req.method=='OPTIONS':return route.fulfill(status=204,headers=headers)
 if url.hostname=='esm.sh':return route.fulfill(content_type='application/javascript',body=sdk,headers=headers)
 if url.hostname=='vtvephfhepofkqvvsjwz.supabase.co':
  def send(payload,status=200):return route.fulfill(status=status,headers=headers,json=payload)
  if url.path.startswith('/auth/v1/'):
   part=url.path.split('/')[-1]
   if part=='user':
    if req.method=='PUT':events.append('password')
    return send(user)
   if part=='token':return send(session())
   if part=='factors':
    events.append('enroll')
    f=dict(id='factor-'+str(len(events)),status='unverified',factor_type='totp',friendly_name=req.post_data_json['friendly_name'])
    user['factors'].append(f)
    return send(dict(id=f['id'],type='totp',totp={'secret':'SYNTHETICKEYONLY','qr_code':'<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="green"/></svg>'}))
   if req.method=='DELETE':
    f=next(f for f in user['factors'] if f['id']==part)
    assert f['status']=='unverified'
    user['factors'].remove(f);events.append('cancel')
    return send({'id':part})
   if part=='challenge':return send({'id':'fixture-challenge','type':'totp'})
   if part=='verify':
    if req.post_data_json['code']!='123456':return send({'msg':'Invalid code'},422)
    events.append('verified')
    for f in user['factors']:
     if f['id']==url.path.split('/')[-2]:f['status']='verified'
    level='aal2'
    return send(session())
   return send({})
  if url.path.endswith('/user_roles'):return send([{'role':'owner'}])
  if url.path.endswith('/settings'):return send({'id':1,'registration_open':True,'ordering_open':False})
  return send([])
 f=dist/url.path.lstrip('/')
 if url.hostname!=urlsplit(base).hostname or not f.is_file() or not f.resolve().is_relative_to(dist):return route.abort()
 return route.fulfill(content_type=mimetypes.guess_type(f.name)[0] or 'application/octet-stream',body=f.read_bytes(),headers={'Content-Security-Policy':policy} if f.suffix=='.html' else {})
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--no-sandbox','--disable-gpu'])
 def new(width=390):
  c=b.new_context(viewport={'width':width,'height':850},service_workers='block')
  c.route('**/*',handle)
  p=c.new_page();p.set_default_timeout(14000)
  return p
 def signin(p):
  p.goto(owner,wait_until='domcontentloaded')
  p.fill('#loading input[name=email]',user['email']);p.fill('#loading input[name=password]','fixture-only')
  p.click('#loading form button')
 def verify(p,root,code):
  p.fill(root+' input[autocomplete=one-time-code]',code)
  p.click(root+' button[type=submit]')
 p=new()
 signin(p)
 p.wait_for_selector('#dashboard')
 assert events==[]
 p.get_by_text('Set up authenticator',exact=True).click()
 p.wait_for_selector('#security img')
 assert p.locator('#security img').evaluate('img=>img.naturalWidth>0')
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 assert p.evaluate("!JSON.stringify([localStorage,sessionStorage,location.href]).includes('SYNTHETICKEYONLY')")
 p.get_by_text('Cancel setup',exact=True).click()
 p.get_by_text('Set up authenticator',exact=True).wait_for()
 assert events==['enroll','cancel'] and not p.locator('#security img').count()
 p.get_by_text('Set up authenticator',exact=True).click()
 verify(p,'#security','111111')
 p.get_by_text('Code not verified',exact=False).wait_for()
 assert level=='aal1'
 verify(p,'#security','123456')
 p.get_by_text('Add backup authenticator',exact=True).wait_for()
 assert not p.locator('#security img').count()
 print('PASS owner setup with SDK, no automatic enrollment, small screen, cancellation, incorrect code, verification and cleared secret',flush=True)
 p.get_by_text('Add backup authenticator',exact=True).click()
 verify(p,'#security','123456')
 p.get_by_text('You can use either',exact=False).wait_for()
 assert len(user['factors'])==2
 p.context.close();level='aal1'
 p=new(1300);signin(p)
 p.wait_for_selector('#loading select')
 assert not p.is_visible('#dashboard')
 p.select_option('#loading select','1')
 verify(p,'#loading','111111');p.get_by_text('Code not verified',exact=False).wait_for()
 assert not p.is_visible('#dashboard')
 verify(p,'#loading','123456')
 p.wait_for_selector('#dashboard')
 assert p.url==owner
 print('PASS two registered factors, challenge required before dashboard, failed code blocked, backup accepted',flush=True)
 p.context.close();level='aal1'
 p=new()
 p.goto(base+'/account.html#access_token='+session()['access_token']+'&refresh_token=fixture&expires_in=3600&token_type=bearer&type=recovery',wait_until='domcontentloaded')
 p.wait_for_selector('#accountChallenge input')
 assert not p.is_visible('#signedIn') and not p.is_visible('#resetPassword')
 verify(p,'#accountChallenge','123456')
 p.wait_for_selector('#resetPassword')
 assert 'password' not in events
 print('PASS recovery code gate before password update',flush=True)
 b.close()

"""Offline Chromium test. Install @supabase/supabase-js@2.57.0 and Python Playwright."""
from pathlib import Path
import os, subprocess, tempfile, mimetypes, json, time, base64
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
base='https://devikrupaorganicfarm.netlify.app'
account=base+'/account.html'
module=Path(subprocess.check_output(['node','-p',"require.resolve('@supabase/supabase-js')"],cwd=root,text=True).strip())
sdk=(module.parents[1]/'umd/supabase.js').read_text()+'\nexport const createClient=self.supabase.createClient;'
user={'id':'00000000-0000-4000-8000-000000000001','email':'visitor@example.test','email_confirmed_at':'2026-12-30T00:00:00Z','user_metadata':{}}
def encode(obj):
 return base64.urlsafe_b64encode(json.dumps(obj).encode()).decode().rstrip('=')
token=encode({'alg':'HS256','typ':'JWT'})+'.'+encode({'exp':int(time.time())+3600,'sub':user['id']})+'.bW9jaw'
fragment='#access_token='+token+'&refresh_token=fixture&expires_in=3600&token_type=bearer&type='
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
 out=Path(tmp)
 subprocess.run(['node','-e',"require('./scripts/build-store.cjs').build({URL:process.argv[1],CONTEXT:'production'},process.argv[2])",base,tmp],cwd=root,check=True)
 policy=(out/'_headers').read_text().splitlines()[1].split(': ',1)[1]
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--no-sandbox','--disable-gpu'])
 errors=[];requests=[];scenario={}
 def serve(r):
  url=urlsplit(r.request.url)
  cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,PUT,OPTIONS'}
  if url.hostname=='esm.sh':
   return r.fulfill(content_type='application/javascript',body=sdk,headers=cors)
  if url.hostname=='vtvephfhepofkqvvsjwz.supabase.co':
   if r.request.method=='OPTIONS':
    return r.fulfill(status=204,headers={**cors,'Access-Control-Allow-Headers':r.request.headers.get('access-control-request-headers','*')})
   def send(value,code=200):return r.fulfill(status=code,json=value,headers=cors)
   if url.path.startswith('/auth/v1/'):
    name=url.path.split('/')[-1];requests.append((name,parse_qs(url.query)))
    if name in ('signup','recover','resend'):
     if scenario.get('limited'):return send({'error_code':'over_email_send_rate_limit','msg':'rate limit'},429)
     return send({**user,'email_confirmed_at':None,'identities':[{}]} if name=='signup' else {})
    if name=='token':
     if scenario.get('pending'):return send({'error_code':'email_not_confirmed','msg':'Email not confirmed'},400)
     return send({'access_token':token,'refresh_token':'fixture','token_type':'bearer','expires_in':3600,'user':user})
    if name=='user':
     if r.request.method=='PUT':
      scenario.setdefault('updates',[]).append(r.request.post_data_json.get('password'))
      if scenario.get('reused'):return send({'error_code':'same_password','msg':'Choose a different password'},422)
     return send(user)
    return send({})
   if url.path.endswith('/settings'):return send({'registration_open':True,'ordering_open':False})
   if scenario.get('registration'):
    if url.path.endswith('/profiles') and r.request.method=='POST':
     scenario['profile']=r.request.post_data_json
     return send([])
    if url.path.endswith('/variants'):
     return send([{'id':'00000000-0000-4000-8000-000000000011','product_id':'demo','size':'1 L','price':50,'available':True}])
    if url.path.endswith('/products'):
     return send([{'id':'demo','name_en':'Cow Milk','name_te':'','active':True,'availability':False}])
    if url.path.endswith('/rpc/save_prelaunch_registration'):
     scenario.setdefault('saved',[]).append(r.request.post_data_json)
     return send('00000000-0000-4000-8000-000000000101')
    if url.path.endswith('/rpc/delivery_check'):return send('covered')
    if '/storage/' in url.path:raise AssertionError('Registration must not request uploads')
   if url.path.endswith('/profiles'):return send([user])
   return send([])
  f=out/(url.path.lstrip('/') or 'index.html')
  if url.hostname!=urlsplit(base).hostname or not f.is_file() or not f.resolve().is_relative_to(out):return r.abort()
  return r.fulfill(body=f.read_bytes(),content_type=mimetypes.guess_type(f.name)[0] or 'application/octet-stream',headers={'Content-Security-Policy':policy} if f.suffix=='.html' else {})
 def page(url=account,ctx=None,width=360):
  c=ctx or b.new_context(service_workers='block',viewport={'width':width,'height':825})
  p=c.new_page();p.route('**/*',serve);p.set_default_timeout(6000)
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(url,wait_until='domcontentloaded')
  return p
 def signup(p):
  for key,v in [('email',user['email']),('first_name','New'),('last_name','Visitor'),('password','fixture-only')]:
   p.fill('#signup [name='+key+']',v)
  p.click('#signup button')
 def notice(p,part):
  p.locator('#message').filter(has_text=part).wait_for()
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 p=page();signup(p);p.wait_for_selector('#checkLink')
 assert requests[-1]==('signup',{'redirect_to':[account]})
 p.click('#checkLink');notice(p,'Sign in below')
 assert p.input_value('#login [name=email]')==user['email']
 p.fill('#login [name=password]','fixture-only')
 scenario['pending']=True;p.click('#login button');notice(p,'still needs verification')
 p.click('#resendConfirmation button');notice(p,'recently')
 assert not any(n=='resend' for n,_ in requests)
 scenario.clear();p.click('#login button');notice(p,'Continue to registration')
 assert not p.is_visible('#verifyPending')
 assert p.locator('#savedInterest a').get_attribute('href')=='register.html'
 scenario['registration']=True
 p.click('#savedInterest a')
 p.wait_for_selector('#interestList summary')
 assert p.locator('#maps').evaluate('e=>e.required') and not p.locator('input[type=file]').count()
 for field,val in [('firstName','Test'),('lastName','Visitor'),('phone','9000000000'),('address','Test lane 1'),('area','Test locality'),('pin','504208')]:
  p.fill('#'+field,val)
 p.click('#interestList summary')
 p.fill('[data-variant]','2');p.select_option('#planPreference','trial_7')
 p.click('#submit')
 assert p.locator('#maps').evaluate('e=>e.validity.valueMissing')
 p.fill('#maps','https://example.invalid/')
 p.click('#submit');notice(p,'valid Google Maps')
 assert 'profile' not in scenario and 'saved' not in scenario
 link='https://maps.google.com/?q=18.871000,79.444000'
 p.fill('#maps',link);p.click('#submit');notice(p,'Registration saved')
 assert scenario['profile']['maps_url']==link and len(scenario['saved'])==1
 payload=scenario['saved'][0]
 assert payload['p_document_path'] is None and payload['p_location_path'] is None
 assert payload['p_maps_url']==link and payload['p_plan_preference']=='trial_7'
 assert payload['p_items']==[{'variant_id':'00000000-0000-4000-8000-000000000011','quantity':2,'preferred_date':None}]
 assert p.is_visible('#registeredBefore')
 scenario.clear()
 print('PASS signed-in browser registration, mandatory Maps link, no files, trial preference and quantity')
 p.context.close()
 p=page();signup(p);p.wait_for_selector('#checkLink')
 other=page(base+'/'+fragment+'signup',p.context)
 notice(other,'Continue to registration')
 assert other.url.rstrip('#')==account
 p.click('#checkLink');notice(p,'Continue to registration')
 p.context.close()
 for start in [account,base+'/']:
  for sep in ('?','#'):
   before=len(requests)
   p=page(start+sep+'error=access_denied&error_code=otp_expired&error_description=PRIVATE&next=checkout.html')
   notice(p,'already been used')
   assert p.url==account and 'PRIVATE' not in p.inner_text('body')
   assert not p.is_visible('#resendConfirmation') and not p.is_visible('#signedIn')
   for label,form in [('Go to sign in','login'),('New verification link','resendConfirmation'),('New password reset link','passwordRecoveryRequest')]:
    p.locator('#message button').filter(has_text=label).click()
    assert p.locator('#'+form+' [name=email]').evaluate('e=>e===document.activeElement')
   assert not any(n in ['recover','resend','signup'] for n,_ in requests[before:])
   p.context.close()
 p=page(base+'/?error=access_denied&error_description=PRIVATE&redirect_to=https://example.invalid')
 notice(p,'couldn’t be opened')
 assert p.url==account and 'PRIVATE' not in p.inner_text('body')
 p.context.close()
 print('PASS expired and invalid callbacks at home or account, private errors removed, no messages sent automatically')
 p=page(base+'/'+fragment+'recovery')
 p.wait_for_selector('#resetPassword')
 p.fill('#setNewPassword [name=password]','fixture-abandoned')
 p.click('#cancelReset');notice(p,'Signed out here')
 assert ('logout',{'scope':['local']}) in requests
 assert 'updates' not in scenario and not p.input_value('#setNewPassword [name=password]')
 assert p.is_visible('#anonymous') and not p.is_visible('#resetPassword')
 p.context.close()
 print('PASS recovery through home, cancellation and current-browser sign-out without updating credentials')
 p=page(account+fragment+'recovery',width=1280)
 p.wait_for_selector('#resetPassword')
 assert not p.is_visible('#anonymous') and not p.is_visible('#signedIn')
 assert 'access_token' not in p.url and 'refresh_token' not in p.url
 p.fill('#setNewPassword [name=password]','fixture-new')
 p.fill('#setNewPassword [name=confirm_password]','fixture-wrong')
 p.click('#setNewPassword [type=submit]');notice(p,'matching passwords')
 assert 'updates' not in scenario
 p.fill('#setNewPassword [name=confirm_password]','fixture-new')
 scenario['reused']=True
 p.click('#setNewPassword [type=submit]');notice(p,'different password')
 assert p.is_visible('#resetPassword') and not p.is_visible('#signedIn')
 scenario['reused']=False
 p.click('#setNewPassword [type=submit]');p.wait_for_selector('#signedIn')
 assert scenario['updates']==['fixture-new','fixture-new']
 assert not p.is_visible('#resetPassword') and not p.input_value('#setNewPassword [name=password]')
 print('PASS simulated recovery, mismatched passwords, provider rejection, successful update and cleared form')
 scenario.clear()
 p.context.close()
 for form,name in [('resendConfirmation','resend'),('passwordRecoveryRequest','recover')]:
  p=page()
  p.locator('#'+form).evaluate('el=>el.closest("details").open=true')
  p.fill('#'+form+' [name=email]',user['email']);p.click('#'+form+' button')
  p.wait_for_selector('#message')
  assert requests[-1]==(name,{'redirect_to':[account]})
  p.context.close()
 scenario['limited']=True
 p=page(account+'#passwordRecoveryRequest')
 p.fill('#passwordRecoveryRequest [name=email]',user['email']);p.click('#passwordRecoveryRequest button')
 notice(p,'Password reset emails have reached')
 total=len(requests)
 p.click('#passwordRecoveryRequest button');notice(p,'recently')
 assert len(requests)==total
 p.context.close()
 p=page();signup(p);notice(p,'current service limit')
 assert not p.is_visible('#verifyPending')
 assert not errors,errors
 b.close()
print('PASS signup, recovery, trusted redirects, used links, same and separate tabs, unconfirmed sign-in, cooldown and rate limit')

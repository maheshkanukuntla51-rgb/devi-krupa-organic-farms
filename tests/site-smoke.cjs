// No network, browser, credentials or test customer accounts required.
// Run: node tests/site-smoke.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root,p),'utf8');
// Two customer install URLs are generated at build time. Check the actual static fallbacks.
const output=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'farm-smoke-'));
process.on('exit',()=>fs.rmSync(output,{recursive:true,force:true}));
require('../scripts/build-store.cjs').build({},output);
const pages = ['invoice.html','index.html','area.html','account.html','register.html','owner.html','delivery.html','checkout.html','payment.html'];
const modules = ['bank-review.js','owner-plan-review.js','owner-opening-stock.js','owner-pack-review.js','owner-highlight.js','service-ui.js','service-owner.js','owner-compliance.js','service-account.js','service-studio.js','service-tax.js','farm-brand.js','health-client.js','owner-ops.js','product-margin.js','care.js','care-policy.js','team-desk.js','route-plan.js','customer-eta.js','owner-home.js','shop-layout.js','groceries.js','owner-farm.js','farm-planning.js','batch.js','owner-purchases.js','owner-suppliers.js','extra-milk.js','bottles.js','owner-bottles.js','family.js','owner-family.js','whatsapp.js','language.js','telugu.js','billing.js','bill-history.js','invoice-app.js','accounting.js','owner-books.js','workbook.js','support.js','customer-inbox.js','dispatch.js','owner-dispatch.js','delivery-photo.js','area-map.js','area-app.js','area-desk.js','farm-core.js','pwa.js','staff-access.js','farm-art.js','farm-menu.js','reference-photos.js','hd-photos.js','logo-live.js','catalog-live.js','combo-shop.js','owner-combos.js','owner-reviews.js','customer-reviews.js','product-reviews.js','daily-video.js','owner-app.js','owner-charges.js','owner-documents.js','document-rules.js','fssai-public.js','owner-controls.js','owner-rewards.js','owner-advanced-rewards.js','customer-rewards.js','occasion-gifts.js','offer-display.js','reward-wheel.js','owner-delivery.js','owner-staff.js','delivery-app.js','village-photos.js','owner-payments.js','checkout-app.js','payment-app.js','store-host.js','owner-launch.js','plan-billing.js'];
let assertions = 0;
function test(name, fn) {
  try { fn(); assertions++; console.log('PASS',name); }
  catch(e) { console.error('FAIL',name,'\n',e.stack||e); process.exitCode = 1; }
}
function checkModule(name,code) {
  const p=spawnSync(process.execPath,['--input-type=module','--check'],{
    input:code,encoding:'utf8',maxBuffer:1024*1024
  });
  assert.equal(p.status,0, name+': '+p.stderr);
}
test("Owner farm records stay separate from the public batch lookup",()=>{
 assert.match(read("owner.html"),/data-tab="farm"/);
 assert.match(read("owner-app.js"),/b.dataset.tab==="farm"\)await refreshFarm/);
 for(const file of [...pages.filter(n=>n!=="owner.html"),"batch.html","batch.js"]){
  assert.doesNotMatch(read(file),/owner-farm|farm_change|manage_wastage|waste_log|expiry_overview|packaging_moves/);
 }
 assert.match(read("batch.js"),/rpc\("read_farm_label"/);
 assert.doesNotMatch(read("batch.js"),/innerHTML/);
 assert.match(read("assets/vendor/qrcode-generator-2.0.4.js"),/export default qrcode/);
});
test("Purchase receipts are accessible only in the owner portal",()=>{
  assert.match(read("owner.html"),/data-tab="purchases"/);
  assert.match(read("owner-app.js"),/b.dataset.tab==="purchases"\)await refreshPurchases/);
  for(const page of pages.filter(p=>p!=="owner.html")){
    assert.doesNotMatch(read(page),/owner-purchases|data-tab="purchases"|purchase_receipts|purchase_lines|manage_purchase/);
  }
});
test('Supplier register loads only on the private Owner Desk',()=>{
  assert.match(read('owner.html'),/data-tab="suppliers"/);
  assert.match(read('owner-app.js'),/requireRole\("owner"\)/);
  assert.match(read('owner-app.js'),/b.dataset.tab==="suppliers"\)await refreshSuppliers/);
  for(const page of pages.filter(p=>p!=='owner.html')){
    assert.doesNotMatch(read(page),/owner-suppliers|data-tab="suppliers"|supplier_payables|supplier_entries|manage_supplier/);
  }
});
for(const p of pages){
  test(p+' exists and is responsive',()=>{
    const html=read(p);
    // Inline JavaScript can contain dynamic HTML strings with interpolated hrefs.
    // Validate links only in actual markup, not script or style source.
    const markup=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'');
    assert.match(html,/<meta name="viewport"/);
    assert.match(html,/<!doctype html>/i);
    assert.match(html,/<\/html>/i);
    const ids=[...markup.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(new Set(ids).size,ids.length,'duplicate HTML IDs');
    for(const m of markup.matchAll(/\b(?:src|href)="([^"]+)"/g)){
      const raw=m[1];
      if(/^(?:https?:|mailto:|tel:|#|data:|javascript:)/i.test(raw))continue;
      const target=raw.split(/[?#]/)[0];
      if(target && !target.startsWith('/')){
        const destination=path.join(["./farm-app.webmanifest","./apple-touch-icon.png"].includes(target)?output:root,target);
        if(!fs.existsSync(destination)){
          assert.fail('broken relative resource link: '+raw);
        }
      }
    }
  });
}
for(const m of modules)test(m+' parses as JavaScript module',()=>checkModule(m,read(m)));
for(const p of pages)test(p+' inline scripts parse',()=>{
  const html=read(p);
  let n=0;
  for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
    if(match[1].includes('src='))continue;
    if(!match[2].trim())continue;
    if(match[1].includes('type="importmap"')){
      const map=JSON.parse(match[2]);
      assert.match(map.imports['./farm-core.js'],/^\.\/farm-core\.js\?v=[a-z0-9]+$/);
      continue;
    }
    checkModule(p+' inline script '+(++n),match[2]);
  }
});
test('farm video lives in the right-hand homepage hero',()=>{
  const html=read('index.html');
  const hero=html.match(/<section class="hero" id="home">([\s\S]*?)<\/section>/)?.[1];
  assert.ok(hero,'hero section missing');
  assert.match(hero,/class="hero-copy"/);
  assert.match(hero,/id="dailyVideoPlayer"/);
  assert.match(hero,/id="dailyVideoSection"/);
  assert.match(html,/\.hero-inner\{display:grid;/);
  assert.match(html,/@media\(max-width:980px\)/);
});
test('video owner controls and publisher agree',()=>{
  const html=read('owner.html'),script=read('owner-app.js'),player=read('daily-video.js');
  for(const id of ['dailyVideoForm','dailyVideoFile','dailyVideoUrl','dailyVideoEnabled','saveDailyVideo','removeDailyVideo'])
    assert.ok(html.includes('id="'+id+'"'),id+' missing');
  assert.match(script,/saveDailyVideo/);
  assert.match(script,/removeDailyVideo/);
  assert.match(player,/muted=true/);
  assert.match(player,/loop=true/);
});

test('village illustrations render for all 15 product categories',()=>{
  const names=['Cow Milk','Buffalo Milk','Ghee','Paneer','Curd','Honey','Natural & Cold-Pressed Oils','Fresh Vegetables','Powders','Dals & Pulses','Pickles','Eggs','Fish','Country Chicken','Mutton'];
  const moduleUrl='data:text/javascript;base64,'+Buffer.from(read('farm-art.js')).toString('base64');
  const script='import {villageArt} from '+JSON.stringify(moduleUrl)+';\n'+
    'const names='+JSON.stringify(names)+';\n'+
    'const a=names.map(n=>villageArt(n));\n'+
    'if (a.length!==15||new Set(a).size!==15) throw Error("Missing or duplicate category illustrations");\n'+
    'for(let i=0;i<a.length;i++){ if(!a[i].startsWith("data:image/svg+xml"))throw Error(names[i]+" has no SVG");'+
    'const svg=decodeURIComponent(a[i].split(",").slice(1).join(","));'+
    'if(!svg.includes("<svg")||!svg.includes("</svg>")||!svg.includes("xmlns="))throw Error("Invalid artwork: "+names[i]);}\n';
  checkModule('village illustration module',script);
  const result=spawnSync(process.execPath,['--input-type=module','-e',script],{encoding:'utf8',maxBuffer:1024*1024});
  assert.equal(result.status,0,result.stderr);
  assert.match(read('catalog-live.js'),/villageArt\(p.name_en\)/);
  assert.match(read("catalog-live.js"),/getMenuGroups\(catalog.products\)/);
});

test('all 60 screenshot-reference product pictures are available',()=>{
 const source=read('reference-photos.js');
 const moduleUrl='data:text/javascript;base64,'+Buffer.from(source).toString('base64');
 const check='import {referencePhoto,referencePhotoCount} from '+JSON.stringify(moduleUrl)+';\n'+
  'if(referencePhotoCount!==60)throw Error("Expected 60 reference pictures, got "+referencePhotoCount);\n'+
  'const a=referencePhoto("Cow Milk"),b=referencePhoto("Spinach"),c=referencePhoto("Garam Masala"),d=referencePhoto("Eggs");\n'+
  'if(a.sheet!==5||b.sheet!==5||c.sheet!==8||d.sheet!==9)throw Error("Wrong screenshot sheet mapping");\n';
 const result=spawnSync(process.execPath,['--input-type=module','-e',check],{encoding:'utf8',maxBuffer:1024*1024});
 assert.equal(result.status,0,result.stderr);
 for(let i=5;i<=9;i++){
  const f=fs.readFileSync(path.join(root,'assets','reference-products-'+i+'-hd.webp'));
  assert.ok(f.length>50000,'product picture sheet is too compressed for a clear catalogue '+i);
  assert.equal(f.toString('ascii',0,4),'RIFF','invalid image RIFF header');
  assert.equal(f.toString('ascii',8,12),'WEBP','invalid WebP image');
 }
 assert.match(read('index.html'),/background-size:400% 300%/);
 assert.ok(read('reference-photos.js').includes('-hd.webp'));
 const enhanced=fs.readFileSync(path.join(root,'assets','hd-milk-dairy-oils.webp'));
 assert.ok(enhanced.length>100000,'Missing newly made high-resolution illustrative image sheet');
 const source2=read('hd-photos.js');
 const url='data:text/javascript;base64,'+Buffer.from(source2).toString('base64');
 const test='import {hdPhoto,hdPhotoCount} from '+JSON.stringify(url)+'; if(hdPhotoCount!==9||!hdPhoto("Cow Milk")||!hdPhoto("Spinach")||hdPhoto("Cucumber")) throw Error("Wrong HD photo mapping")';
 const output=spawnSync(process.execPath,['--input-type=module','-e',test],{encoding:'utf8'});
 assert.equal(output.status,0,output.stderr);
 assert.match(read('index.html'),/background-size:300% 300%/);
});

test('all 82 village-style product photos are standalone distinct WebP files',()=>{
 const source=read('village-photos.js');
 const menuSource=read('farm-menu.js');
 const photoUrl='data:text/javascript;base64,'+Buffer.from(source).toString('base64');
 const menuUrl='data:text/javascript;base64,'+Buffer.from(menuSource).toString('base64');
 const script='import {villagePhoto,villagePhotoCount} from '+JSON.stringify(photoUrl)+'; import {FARM_MENU_GROUPS} from '+JSON.stringify(menuUrl)+'; const names=FARM_MENU_GROUPS.flatMap(g=>g.productNames); if(villagePhotoCount!==82||names.some(n=>!villagePhoto(n)))throw Error("Missing catalogue photo"); const files=names.map(villagePhoto); if(new Set(files).size!==82)throw Error("Duplicate image paths"); console.log(JSON.stringify(files));';
 const result=spawnSync(process.execPath,['--input-type=module','-e',script],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
 const files=JSON.parse(result.stdout);
 const hashes=new Set();
 for(const file of files){
  assert.match(file,/^\.\/assets\/village-products\/[a-z0-9-]+\.webp$/);
  const bytes=fs.readFileSync(path.join(root,file));
  assert.ok(bytes.length>6000,file+' is empty or excessively compressed');
  assert.equal(bytes.toString('ascii',0,4),'RIFF',file+' invalid RIFF');
  assert.equal(bytes.toString('ascii',8,12),'WEBP',file+' invalid WebP');
  hashes.add(require('node:crypto').createHash('sha256').update(bytes).digest('hex'));
 }
 assert.equal(hashes.size,82,'two or more product files are identical');
 const js=read('catalog-live.js');
 assert.match(js,/villagePhoto\(p\.name_en\)/);
 assert.match(js,/safeUrl\|\|village\|\|fallback/);
 assert.match(js,/hydrateProductPhotos\(\);/);
 assert.doesNotMatch(js,/ctx\.drawImage|toDataURL|function photoCell/);
 assert.match(js,/data-owner-photo/);
 const html=read('index.html');
 assert.match(html,/aspect-ratio:1\/1/);
 assert.match(html,/object-fit:contain!important/);
 assert.match(html,/Product photos are illustrative/);
 assert.match(read('owner-app.js'),/villagePhoto\(selectedProduct\?\.name_en\)/);
});
test('owner can replace or restore the logo without public write access',()=>{
 const dashboard=read('owner.html'),logic=read('owner-app.js'),logo=read('logo-live.js');
 for(const id of ['logoForm','logoFile','logoPreview','saveLogo','resetLogo'])assert.ok(dashboard.includes('id="'+id+'"'),id+' missing');
 assert.match(logic,/from\(LOGO_BUCKET\)\.upload\(/);
 assert.match(logic,/from\("settings"\)\.update\(\{logo_url/);
 assert.match(logo,/function validLogo\(/);
 for(const p of pages)assert.match(read(p),/src="\.\/logo-live\.js(?:\?v=\w+)?"/,p+' missing shared logo updater');
});
test('farm menu has 82 products including Live Chicken in 8 categories',()=>{
 const source=read('farm-menu.js');
 const moduleUrl='data:text/javascript;base64,'+Buffer.from(source).toString('base64');
 const script='import {FARM_MENU_GROUPS,getMenuGroups,matchesMenu,matchesSearch,menuLabel} from '+JSON.stringify(moduleUrl)+';\n'+
   'const expected=[2,4,2,26,22,12,8,6];\n'+
   'if(FARM_MENU_GROUPS.length!==8)throw Error("Eight category groups required");\n'+
   'if(FARM_MENU_GROUPS.some((g,i)=>g.productNames.length!==expected[i]))throw Error("Category counts mismatch");\n'+
   'const names=FARM_MENU_GROUPS.flatMap(g=>g.productNames);\n'+
   'if(names.length!==82||new Set(names).size!==82||!names.includes("Live Chicken"))throw Error("Expected 82 products including Live Chicken");\n'+
   'const product={name_en:"Cow Milk",name_te:"ఆవు పాలు",category_id:1,active:true};\n'+
   'if(!matchesMenu(product,"milk")||matchesMenu(product,"vegetables"))throw Error("Category filter mismatch");\n'+
   'if(!matchesSearch(product,"Milk")||!matchesSearch(product,"పాలు")||!matchesSearch(product,"दूध"))throw Error("Language search mismatch");\n'+
   'if(getMenuGroups([product]).length!==9)throw Error("Other Products should be hidden when empty");\n'+
   'if(getMenuGroups([product,{name_en:"New",category_id:99,active:true}]).length!==10)throw Error("Other Products should appear for new category");\n'+
   'if(menuLabel(FARM_MENU_GROUPS[0])!=="Milk")throw Error("Unexpected menu order");\n';
 const output=spawnSync(process.execPath,['--input-type=module','-e',script],{encoding:'utf8',maxBuffer:1024*1024});
 assert.equal(output.status,0,output.stderr);
 const html=read('index.html'),catalog=read('catalog-live.js');
 for(const key of ['FILL YOUR BASKET','The farm menu','id="productSearch"','id="categoryGrid"','id="productCount"'])
  assert.ok(html.includes(key),'Farm menu element missing: '+key);
 assert.doesNotMatch(html,/id="categories"/);
 assert.match(html,/farm-menu-tabs-scroll/);
 assert.match(catalog,/matchesMenu\(p,selected\)/);
 assert.match(catalog,/matchesSearch\(p,searchQuery\)/);
 assert.match(catalog,/villagePhoto\(p\.name_en\)/);
});

test('size selection and preferred dates are available across customer and owner pages',()=>{
 const core=read('farm-core.js'),home=read('catalog-live.js'),register=read('register.html');
 const owner=read('owner-app.js'),dashboard=read('owner.html');
 assert.match(core,/requires_preferred_date,display_order/);
 assert.match(core,/from\("store_delivery_dates"\)\.select/);
 assert.match(core,/todayIndia/);
 assert.match(home,/function offeredDates\(p\)/);
 assert.match(home,/data-preferred-date/);
 assert.match(home,/preferred_date:preferredDate/);
 assert.match(home,/offeredDates\(product\)/);
 assert.match(home,/function readBasket\(\)/);
 assert.match(register,/data-interest-date/);
 assert.match(register,/restorePreferredDate/);
 assert.match(register,/preferred_date/);
 assert.match(register,/save_prelaunch_registration/);
 for(const id of ['dateProduct','preferredDateForm','newPreferredDate','addPreferredDate','preferredDateList','requiresPreferredDate']){
  assert.match(dashboard,new RegExp('id="'+id+'"'));
 }
 assert.match(owner,/async function loadDateSchedule/);
 assert.match(owner,/async function addPreferredDate/);
 assert.match(owner,/from\("product_available_dates"\)\.insert/);
 assert.match(owner,/from\("product_available_dates"\)\.delete/);
 assert.match(owner,/from\("product_available_dates"\)\.update\(\{available_on:changed\}\)/);
 assert.match(owner,/data-edit-date/);
 assert.match(owner,/data-remove-date/);
 assert.match(owner,/l\.preferred_date/);
 assert.match(read('index.html'),/\.preferred-date-label/);
 assert.doesNotMatch(home,/supabase\.from\(["']orders["']\)\.insert/);
});
test('live chicken and country chicken have separate product photos',()=>{
 const moduleUrl='data:text/javascript;base64,'+Buffer.from(read('village-photos.js')).toString('base64');
 const script='import {villagePhoto} from '+JSON.stringify(moduleUrl)+'; const a=villagePhoto("Live Chicken"),b=villagePhoto("Country Chicken"); if(!a||!b||a===b)throw Error("Live chicken photo must be independent");';
 const result=spawnSync(process.execPath,['--input-type=module','-e',script],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
});
test('customer signup handles email quota errors and uses deployed verification links',()=>{
 const account=read('account.html');
 assert.match(account,/id="signupHint"/);
 assert.match(account,/id="resendConfirmation"/);
 assert.match(account,/supabase\.auth\.resend\(\{type:"signup"/);
 assert.match(account,/over_email_send_rate_limit/);
 assert.match(account,/e\?\.status===429/);
 assert.match(account,/lastSignupLimit/);
 assert.match(account,/emailRedirectTo:verifiedSiteAccountUrl/);
 assert.match(account,/isStoreHost\(\)\?storeOrigin\+"\/account\.html":"https:\/\/devikrupaorganicfarm\.netlify\.app\/account\.html"/);
 assert.match(account,/redirectTo:verifiedSiteAccountUrl/);
 assert.match(account,/id="checkLink"/);
 assert.match(account,/supabase\.auth\.signUp\(/);
 assert.match(account,/supabase\.auth\.signInWithPassword\(/);
 assert.doesNotMatch(account,/emailRedirectTo:new URL\("account\.html",window\.location\.href\)/);
});

test('customer can search sizes, recover password, and review saved pre-launch interest',()=>{
 const account=read('account.html'),registration=read('register.html');
 const css=read('portal.css');
 for(const id of ['interestSearch','interestSummary','interestList']){
  assert.ok(registration.includes('id="'+id+'"'),id+' is missing from the registration page');
 }
 for(const id of ['savedInterest','resetPassword','setNewPassword','passwordRecoveryRequest']){
  assert.ok(account.includes('id="'+id+'"'),id+' is missing from My Account');
 }
 assert.match(registration,/class="card interest-product"/);
 assert.match(registration,/updateInterestSummary\(\)/);
 assert.match(registration,/closest\("details"\)/);
 assert.match(registration,/restorePreferredDate/);
 assert.match(registration,/selected.length>100/);
 assert.match(registration,/rpc\("save_prelaunch_registration"/);
 assert.doesNotMatch(registration,/from\("registrations"\)\.upsert\(/);
 assert.match(registration,/registeredBefore/);
 assert.match(account,/async function showSavedInterest\(userId,open\)/);
 assert.match(account,/from\("interest_lines"\)\.select\("variant_id,quantity,preferred_date"\)/);
 assert.match(account,/await showSavedInterest\(user.id,open\)/);
 assert.match(account,/auth\.resetPasswordForEmail/);
 assert.match(account,/event==="PASSWORD_RECOVERY"/);
 assert.match(account,/auth\.updateUser\(\{password:pass\}\)/);
 assert.match(account,/email:u.email/);
 assert.match(css,/\.interest-product\[hidden\]/);
});
test('registration cannot create orders and preview checkout stays closed',()=>{
 const account=read('account.html'),registration=read('register.html');
 assert.match(account,/New order requests are closed here/);
 assert.match(account,/storeIsOpen\(settings\)/);
 assert.match(read('checkout-app.js'),/!isStoreHost\(\)\|\|!settings.ordering_open/);
 assert.match(read('payment-app.js'),/if\(!isStoreHost\(\)\)/);
 assert.match(registration,/No online purchase, payment or automatic subscription/);
 assert.doesNotMatch(registration,/from\("orders"\)\.insert\(/);
 assert.doesNotMatch(registration,/from\("payments"\)\.insert\(/);
});
test('customer login and prelaunch registration are wired',()=>{
  const account=read('account.html'),register=read('register.html');
  for(const id of ['signup','login','profile','signedIn'])
    assert.ok(account.includes('id="'+id+'"'),id+' missing');
  assert.match(account,/signUp\(/);
  assert.match(account,/signInWithPassword\(/);
  assert.match(register,/save_prelaunch_registration/);
  assert.match(register,/<input id="maps"[^>]+required/);
  assert.doesNotMatch(register,/locationFile|location attachment|location-files|type="file"/i);
  assert.match(register,/existing\?\.document_path\|\|null/);
  assert.doesNotMatch(register,/from\("registrations"\)\.upsert\(/); // now saved atomically through the RPC
  assert.doesNotMatch(register,/from\("interest_lines"\)\.delete\(\)/);
});
test('owner and delivery dashboards are not advertised in public navigation',()=>{
 const home=read('index.html'),account=read('account.html');
 const nav=home.match(/<nav class="navigation"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
 const accountNav=account.match(/<nav class="actions"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
 assert.ok(nav,'homepage navigation missing');
 assert.ok(accountNav,'account navigation missing');
 for(const html of [nav,accountNav]){
  assert.doesNotMatch(html,/href="owner\.html"/i);
  assert.doesNotMatch(html,/href="delivery\.html"/i);
 }
 assert.doesNotMatch(account,/owner\.html|delivery\.html|dashLink/);
});

test('owner has searchable catalogue, optional photos, pack sizes and prelaunch controls',()=>{
 const html=read('owner.html'),logic=read('owner-app.js'),css=read('portal.css');
 for(const id of ['productSearchOwner','productVisibility','productCountOwner','removePhoto',
  'newAvailable','registrationSearch','prelaunchStatus','exportRegistrations','variantEditor']){
  assert.ok(html.includes('id="'+id+'"'),id+' missing from Owner Dashboard');
 }
 assert.match(logic,/function filteredProducts\(\)/);
 assert.match(logic,/function renderProductList\(\)/);
 assert.match(logic,/function previewProductPhoto\(/);
 assert.match(logic,/function numberOrNull\(/);
 assert.match(logic,/rpc\("save_owner_catalog_product"/);
 assert.match(logic,/p_product_id:selected/);
 assert.match(logic,/p_sizes:sizes/);
 assert.match(logic,/data-size/);
 assert.match(logic,/p_new_available:newPrice>0&&S\("newAvailable"\)\.checked/);
 assert.match(logic,/available:price>0&&row\.querySelector\("\[data-availability\]"\)\.checked/);
 assert.match(logic,/validUpload\(pendingFile/);
 assert.doesNotMatch(logic,/from\("products"\)\.update\(payload\)/);
 assert.match(css,/\.owner-variant-row/);
 assert.match(css,/#tabs\{overflow-x:auto/);
});
test('owner registration CSV contains interested products, dates and searchable private rows',()=>{
 const html=read('owner.html'),logic=read('owner-app.js');
 assert.match(html,/Store them securely and do not share them publicly/);
 assert.match(logic,/function renderRegistrations\(\)/);
 assert.match(logic,/function registrationSearchText\(/);
 assert.match(logic,/function exportCSV\(\)/);
 assert.match(logic,/visibleRegRows\.map\(/);
 assert.match(logic,/Products and sizes","Preferred dates/);
 assert.match(logic,/function safeCell\(/);
 assert.match(logic,/data-bucket="registration-documents"/);
 assert.match(logic,/function loadDateSchedule\(\)/);
 assert.match(logic,/const affectedCount=d=>/);
 assert.match(logic,/preferences will NOT be changed automatically/);
 assert.match(logic,/requireRole\("owner"\)/);
});
test('owner and driver access are role guarded',()=>{
  assert.match(read('owner-app.js'),/requireRole\("owner"\)/);
  assert.match(read('delivery-app.js'),/requireRole\("delivery"\)/);
});
test('public website does not contain server secrets or direct order inserts',()=>{
  for(const p of [...pages,...modules]){
    const code=read(p);
    assert.doesNotMatch(code,/sb_secret_|service_role|supabase_service_role_key/i,p+' contains a privileged credential marker');
    assert.doesNotMatch(code,/supabase\.from\(["']orders["']\)\.insert\(/i,p+' enables direct order creation');
  }
  assert.match(read('register.html'),/no online purchase, payment/i);
});
test('portal mobile styles exist',()=>{
  assert.match(read('portal.css'),/@media\(max-width:720px\)/);
});

test("team setup returns the signed-in owner to the staff tab",()=>{
 const owner=read("owner.html"),script=read("owner-app.js"),account=read("account.html");
 for(const id of ["teamLaunch","staffLookup","grantDelivery","staffConfirmed","vehicleForm","refreshTeam","staffList","vehicleList"])
   assert.ok(owner.includes('id="'+id+'"'),id);
 assert.doesNotMatch(account,/owner\.html|delivery\.html|dashLink/);
 assert.match(script,/mountStaffAccess\("owner"\)/);
 assert.match(script,/location.hash==="#staff"/);
 assert.match(owner,/href="account.html#signup"/);
 assert.match(read("scripts/build-store.cjs"),/"owner-staff"/);
});
test("delivery grants require the checked account and fresh owner confirmation",()=>{
 const code=read("owner-staff.js");
 assert.match(code,/rpc\("verified_delivery_candidate"/);
 assert.match(code,/rpc\("grant_verified_delivery",\{p_email:person.email,p_user_id:person.id\}/);
 assert.match(code,/!\$\("#staffConfirmed"\).checked/);
 assert.match(code,/addEventListener\("input",resetMatch\)/);
 assert.doesNotMatch(code,/from\("user_roles"\)\.insert|change_store_ordering|direct_payment_settings/);
});
test("vehicle registration recognizes duplicates and keeps new vehicles active",()=>{
 const code=read("owner-staff.js");
 const helpers=code.slice(code.indexOf("export function plateKey"),code.indexOf("let candidate=")).replaceAll("export ","");
 const entry=new Function(helpers+";return vehicleEntry")();
 assert.deepEqual(entry("ts 01-xY 1234"," Bike ",[]),{plate_number:"TS01XY1234",description:"Bike",active:true});
 assert.throws(()=>entry("ts01xy1234","",[{plate_number:"TS 01 XY-1234",active:false}]),/already listed/);
 for(const raw of ["", " -- ", "1234", "bike", "abc#12"])assert.throws(()=>entry(raw,"",[]));
 assert.match(code,/eq\("active",false\)\.eq\("plate_number",existing.plate_number\)/);
});

test('assigned delivery workflow has filters, photo and failed-delivery reason',()=>{
 const html=read('delivery.html'),driver=read('delivery-app.js');
 for(const id of ['deliveryMetrics','deliveryFilter','deliveryDate','deliverySearch','clearFilters','assigned'])
  assert.ok(html.includes('id="'+id+'"'),id+' missing');
 assert.match(driver,/\.eq\("driver_id",currentUser\.id\)/);
 assert.match(driver,/rpc\("update_assigned_delivery"/);
 assert.match(driver,/p_expected_updated_at:o\.delivery_updated_at/);
 assert.match(driver,/next==="delivered"/);
 assert.match(driver,/next==="not_delivered"/);
 assert.match(driver,/validUpload\(photo/);
 assert.match(driver,/delivery_failure_reason/);
 assert.doesNotMatch(driver,/from\("orders"\)\.update/);
});
test('owner dispatch filters, restricts assignments, and can review delivery proof',()=>{
 const html=read('owner.html'),owner=read('owner-app.js');
 for(const id of ['orderSearch','orderDate','orderStatus','orderMetrics','ordersTable'])
  assert.ok(html.includes('id="'+id+'"'),id+' missing');
 assert.match(owner,/vehicles\.filter\(v=>v\.active\)/);
 assert.match(owner,/rpc\("assign_delivery_order"/);
 assert.match(owner,/p_expected_updated_at:o\.delivery_updated_at/);
 assert.match(owner,/data-order-proof/);
 assert.match(owner,/Retry assignment/);
});
test('customer sees only personal order progress and delivered proof',()=>{
 const account=read('account.html');
 assert.match(account,/\.eq\("user_id",user\.id\)\.order\("created_at"/);
 assert.match(account,/o\.status==="delivered"&&o\.delivery_proof_path/);
 assert.match(account,/data-my-proof/);
});

test('owner-managed payment details are separate and payment reviews use guarded RPCs',()=>{
 const html=read('owner.html'),settings=read('owner-payments.js'),owner=read('owner-app.js');
 for(const id of ['paymentSettingsForm','payeeName','bankAccount','bankIfsc','upiId','upiQr','upiEnabled','bankEnabled','savePaymentSettings'])assert.ok(html.includes('id="'+id+'"'),id+' missing');
 assert.match(settings,/from\("direct_payment_settings"\)/);
 assert.match(settings,/from\("payment-qr"\)\.upload/);
 assert.match(settings,/createSignedUrl/);
 assert.match(owner,/rpc\("review_direct_order"/);
 assert.match(owner,/rpc\("review_direct_payment"/);
 assert.doesNotMatch(owner,/from\("payments"\)\.update/);
});
test('direct order and receipt workflows are routed through authenticated RPCs',()=>{
 const checkout=read('checkout-app.js'),payment=read('payment-app.js');
 assert.match(checkout,/ordering_open/);
 assert.match(checkout,/rpc\("create_direct_order"/);
 assert.match(checkout,/rpc\("direct_payment_methods"/);
 assert.match(payment,/rpc\("submit_direct_payment"/);
 assert.match(payment,/from\("payment-proofs"\)\.upload/);
 assert.match(payment,/createSignedUrl/);
 assert.doesNotMatch(payment,/from\("payments"\)\.insert/);
 assert.match(read('account.html'),/payment\.html\?order=/);
});
test('owner can review readiness, configure slots and open or pause on production',()=>{
 const html=read('owner.html'),launch=read('owner-launch.js');
 for(const id of ['tab-launch','launchSummary','launchChecks','refreshLaunch','storeAction','deliverySlots','launchConfirm'])assert.ok(html.includes('id="'+id+'"'));
 assert.match(launch,/rpc\("owner_store_readiness"/);
 assert.match(launch,/rpc\("change_store_ordering"/);
 assert.match(launch,/p_expected_open:state.open/);
 assert.match(read('owner-delivery.js'),/delivery_slots:slots/);
 assert.match(read('account.html'),/storeOrigin\+"\/account.html"/);
});
test('production hosting is restricted to the configured Netlify production build',()=>{
 const {canonicalStore}=require('../scripts/build-store.cjs');
 assert.equal(canonicalStore({}),"");
 assert.equal(canonicalStore({CONTEXT:'deploy-preview',URL:'https://store.netlify.app'}),"");
 assert.equal(canonicalStore({CONTEXT:'production',URL:'https://store.netlify.app/'}),"https://store.netlify.app");
 for(const URL of ['https://test.github.io','https://test.github.io/shop/', 'javascript:alert(1)','https://user:pass@shop.example.org'])assert.throws(()=>canonicalStore({CONTEXT:'production',URL}));
 assert.ok(read('store-host.js').includes('export const storeOrigin = "";'));
 assert.match(read('netlify.toml'),/publish = "dist"/);
});
test('live orders use an independent basket and only available sizes',()=>{
 const shop=read('catalog-live.js');
 assert.match(shop,/orderingOpen\?"dko_order_basket_v1":"dko_interest_v1"/);
 assert.match(shop,/const vs=catalog\.variants\.filter\(v=>v\.product_id===p\.id&&packReady\(v,p\)\)/);
 assert.match(shop,/\(!orderingOpen \|\| p\.availability\) && v\?\.available && Number\(v\.price\)>0/);
 assert.match(shop,/const visible=catalog\.products\.filter\(p=>p\.active&&\(selected==="harvest"\?isHarvest\(p\):matchesMenu\(p,selected\)\)/);
 assert.match(shop,/\(vs\.length\?dateChooser/);
 assert.doesNotMatch(shop,/!orderingOpen\|\|packReady\(v,p\)/);
 assert.match(read('checkout-app.js'),/KEY="dko_order_basket_v1"/);
});
test('only the official owner page and production allow receiving setup before launch',()=>{
 const source=read("owner-payments.js");
 const scope=source.slice(source.indexOf("export function canConfigurePayments"),source.indexOf("let current="));
 const permitted=new Function("window","location","isStoreHost",scope.replace("export ","")+";return canConfigurePayments();");
 const origin="https://maheshkanukuntla51-rgb.github.io",pathname="/devi-krupa-organic-farms/owner.html";
 const top={},win={self:top,top};
 assert.ok(permitted(win,{origin,pathname},()=>false));
 assert.ok(!permitted(win,{origin,pathname:"/other/owner.html"},()=>false));
 assert.ok(!permitted(win,{origin:"https://preview.invalid",pathname},()=>false));
 assert.ok(!permitted({top,self:{}},{origin,pathname},()=>true));
 assert.ok(permitted(win,{origin:"https://store.example",pathname:"/owner.html"},()=>true));
 assert.match(read("owner-app.js"),/location.hash==="#payments"/);
 assert.match(read("owner-app.js"),/location.hash==="#payments"/);
 assert.doesNotMatch(source,/change_store_ordering|ordering_open/);
});
test("subscription bills use full terms, whole paise, and product-only offers",()=>{
 const src=read("plan-billing.js").replaceAll("export ","");
 const {quote,shiftDate}=new Function(src+";return {quote,shiftDate}")();
 const offers={monthly_discount_pct:10,quarterly_discount_pct:15};
 assert.equal(quote("once",1,5100,400,offers).total,5500);
 assert.equal(quote("trial7",1,5100,400,offers).total,35700);
 assert.equal(quote("trial7",2,5100,400,offers).count,4);
 assert.equal(quote("monthly30",2,5100,400,offers).total,68850);
 assert.equal(quote("quarterly90",1,5100,400,offers).total,390150);
 assert.equal(quote("monthly30",2,1,0,offers).discount,2);
 assert.equal(shiftDate("2028-02-26",6),"2028-03-03");
 assert.equal(shiftDate("2026-12-31",1),"2027-01-01");
 assert.equal(quote("monthly30",7,13000,500,offers).count,5);
 assert.equal(quote("quarterly90",7,13000,500,offers).count,13);
 assert.throws(()=>quote("trial7",7,13000,500,offers));
 assert.throws(()=>quote("once",7,13000,500,offers));
 assert.throws(()=>quote("trial7",0,5100,400,offers));
});
test("one-time fees use inclusive dates and exact paise, prepaid plans have free delivery",()=>{
 const src=read("plan-billing.js").replaceAll("export ","");
 const {quote}=new Function(src+";return {quote}")();
 const prefs={free_delivery_minimum:199,free_delivery_from:"2027-02-03",free_delivery_until:"2027-02-05"};
 const once=(items,date)=>quote("once",1,items,2000,prefs,date);
 assert.equal(once(19899,"2027-02-03").remaining,1);
 assert.equal(once(19899,"2027-02-03").total,21899);
 assert.equal(once(19900,"2027-02-03").total,19900);
 assert.equal(once(19901,"2027-02-05").fee,0);
 for(const day of ["2027-02-02","2027-02-06"])assert.equal(once(19900,day).fee,2000);
 for(const plan of ["trial7","monthly30","quarterly90"])assert.equal(quote(plan,2,1000,2000,prefs,"2027-02-06").fee,0);
 assert.equal(quote("once",1,1000,0,prefs,"2027-02-04").remaining,0);
 assert.equal(quote("once",1,1000,400,{},"2027-02-04").remaining,null);
});
test("delivery scheduling uses India time and only complete slots",()=>{
 const src=read("plan-billing.js").replaceAll("export ","");
 const {deliverySlots,upcomingSlots,morningWindow}=new Function(src+";return {deliverySlots,upcomingSlots,morningWindow}")();
 const windows={delivery_slots:["4:00 PM - 7:00 PM","6:00 AM - 9:00 AM"],delivery_slot_minutes:60};
 assert.equal(deliverySlots(windows).length,6);
 assert.equal(deliverySlots(windows)[0].label,"6:00 AM - 7:00 AM");
 assert.equal(upcomingSlots(windows,"2027-01-01",Date.parse("2027-01-01T00:30:00Z"))[0].label,"7:00 AM - 8:00 AM");
 assert.equal(upcomingSlots(windows,"2027-01-01",Date.parse("2027-01-01T13:30:00Z")).length,0);
 assert.equal(deliverySlots({...windows,delivery_slot_minutes:30}).length,12);
 assert.throws(()=>deliverySlots({delivery_slots:["7:00 AM - 8:30 AM"],delivery_slot_minutes:60}));
 assert.throws(()=>deliverySlots({delivery_slots:["6:00 AM - 9:00 AM","8:00 AM - 10:00 AM"]}));
 assert.equal(morningWindow({}),"6:00 AM - 9:00 AM");
 assert.equal(morningWindow({plan_delivery_start:"05:30:00",plan_delivery_end:"08:30:00"}),"5:30 AM - 8:30 AM");
 assert.throws(()=>morningWindow({plan_delivery_end:"13:00"}));
});
test("owner rules and cart estimates share checkout scheduling and pricing",()=>{
 assert.match(read("owner-app.js"),/location.hash==="#delivery"/);
 assert.match(read("owner-app.js"),/location.hash==="#delivery"/);
 assert.match(read("owner-delivery.js"),/deliveryCharge\("once"/);
 assert.match(read("catalog-live.js"),/row.quantity=n;persist\(\);renderBasket\(\)/);
 assert.match(read("catalog-live.js"),/showDeliveryEstimate\(items\);/);
 assert.match(read("checkout-app.js"),/slot.disabled=recurring/);
 assert.match(read("checkout-app.js"),/plan==="once"\?\$\("#deliverySlot"\).value:morningWindow\(settings\)/);
 assert.match(read("scripts/build-store.cjs"),/"owner-delivery"/);
});
test("review and renewal reuse approval and never charge on registration",()=>{
 const checkout=read("checkout-app.js"),account=read("account.html");
 assert.match(checkout,/request_prepaid_plan/);
 assert.match(checkout,/sourceLines/);
 assert.match(account,/s\.trial_reminder/);
 assert.match(account,/checkout\.html\?renew=/);
 assert.match(account,/showPlans\(subs,subscriptionOpen,user\.id,balance,resumeAllowed\)/);
 assert.doesNotMatch(read("register.html"),/request_prepaid_plan/);
 assert.match(read("scripts/build-store.cjs"),/"plan-billing"/);
 assert.match(read("payment-app.js"),/plan\.invoice_id!==id/);
});
test("launch reviews eligible packs and distinguishes saved stock without assuming availability",()=>{
 const code=read("owner-launch.js");
 const methods=code.slice(code.indexOf("export function readinessRows"),code.indexOf("let state=null")).replaceAll("export ","");
 const {stockRows,readinessRows}=new Function("money",methods+";return {stockRows,readinessRows}")(String);
 const products=["Milk","Eggs","Oil","Other","Hidden"].map((name_en,id)=>({id,name_en,active:id!==4,availability:id===1}));
 const variants=[0,0,1,2,3,4].map((product_id,i)=>({id:i,size:String(i),product_id,available:product_id!==2,price:product_id===3?null:35}));
 variants[0].price="65.00";
 for(const price of [0,-1,1.001,Infinity,"invalid"])variants.push({product_id:1,price,available:true});
 const rows=stockRows({products,variants});
 assert.deepEqual(rows.map(p=>[p.name,p.available,p.packs.map(v=>v.price)]),[["Milk",false,[35,65]],["Eggs",true,[35]]]);
 assert.equal(rows[0].packs[0].size,"1");
 assert.equal(products[0].availability,false);
 const settings={packs:0,fee:null,slots:["AM","PM"],payments:{upi:false,bank:false},drivers:0,vehicles:0};
 assert.equal(readinessRows(settings).filter(r=>r[0]).length,1);
 const old={...settings,area_ready:true,packs:1,products:1,fee:0,payments:{bank:true},drivers:1,vehicles:1};
 assert.ok(!readinessRows(old).every(r=>r[0]));
 const checked={...old,fssai:true,review:{fssai:true,ready:true,confirmed:true,unresolved:0,gst:"documented"}};
 assert.ok(readinessRows(checked).every(r=>r[0]));
 for(const changed of [{gst:"required"},{ready:false},{unresolved:1},{fssai:false},{confirmed:false}])
   assert.ok(!readinessRows({...checked,review:{...checked.review,...changed}}).every(r=>r[0]));
 assert.ok(read("owner.html").includes('id="stockLinks"'));
 assert.match(read("owner-app.js"),/editProduct\(id,true\)/);
});
test("launch requires an explicit fee and limits quick saves to stock and delivery charge",()=>{
 const code=read("owner-launch.js"),html=read("owner.html");
 const methods=code.slice(code.indexOf("export function parseFee"),code.indexOf("let state=null")).replaceAll("export ","");
 const parseFee=new Function(methods+";return parseFee")();
 assert.equal(parseFee("0"),0);
 assert.equal(parseFee("15.50"),15.5);
 for(const raw of ["","  ","-1","4.001","1e2","NaN"])assert.throws(()=>parseFee(raw));
 for(const id of ["quickFeeForm","launchFee","saveLaunchFee","setupResult"])assert.ok(html.includes('id="'+id+'"'));
 const quick=code.slice(code.indexOf("async function saveSetup"),code.indexOf("async function showStockReview"));
 assert.match(quick,/state\.open \|\| !confirm/);
 assert.match(quick,/update\(\{availability:available\}\)/);
 assert.match(quick,/update\(\{delivery_fee:amount\}\)/);
 assert.match(quick,/eq\("availability",p.available\)/);
 assert.match(quick,/is\("delivery_fee",null\)/);
 assert.match(quick,/eq\("delivery_fee",previous\)/);
 assert.doesNotMatch(quick,/change_store_ordering|direct_payment_settings/);
});
test("future breaks and credit are billed separately from occasional purchases",()=>{
 const checkout=read("checkout-app.js"),account=read("account.html"),owner=read("owner-app.js");
 assert.match(account,/rpc\("pause_deliveries"/);
 assert.match(account,/rpc\("resume_deliveries"/);
 assert.match(account,/resumeAllowed=settings.vacation_resume_enabled===true/);
 assert.match(account,/s\.renewal_reminder/);
 assert.match(account,/s\.skipped_days\.includes/);
 assert.match(checkout,/applied=recurring\?Math.min\(q.total,creditPaise\):0/);
 assert.match(checkout,/expected_credit:applied/);
 assert.match(owner,/canAssign=!creditedVisit/);
 assert.match(owner,/Approve credit-funded plan/);
 assert.match(read("payment-app.js"),/plan\.applied_credit/);
});
test("loyalty uses the verified balance and earns on the remaining payment",()=>{
 const src=read("plan-billing.js").replaceAll("export ","");
 const {planReward}=new Function(src+";return {planReward}")();
 const rules={monthly_reward:200,monthly_reward_minimum:3000,quarterly_reward:350,quarterly_reward_minimum:5000};
 assert.deepEqual(planReward("monthly30",320000,20000,rules),{used:20000,earned:20000});
 assert.deepEqual(planReward("monthly30",319999,20000,rules),{used:20000,earned:0});
 assert.deepEqual(planReward("quarterly90",500000,0,rules),{used:0,earned:35000});
 assert.deepEqual(planReward("quarterly90",5000,9000,rules),{used:5000,earned:0});
 for(const plan of ["trial7","once"])assert.deepEqual(planReward(plan,500000,9000,rules),{used:0,earned:0});
});
test("one-time coupons round once and leave a positive product subtotal",()=>{
 const src=read("plan-billing.js").replaceAll("export ","");
 const {couponSavings}=new Function(src+";return {couponSavings}")();
 const fixed={kind:"amount",value:5,minimum:51};
 assert.equal(couponSavings(fixed,5099),0);
 assert.equal(couponSavings(fixed,5100),500);
 assert.equal(couponSavings({...fixed,value:51},5100),0);
 assert.equal(couponSavings({...fixed,kind:"percent",value:12.5},5100),638);
 assert.equal(couponSavings(null,5100),0);
});
test("owner rules and checkout use the same verified reward and coupon terms",()=>{
 const checkout=read("checkout-app.js"),owner=read("owner-rewards.js");
 assert.match(read("owner-app.js"),/location.hash==="#rewards"/);
 assert.match(read("owner-app.js"),/location.hash==="#rewards"/);
 assert.match(owner,/eq\("revision",c.revision\)/);
 assert.match(read("scripts/build-store.cjs"),/"owner-rewards"/);
 for(const key of ["expected_coupon_discount","expected_reward_used","expected_reward_earned"])assert.ok(checkout.includes(key));
 for(const path of ["account.html","checkout-app.js"])assert.match(read(path),/available_order_coupons/);
 for(const path of ["payment-app.js","account.html","owner-app.js"])assert.match(read(path),/reward_on_verification/);
});
test("location picker produces a precise delivery link and rejects ambiguous coordinates",()=>{
 const src=read("area-map.js").split("export const pinText")[0].replace(/^import .*$/gm,"").replaceAll("export ","");
 const {parsePoint,pointLink}=new Function(src+";return {parsePoint,pointLink}")();
 const link=pointLink([18.871,79.444]);
 assert.equal(link,"https://maps.google.com/?q=18.871000,79.444000");
 assert.deepEqual(parsePoint(link),[18.871,79.444]);
 assert.deepEqual(parsePoint("18.871, 79.444"),[18.871,79.444]);
 for(const raw of ["","91,77","0,181","https://maps.app.goo.gl/demo","https://example.org/?q=18,79"])assert.equal(parsePoint(raw),null);
});
test("delivery checks precede checkout and payment instructions",()=>{
 const checkout=read("checkout-app.js"),bill=read("payment-app.js");
 assert.ok(checkout.includes("await checkLocation(")&&checkout.indexOf("await checkLocation(")<checkout.indexOf('rpc("direct_payment_methods")'));
 assert.ok(bill.includes("await checkLocation(")&&bill.indexOf("await checkLocation(")<bill.indexOf('from("order_payment_instructions")'));
 assert.match(read("owner-launch.js"),/area_ready===true/);
 for(const file of ["register.html","account.html"])assert.match(read(file),/pointPicker\(/);
 assert.match(read("area.html"),/type="checkbox" id="consent" required/);
 assert.match(read("area-app.js"),/update\("leave"\)/);
});
test("delivery team proposes a route and the owner manages customer requests",()=>{
 assert.match(read("owner-app.js"),/mountAreaDesk\(S\("tab-area"\),true\)/);
 assert.match(read("delivery-app.js"),/mountAreaDesk\(\$\("#teamAreaEditor"\),false\)/);
 assert.match(read("area-desk.js"),/p_revision:state.revision/);
 assert.match(read("owner-app.js"),/location.hash==="#area"/);
 for(const file of ["mancherial.geojson","mancherial-streets.geojson"])assert.ok(JSON.parse(read("assets/"+file)).type);
 assert.ok(read("assets/leaflet/leaflet.js").includes("Leaflet 1.9.4"));
});
function dispatchRules(){
 const billing=read("plan-billing.js").replaceAll("export ","");
 const routes=read("dispatch.js").replace(/^import .*$/gm,"").replaceAll("export ","");
 return new Function(billing+"\n"+routes+";return {areaGroups,stopOrder,routeClock,dutyTotals,dutyReport,lateStop,readyStop}")();
}
test("dispatch keeps dates and PINs separate and puts morning plans first",()=>{
 const {areaGroups,readyStop}=dispatchRules();
 const first={id:"A",delivery_date:"2027-01-02",area:"East End",pin_code:"504208",delivery_slot:"6:00 AM - 7:00 AM",status:"payment_verified",payment_status:"verified"};
 const plan={...first,id:"B",plan_day:5,area:" east  END ",delivery_slot:"6:00 AM - 9:00 AM"};
 const groups=areaGroups([first,plan,{...first,id:"C",pin_code:"504209"},{...first,id:"D",delivery_date:"2027-01-03"}]);
 assert.equal(groups.length,3);
 assert.deepEqual(groups[0].stops.map(o=>o.id),["B","A"]);
 assert.ok(readyStop(first));assert.ok(readyStop({...first,status:"not_delivered",driver_id:"demo"}));
 assert.ok(!readyStop({...first,status:"assigned"}));
 assert.ok(!readyStop({...first,payment_status:"unverified"}));
 assert.ok(!readyStop({...first,status:"out_for_delivery"}));
 const desk=read("owner-dispatch.js");
 assert.match(desk,/const fresh=boxes.filter.*not_delivered/);
 assert.match(desk,/!isStoreHost\(\)/);
 assert.match(desk,/rpc\("assign_delivery_area"/);
 assert.match(read("owner-app.js"),/location.hash==="#dispatch"/);
});
test("slot reminders follow India time and never mark an order delivered",()=>{
 const {routeClock,lateStop}=dispatchRules();
 const o={status:"assigned",delivery_slot:"11:30 AM - 12:00 PM",delivery_date:"2027-01-02"};
 assert.equal(routeClock(Date.parse("2027-01-01T18:30:00Z")).day,o.delivery_date);
 assert.ok(!lateStop(o,routeClock(Date.parse("2027-01-02T06:29:00Z"))));
 const end=routeClock(Date.parse("2027-01-02T06:30:00Z"));
 assert.ok(lateStop(o,end));
 assert.ok(!lateStop({...o,status:"delivered"},end));
 assert.ok(!lateStop({...o,delivery_date:"2027-01-03"},end));
 assert.ok(lateStop({...o,delivery_slot:"unknown",delivery_date:"2027-01-01"},end));
 assert.equal(o.status,"assigned");
});
test("duty totals include overdue stops and require proof or a recorded reason",()=>{
 const {dutyTotals}=dispatchRules();
 const clock={day:"2027-01-02",minute:600};
 const stop={driver_id:"test",status:"assigned",delivery_date:clock.day,delivery_slot:"6:00 AM - 9:00 AM"};
 const done={...stop,status:"delivered",delivery_proof_path:"one/example.jpg",delivered_at:"2027-01-02T02:00:00Z"};
 const missed={...stop,status:"not_delivered",delivery_failure_reason:"Gate locked"};
 const rows=[stop,done,missed,{...stop,delivery_date:"2027-01-01"},{...stop,delivery_date:"2027-01-03"}];
 const s=dutyTotals(rows,clock);
 assert.equal(s.stops.length,4);assert.equal(s.left,2);assert.equal(s.delivered,1);assert.equal(s.missed,1);assert.equal(s.late,2);
 assert.equal(dutyTotals([done,missed],clock).left,0);
 assert.equal(dutyTotals([{...done,delivery_proof_path:null},{...missed,delivery_failure_reason:" "}],clock).left,2);
 const driver=read("delivery-app.js");
 assert.match(driver,/rpc\("finish_delivery_duty"/);assert.match(driver,/p_expected:summary.stops.map/);
 assert.match(driver,/setInterval\(checkReminders,60000\)/);
});
test("finished duty keeps its recorded totals after a missed stop is reassigned",()=>{
 const {dutyReport}=dispatchRules();
 const live={delivered:1,missed:0,left:0,late:0};
 const saved={delivered_count:1,missed_count:1};
 assert.deepEqual(dutyReport(live,saved),{delivered:1,missed:1,left:0,late:0,closed:true});
 assert.deepEqual(dutyReport(live,null),{...live,closed:false});
});
test("proof capture handles invalid photos before uploading and re-encodes valid pixels",()=>{
 const body=read("delivery-photo.js").replaceAll("export ","");
 const fixture=`
 const assert=require('node:assert/strict');
 global.Image=class {async decode(){throw Error("invalid")}};
 (async()=>{
  await assert.rejects(parcelPhoto({type:"text/html"}),/JPEG/);
  await assert.rejects(parcelPhoto({type:"image/jpeg",size:26*1024*1024}),/smaller/);
  await assert.rejects(parcelPhoto(new Blob(["bad"],{type:"image/jpeg"})),/could not be opened/);
  global.Image=class {naturalWidth=3840;naturalHeight=1920;async decode(){}};
  const canvas={getContext(){return {drawImage(){},fillRect(){}}},toBlob(cb,type){cb(new Blob(["pixel data"],{type}))}};
  global.document={createElement(){return canvas}};
  const result=await parcelPhoto(new Blob(["original"],{type:"image/webp"}));
  assert.equal(result.type,"image/jpeg");assert.equal(canvas.width,1920);assert.equal(canvas.height,960);
  assert.equal(await result.text(),"pixel data");
 })().catch(e=>{console.error(e);process.exitCode=1});`;
 const run=spawnSync(process.execPath,["--input-type=commonjs"],{input:body+fixture,encoding:"utf8"});
 assert.equal(run.status,0,run.stderr);
 assert.match(read("delivery-app.js"),/capture="environment"/);
});
test("customer inbox is signed-in only, reads explicit IDs and stays separate from payments",()=>{
 const page=read("account.html"),source=read("customer-inbox.js");
 assert(page.indexOf('id="updates"')>page.indexOf('id="signedIn"'));
 assert.match(page,/SIGNED_OUT.*startInbox\(null\)/);
 assert.match(source,/rpc\("customer_inbox",\{p_account:account,p_read:read/);
 assert.match(source,/esc\(row.message\)/);
 assert.match(source,/setInterval\(check,60000\)/);
 assert.doesNotMatch(source,/localStorage|sessionStorage|\.insert\(|\.update\(|fetch\(/);
 assert.match(read("scripts/build-store.cjs"),/"customer-inbox"/);
});
test("customer support only uses a valid Indian WhatsApp number",()=>{
 const source=read("whatsapp.js").replaceAll("export ","");
 const phone=new Function(source+";return supportLink")();
 for(const file of ["account.html","index.html"]){
  assert.match(read(file),/id="farmChat" hidden/);
  assert.match(read(file),/id="inboxSupport" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"/);
 }
 assert.doesNotMatch(source,/localStorage|sessionStorage|location\.|innerHTML|window.open|\.click\(/);
 for(const n of ["+91 90000 00000","09000000000","9000000000"])
  assert.equal(phone(n),"https://wa.me/919000000000");
 for(const n of [null,"","javascript:123","12345","+91 9000000000?text=test","++919000000000","900+0000000","5000000000","https://wa.me/919000000000"])assert.equal(phone(n),"");
});
test("inbox cards escape untrusted messages and use only local destinations",()=>{
 const source=read("customer-inbox.js").replace(/^import .*$/gm,"").replaceAll("export ","");
 const core=read("farm-core.js").split("\n").find(l=>l.startsWith("export const esc=")).replace("export ","");
 const card=new Function("document",core+"\n"+source+";return card;")({addEventListener(){},getElementById(){return null}});
 const item={kind:"launch_invitation",created_at:"2026-12-25T20:00:00Z",message:'<img onerror="fail">',id:"test"};
 const result=card(item);
 assert.match(result,/26 Dec 2026/);assert.match(result,/register.html#registeredBefore/);
 assert.match(result,/&lt;img/);assert.doesNotMatch(result,/<img/);
 assert.match(card({...item,kind:"support_ticket",related_id:"00000000-0000-4000-8000-000000000001"}),/href="#support-00000000/);
 assert.doesNotMatch(card({...item,kind:"support_ticket",related_id:"bad-id"}),/href=/);
 assert.match(card({...item,kind:"product_review"}),/href="#reviews"/);
 assert.match(card({...item,kind:"trial_ending"}),/href="#subscriptions"/);
 assert.doesNotMatch(card({...item,kind:"javascript:injected",read_at:"now"}),/href=|data-seen/);
});
function bookRules(){
 const src=["billing.js","accounting.js"].map(p=>read(p).replace(/^import .*$/gm,"").replaceAll("export ","")).join("\n");
 return new Function(src+";return {summarize,accountSheets,indiaDay,periodOf,rupees,orderLinks}")();
}
test("IST dates, Monday weeks and months use the correct year at midnight",()=>{
 const {indiaDay,periodOf,rupees}=bookRules();
 assert.equal(indiaDay("2026-12-31T18:29:59.999Z"),"2026-12-31");
 assert.equal(indiaDay("2026-12-31T18:30:00.000Z"),"2027-01-01");
 assert.equal(periodOf("2027-01-03","week"),"2026-12-28");
 assert.equal(periodOf("2027-01-04","week"),"2027-01-04");
 assert.equal(periodOf("2027-01-01","month"),"2027-01");
 assert.equal(rupees(-10099),"−₹100.99");
});
test("a cross-month advance, later settlement, earned sales, costs and refunds reconcile",()=>{
 const {summarize,accountSheets}=bookRules();
 const invoice={kind:"invoice",serial_no:1,order_id:"a",invoice_order:"a",amount:100,credit:0,fee:0,discount:0,reward:0,gross:100,
  issued_at:"2026-12-30T12:00:00Z",settled_at:"2026-12-31T12:00:00Z",payment_method:"manual_upi",customer:"Test"};
 const docs=[invoice,{...invoice,serial_no:2,amount:50,order_id:"b",settled_at:"2027-01-02T10:00:00Z"},
   {...invoice,serial_no:3,kind:"receipt",amount:33.33,issued_at:"2026-12-31T18:30:00Z",lines:[{product:"Milk",size:"1 L",quantity:2,price:17}]}];
 const entries=[{category:"goods",amount:10.1},{category:"delivery",amount:3.05},{category:"refund",amount:1.1,invoice_order:"a"},
   {category:"other",amount:95,voided_at:"2027-01-01T12:00:00Z"}].map(e=>({...e,booked_on:"2027-01-01",note:"=1+2"}));
 const before=summarize(docs,entries,[],"2026-12-01","2026-12-31","month");
 assert.equal(before.balance,5000);assert.equal(before.advance,10000);assert.equal(before.totals.earned,0);
 const after=summarize(docs,entries,[],"2027-01-01","2027-01-31","day");
 assert.equal(after.balance,0);assert.equal(after.advance,11667);assert.equal(after.totals.received,5000);
 assert.equal(after.totals.earned,3333);assert.equal(after.totals.profit,1908);assert.equal(after.periods.length,2);
 assert.equal(after.products[0].qty,2);assert.equal(after.products[0].gross,3400);
 const sheets=Object.fromEntries(accountSheets(after));
 assert.equal(sheets["Payments"].length,2);assert.equal(sheets["Delivery receipts"][1].at(-1),0);
 assert.equal(sheets["Costs and refunds"].length,5);
});
test("credit is carried, rewards reduce earnings and a prepaid receipt never collects payment",()=>{
 const {summarize,orderLinks}=bookRules(),day="2026-12-27";
 const d={kind:"invoice",order_id:"a",amount:100,issued_at:day,settled_at:day,payment_method:"manual_upi"};
 const r=summarize([d,{...d,order_id:"b",payment_method:"plan_credit",credit:100,reward:10,amount:0},
  {...d,order_id:"c",invoice_order:"b",amount:100,lines:[],kind:"receipt"}],[],[],day,day,"day");
 assert.equal(r.totals.received,10000);assert.equal(r.totals.earned,10000);assert.equal(r.advance,0);
 assert.equal(orderLinks({status:"rejected"}),"");
 const child=orderLinks({status:"delivered",id:"c",plan_day:2});
 assert.match(child,/invoice.html\?receipt=c/);assert.doesNotMatch(child,/\?invoice=/);
});
test("reports and customer history use authenticated documents and workbook cells are literal text",()=>{
 assert.match(read("owner-app.js"),/location.hash==="#reports"/);
 assert.match(read("owner-app.js"),/data-tab="reports"/);
 assert.match(read("invoice-app.js"),/window.print\(\)/);
 assert.match(read("bill-history.js"),/eq\("user_id",user\)/);
 const app=read("workbook.js");assert.match(app,/t="inlineStr"/);
 assert.doesNotMatch(app,/<f>|fetch\(|localStorage/);
 assert.match(read("owner-books.js"),/rpc\("book_entry"/);
});
test("cash stays separate from online and prepaid delivery methods",()=>{
 const {readyStop}=dispatchRules();
 const order={payment_method:"cash",status:"accepted",payment_status:"cash_due"};
 assert(readyStop(order));
 assert(readyStop({...order,status:"not_delivered",driver_id:"driver"}));
 for(const patch of [{status:"pending_review"},{payment_method:"manual_upi"},{payment_method:"bank_transfer"},{subscription_id:"plan"},{plan_day:1},{payment_status:"unverified"}])
  assert(!readyStop({...order,...patch}));
 const checkout=read("checkout-app.js");
 assert.match(checkout,/cashOffered=methods.data\?\.cash===true/);
 assert.match(checkout,/method==="cash"&&\(plan!=="once"\|\|!cashOffered\)/);
 assert.match(read("owner-payments.js"),/cod_enabled:\$\("#codEnabled"\).checked/);
 assert.match(read("delivery-app.js"),/rpc\("complete_cash_delivery"/);
 assert.match(read("owner-app.js"),/rpc\("confirm_cash_handover"/);
});
test("driver cash is neither an unpaid customer bill nor an advance, including across month end",()=>{
 const {summarize,accountSheets}=bookRules();
 const base={kind:"invoice",order_id:"a",invoice_order:"a",serial_no:7,customer:"Test",area:"East",payment_method:"cash",amount:105,
  coupon:null,fee:5,credit:0,reward:0,gross:100,discount:0,issued_at:"2026-12-30T04:30:00Z",
  cash_collected_at:"2026-12-31T18:29:00Z",settled_at:"2026-12-31T18:30:01Z"};
 const days=[base,{...base,kind:"receipt",serial_no:8,issued_at:base.cash_collected_at,lines:[]}];
 const report=day=>summarize(days,[],[],day,day,"day");
 const approved=report("2026-12-30"),delivered=report("2026-12-31"),verified=report("2027-01-01");
 assert.equal(approved.balance,10500);assert.equal(approved.driverCash,0);assert.equal(approved.totals.earned,0);
 assert.equal(delivered.driverCash,10500);assert.equal(delivered.balance,0);assert.equal(delivered.advance,0);
 assert.equal(delivered.totals.received,0);assert.equal(delivered.totals.earned,10500);
 assert.equal(verified.driverCash,0);assert.equal(verified.totals.received,10500);assert.equal(verified.totals.earned,0);
 assert.equal(verified.advance,0);assert.equal(verified.methods.get("Cash"),10500);
 const sheets=Object.fromEntries(accountSheets(delivered));
 assert.equal(sheets["Cash handovers"][1].at(-1),105);
 assert.match(sheets["Delivery receipts"][1].at(-2),/owner check pending/);
 assert.equal(sheets["Delivery receipts"][1].at(-1),0);
 assert.equal(sheets.Payments.length,1);
 assert.equal(Object.fromEntries(accountSheets(verified))["Cash handovers"].length,1);
});
test("cash receipts prevent a second payment while the driver hands cash to the owner",()=>{
 const code=read("billing.js").replaceAll("export ","");
 const {cashText,paymentLabel}=new Function(code+";return {cashText,paymentLabel}")();
 const row={payment_method:"cash",payment_status:"cash_due",status:"delivered",cash_collected_at:"2026-12-27",amount:105};
 assert.match(cashText(row),/Do not pay again/);
 assert.match(paymentLabel(row),/owner check pending/);
 assert.match(cashText({...row,payment_status:"paid_cash"}),/Cash confirmed/);
 assert.match(cashText({...row,status:"not_delivered"}),/No cash was recorded/);
 assert.match(read("invoice-app.js"),/receipt\|\|d.settled_at\|\|d.cash_collected_at\?0/);
});

test("private Control Centre exposes only implemented switches",()=>{
 const page=read("owner.html"),owner=read("owner-app.js"),controls=read("owner-controls.js");
 assert.match(page,/data-tab="controls"/);
 for(const id of ["controlEmergency","controlRefresh","controlNoticeForm","controlHistory","controlExport"])assert.ok(page.includes('id="'+id+'"'));
 assert.match(owner,/location.hash==="#controls"/);assert.match(owner,/requireRole\("owner"\)/);
 for(const key of ["one_time_requests_enabled","subscription_requests_enabled","coupons_enabled","loyalty_earning_enabled","registration_open","upi_enabled","bank_enabled","cod_enabled"])assert.ok(controls.includes('"'+key+'"'));
 assert.doesNotMatch(read("account.html"),/tab-controls|owner_control_snapshot/);
 assert.match(controls,/p_key:"ordering_open",p_enabled:false/);
 assert.match(controls,/state=null;status\(err\(e\)/);
});
test("new request gates and immutable history are enforced by the database upgrade",()=>{
 const filename=fs.readdirSync(path.join(root,"supabase/migrations")).find(x=>x.endsWith("advanced_owner_controls.sql"));
 const sql=read("supabase/migrations/"+filename);
 for(const key of ["one_time_requests_enabled","subscription_requests_enabled","coupons_enabled","loyalty_earning_enabled"])assert.match(sql,new RegExp("add column "+key+" boolean not null default true"));
 assert.match(sql,/control_revision=p_revision/);assert.match(sql,/p.updated_at is distinct from p_revision/);
 assert.match(sql,/p_key='ordering_open' and p_enabled then raise exception/);
 assert.match(sql,/if not prefs.one_time_requests_enabled then raise exception/);
 assert.match(sql,/if not pref.subscription_requests_enabled then raise exception/);
 assert.match(sql,/if not prefs.coupons_enabled then raise exception/);
 assert.match(sql,/pref.loyalty_earning_enabled and total>0/);
 assert.match(sql,/owner_control_audit enable row level security/);
 assert.match(sql,/grant select on public.owner_control_audit to authenticated/);
 assert.match(sql,/if new.subscription_id is not null then return new/);
});
test("customer UI honours control gates without removing existing bills or reward redemption",()=>{
 const checkout=read("checkout-app.js"),account=read("account.html"),plan=read("plan-billing.js"),core=read("farm-core.js");
 assert.match(checkout,/settings.one_time_requests_enabled===false/);
 assert.match(checkout,/settings.subscription_requests_enabled===false/);
 assert.match(checkout,/settings.coupons_enabled===false/);
 assert.match(account,/showPlans\(subs,subscriptionOpen,user\.id,balance,resumeAllowed\)/);
 assert.match(plan,/earned:settings.loyalty_earning_enabled!==false/);
 assert.match(plan,/const used=Math.min\(net,Math.max\(0,balance\)\)/);
 assert.match(core,/box.textContent=value/);
});

test("business charges use integer paise, inclusive surge dates, opt-in and prepaid exemption",()=>{
 const source=read("plan-billing.js").replaceAll("export ","");
 const {orderExtras,deliveryCharge}=new Function(source+";return {orderExtras,deliveryCharge}")();
 const prefs={delivery_fee_enabled:false,handling_enabled:true,handling_fee:3.05,surge_enabled:true,surge_fee:7.25,surge_from:"2026-12-28",surge_until:"2026-12-30",donation_enabled:true,donation_amount:11.1};
 assert.deepEqual(orderExtras("once",prefs,"2026-12-28"),{handling:305,surge:725,donation:0});
 assert.deepEqual(orderExtras("once",prefs,"2026-12-30",true),{handling:305,surge:725,donation:1110});
 assert.deepEqual(orderExtras("once",prefs,"2026-12-31",true),{handling:305,surge:0,donation:1110});
 assert.deepEqual(orderExtras("monthly",prefs,"2026-12-28",true),{handling:0,surge:0,donation:0});
 assert.deepEqual(deliveryCharge("once",10000,500,prefs,"2026-12-28"),{fee:0,remaining:0});
 assert.match(read("checkout.html"),/id="donationOptIn"[^>]*type="checkbox"|type="checkbox"[^>]*id="donationOptIn"/);
 assert.doesNotMatch(read("checkout.html"),/<input[^>]*id="donationOptIn"[^>]*checked/);
});
test("verified contributions reconcile separately from sales, profit and driver cash",()=>{
 const {summarize,accountSheets}=bookRules(),day="2026-12-28",base={order_id:"a",amount:121,donation_amount:11,handling_fee:3,surge_fee:7,payment_method:"cash",issued_at:day,settled_at:"2026-12-29",cash_collected_at:day,lines:[]};
 const docs=[{...base,kind:"invoice"},{...base,kind:"receipt",invoice_order:"a"}];
 const e=[{kind:"distribution",amount:4,booked_on:"2026-12-29"},{kind:"donation_refund",amount:7,booked_on:"2026-12-30",invoice_order:"a"}];
 const r=summarize(docs,[],[],day,day,"day",e);
 assert.equal(r.totals.earned,11000);assert.equal(r.totals.profit,11000);assert.equal(r.driverCash,12100);assert.equal(r.donationBalance,0);
 const after=summarize(docs,[],[],day,"2026-12-29","day",e);
 assert.equal(after.totals.received,12100);assert.equal(after.totals.donationReceived,1100);assert.equal(after.totals.donationDistributed,400);assert.equal(after.donationBalance,700);assert.equal(after.totals.profit,11000);
 const close=summarize(docs,[],[],day,"2026-12-30","day",e);
 assert.equal(close.donationBalance,0);assert.equal(close.totals.donationRefunded,700);assert.equal(close.totals.profit,11000);
 assert.equal(Object.fromEntries(accountSheets(close))["Contribution journal"].length,3);
});

test("private FSSAI controls are separate from the public publication",()=>{
 const owner=read("owner.html"),home=read("index.html"),pub=read("fssai-public.js"),vault=read("owner-documents.js");
 assert.match(owner,/data-tab="documents"/);assert.match(owner,/id="publicationConfirm" required/);
 for(const id of ["fssaiNav","fssaiSection","fssaiFooter","fssaiDownload"])assert.match(home,new RegExp('id="'+id+'"[^>]*hidden'));
 assert.doesNotMatch(home,/owner-documents\.js|id="documentFields"/);
 assert.doesNotMatch(pub,/from\("business_documents"\)|createSignedUrl|localStorage|sessionStorage/);
 assert.doesNotMatch(vault,/createSignedUrl|localStorage|sessionStorage|upsert:true/);
 assert.match(vault,/cacheControl:"0",upsert:false/);
});
test("expiry classifications and public certificate rules fail closed",()=>{
 const code=read("document-rules.js").replaceAll("export ",""),{documentStatus,canPublish,publicCertificate}=new Function(code+";return {documentStatus,canPublish,publicCertificate}")();
 const today="2026-12-28",id="00000000-0000-4000-8000-000000000001",copy="certificate-copy/"+id+"/00000000-0000-4000-8000-000000000002.png";
 const cert={kind:"fssai",reference_number:"12345678901234",issued_on:today,expires_on:today};
 assert.ok(canPublish(cert,today));assert.ok(!canPublish({...cert,expires_on:null},today));assert.ok(!canPublish({...cert,archived_at:today},today));
 assert.equal(documentStatus(cert,today).label,"Expires today");
 assert.equal(documentStatus({...cert,expires_on:"2026-12-27"},today).tone,"danger");
 assert.equal(documentStatus({...cert,expires_on:"2027-02-25"},today).tone,"warn");
 assert.equal(documentStatus({...cert,expires_on:"2027-04-01"},today).tone,"good");
 const row={visible:true,document_id:id,license_number:cert.reference_number,issued_on:today,expires_on:today,copy_path:copy};
 assert.equal(publicCertificate(row,today).copy,copy);
 assert.equal(publicCertificate({...row,visible:false},today),null);
 assert.equal(publicCertificate(row,"2026-12-29"),null);
 assert.equal(publicCertificate({...row,copy_path:"private/"+id+".png"},today).copy,null);
 assert.equal(publicCertificate({...row,copy_path:"https://example.test/certificate.png"},today).copy,null);
});
test("weighted wheel renders server-selected result, with no browser-side draw",()=>{
 const code=read("reward-wheel.js").replaceAll("export ","");
 const wheel=new Function(code+";return {wheelSegments,wheelBackground,winningRotation};")();
 const x=wheel.wheelSegments([{id:1,weight:2},{id:2,weight:1}]);
 assert.equal(x[0].end,240);assert.equal(x[1].end,360);
 for(const seg of x){const rotation=wheel.winningRotation(811,seg);assert.ok(rotation>811);assert.ok(Math.abs((rotation+(seg.start+seg.end)/2)%360)<0.001);}
 assert.match(wheel.wheelBackground(x),/^conic-gradient/);
 const client=read("customer-rewards.js");
 assert.match(client,/spin_customer_reward/);assert.doesNotMatch(client,/Math\.random/);
 assert.match(client,/today_spin/);assert.match(client,/spinPreview/);
});
test("advanced rewards are owner-controlled, single claim, stock limited, and delivery visible",()=>{
 const sql=read("supabase/migrations/20261228014631_advanced_customer_rewards.sql");
 for(const key of ["spin_enabled","daily_enabled","membership_enabled","referral_enabled"])assert.match(sql,new RegExp(key+" boolean not null default false"));
 for(const key of ["reward_spin_once_day","reward_spin_retry","reward_daily_once_qualifier","reward_referral_once","security_invoker","owner_confirm_reward_gift","owner_review_referral"])assert.ok(sql.includes(key),key);
 assert.match(sql,/remaining=remaining-1/);
 assert.match(read("delivery-app.js"),/Free gift to include/);
 assert.match(read("owner-advanced-rewards.js"),/p_revision:config.revision/);
});
test('all pages resolve the same versioned authentication module before any module executes',()=>{
 const versions=new Set();
 for(const file of pages){
  const html=read(file),m=html.match(/<script type="importmap">([^<]+)<\/script>/);
  assert.ok(m && m.index<html.indexOf('type="module"'),file);
  versions.add(JSON.parse(m[1]).imports['./farm-core.js']);
 }
 assert.equal(versions.size,1);
});
console.log('Smoke checks passed:',assertions);
if(process.exitCode)process.exit(1);

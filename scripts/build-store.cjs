const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const {headers}=require("./security-headers.cjs");
function canonicalStore(env) {
  if (env.CONTEXT !== "production") return "";
  if (!env.URL) throw Error("Missing Netlify production site URL");
  const url = new URL(env.URL);
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password ||
      url.port || url.pathname !== "/" || url.search || url.hash ||
      !url.hostname.includes(".") || /(^|\.)github\.io$/i.test(url.hostname)) {
    throw Error("Invalid storefront URL");
  }
  url.protocol = "https:";
  return url.origin;
}
function build(env=process.env,out=path.join(root,"dist")) {
  const origin = canonicalStore(env);
  const pages = ["batch","invoice","index","area","account","register","owner","delivery","checkout","payment"].map(n=>n+".html");
  const modules = ["account-security","owner-highlight","farm-faq","service-ui","service-owner","owner-compliance","service-account","service-studio","service-tax","bank-review","farm-brand","health-client","owner-ops","product-margin","care","care-policy","team-desk","route-plan","customer-eta","owner-home","shop-layout","groceries","owner-farm","farm-planning","batch","owner-purchases","owner-suppliers","extra-milk","bottles","owner-bottles","family","owner-family","whatsapp","language","telugu","billing","bill-history","invoice-app","accounting","owner-books","workbook","customer-inbox","support","dispatch","owner-dispatch","delivery-photo","area-app","area-map","area-desk","farm-core","pwa","staff-access","farm-art","farm-menu","logo-live","daily-video","catalog-live","combo-shop","owner-combos","product-reviews","customer-reviews","owner-reviews",
    "village-photos","owner-app","owner-charges","owner-documents","document-rules","fssai-public","owner-controls","owner-rewards","owner-advanced-rewards","customer-rewards","occasion-gifts","offer-display","reward-wheel","owner-delivery","owner-staff","owner-payments","owner-launch","owner-delivery-review","owner-opening-stock","owner-plan-review","owner-pack-review","delivery-app","payment-app","checkout-app","plan-billing"].map(n=>n+".js");
  const files = [...pages, ...modules, "product-brand.css", "services.css", "operations.css", "care.css", "team.css", "family.css", "farm-ops.css", "home-menu.css", "supplier.css", "whatsapp.css", "language.css", "portal.css", "pwa.css", "sw.js", "manifest.webmanifest", "owner.webmanifest", "delivery.webmanifest", "offline.html"];
  fs.rmSync(out, {recursive:true, force:true});
  fs.mkdirSync(out);
  for (const file of files) fs.copyFileSync(path.join(root,file),path.join(out,file));
  fs.cpSync(path.join(root,"assets"),path.join(out,"assets"),{recursive:true});
  // Plain static hosting still works if the first-party install routes are unavailable.
  fs.copyFileSync(path.join(root,"manifest.webmanifest"),path.join(out,"farm-app.webmanifest"));
  fs.copyFileSync(path.join(root,"assets/install/icon-192.png"),path.join(out,"apple-touch-icon.png"));
  const src=fs.readFileSync(path.join(root,"store-host.js"),"utf8");
  if (!src.includes('export const storeOrigin = "";')) throw Error("Missing storefront origin placeholder");
  fs.writeFileSync(path.join(out,"store-host.js"),src.replace('export const storeOrigin = "";','export const storeOrigin = '+JSON.stringify(origin)+';'));
  // Netlify supplies the revision when it builds a verified source checkout.
  const marker=path.join(root,"deploy-revision.txt");
  const revision=env.COMMIT_REF|| (fs.existsSync(marker)?fs.readFileSync(marker,"utf8").trim():"");
  if (/^[0-9a-f]{40}$/.test(revision)) {
    fs.writeFileSync(path.join(out,"release.json"),JSON.stringify({...require("../release-contract.json"),sha:revision}));
  }
  fs.writeFileSync(path.join(out,"_headers"),headers(out,files.filter(f=>f.endsWith(".html"))));
  // Check the actual published modules, including imports in HTML scripts.
  for (const file of files) {
    const body=fs.readFileSync(path.join(out,file),"utf8");
    for (const [,name] of body.matchAll(/(?:from\s+|src=|href=)["'](?:\.\/)?([\w-]+\.(?:js|html|css))(?:[?#][^"']*)?["']/g)) {
      if(!fs.existsSync(path.join(out,name)))throw Error(file+" references missing "+name);
    }
  }
  console.log(origin ? "Production build for "+origin : "Preview build with checkout disabled");
}
module.exports = {canonicalStore,build};
if (require.main === module) build();

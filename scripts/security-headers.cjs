const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");

// Calculate hashes from the final HTML. A changed inline script must ship with a matching policy.
function headers(out,pages){
 const hashes=new Set();
 for(const page of pages){
  const html=fs.readFileSync(path.join(out,page),"utf8").replace(/\r\n?/g,"\n");
  for(const [,attrs,body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
   if(!body.trim()||/\bsrc\s*=/i.test(attrs))continue;
   hashes.add("'sha256-"+createHash("sha256").update(body,"utf8").digest("base64")+"'");
  }
 }
 const project="vtvephfhepofkqvvsjwz.supabase.co";
 const policy=[
  "default-src 'none'","base-uri 'self'","object-src 'none'","frame-ancestors 'none'","form-action 'none'",
  "script-src 'self' https://esm.sh "+[...hashes].join(' '),"script-src-attr 'none'",
  "style-src 'self' 'unsafe-inline'","font-src 'self' data:","img-src 'self' data: blob: https:",
  "media-src 'self' https: blob:","manifest-src 'self' blob:","worker-src 'self'",
  "frame-src https://www.youtube-nocookie.com",
  "connect-src 'self' https://"+project+" wss://"+project+" https://api.github.com https://tile.openstreetmap.org",
  "upgrade-insecure-requests"
 ].join("; ");
 const lines=["/*","  Content-Security-Policy: "+policy,
  "  X-Content-Type-Options: nosniff","  X-Frame-Options: DENY","  Referrer-Policy: strict-origin",
  "  Permissions-Policy: geolocation=(self), camera=(), microphone=(), payment=()",
  "  X-DNS-Prefetch-Control: off","  Strict-Transport-Security: max-age=31536000",
  "  Cache-Control: no-cache, max-age=0, must-revalidate"];
 for(const name of ["account","register","owner","delivery","checkout","payment","invoice","area"]){
  for(const suffix of ["",".html","/"]){
   lines.push("/"+name+suffix,"  Cache-Control: private, no-store","  X-Robots-Tag: noindex, nofollow, noarchive");
  }
 }
 for(const file of ["owner.webmanifest","delivery.webmanifest","sw.js"]){
  lines.push("/"+file,"  X-Robots-Tag: noindex, nofollow");
 }
 return lines.join("\n")+"\n";
}
module.exports={headers};

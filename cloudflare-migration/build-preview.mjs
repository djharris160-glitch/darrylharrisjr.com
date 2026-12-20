// Isolated Cloudflare Pages staging build. Never deploy this branch to a live domain.
// Runs only when selected explicitly as the Pages build command.
// All HTTP requests are fail-closed; no real forms, billing, OAuth, or publishing.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const config = {
  "repo": "darrylharrisjr.com",
  "project": "darrylharrisjr",
  "source": "site",
  "files": [
    "index.html",
    "404.html",
    "chapter-1.pdf",
    "favicon.svg",
    "sitemap.xml"
  ],
  "dirs": [
    "about",
    "book",
    "contact",
    "free-chapter",
    "images",
    "message-sent",
    "order-confirmed",
    "privacy",
    "shipping-returns",
    "speaking",
    "thanks"
  ],
  "required": [
    "index.html",
    "contact/index.html",
    "book/index.html",
    "free-chapter/index.html",
    "sitemap.xml"
  ],
  "routes": {
    "/merch": "https://www.wearwhynotme.com/",
    "/merch/*": "https://www.wearwhynotme.com/"
  },
  "notes": [
    "Netlify form replacements and historic submissions",
    "Stripe signed-copy checkout and return URLs",
    "301 merch redirects"
  ]
};
const source=path.resolve(config.source);
const out=path.resolve('dist-cloudflare');
assert.notEqual(source,out);
if (config.build) {
  execFileSync('npm',['test'],{stdio:'inherit'});
  execFileSync('npm',['run','build'],{stdio:'inherit'});
}
fs.rmSync(out,{recursive:true,force:true});
fs.mkdirSync(out,{recursive:true});
const allowedExt = new Set(['.html','.css','.js','.mjs','.png','.jpg','.jpeg','.webp','.gif','.svg','.ico','.avif','.woff','.woff2','.ttf','.pdf','.xml','.txt','.webmanifest']);
const denyPart=/^(?:\.|node_modules$|netlify$|logs?$|scripts?$|content$|partials$|lib$|docs?$|drafts?$|private$|backups?$|pending$|config$|functions?$|tests?$|secrets?$)/i;
const copied=[];
function copy(rel){
 const src=path.join(source,rel), dest=path.join(out,rel);
 if(rel.split('/').some(part=>denyPart.test(part)))return;
 if(!fs.existsSync(src))return;
 const s=fs.lstatSync(src);
 if(s.isSymbolicLink())throw new Error('Symlink not allowed: '+rel);
 if(s.isDirectory()){for(const entry of fs.readdirSync(src))copy(rel+'/'+entry);return;}
 if(!s.isFile() || !allowedExt.has(path.extname(rel).toLowerCase()))return;
 if(/(?:^|[.\-_])(?:backup|draft|private|secret|test|template)(?:[.\-_]|$)/i.test(path.basename(rel)))return;
 fs.mkdirSync(path.dirname(dest),{recursive:true});
 fs.copyFileSync(src,dest);copied.push(rel);
}
for(const rel of [...config.files,...config.dirs])copy(rel);
for(const rel of config.required)assert(copied.includes(rel),'Missing required publish asset: '+rel);
assert(!copied.some(x=>x.split('/').some(p=>denyPart.test(p))));
fs.writeFileSync(path.join(out,'robots.txt'),'User-agent: *\nDisallow: /\n');

// Validate actual generated content, sitemap targets, and form contracts before upload.
const host="darrylharrisjr.com";
const origin='https://'+host;
const exists=(name)=>copied.includes(name);
function resolvedAsset(route){
  let rel=decodeURIComponent(route).replace(/^\/+/,'');
  if(rel.split('/').some(part=>part==='..'||part==='.')||rel.includes('\\'))return null;
  const variants=rel.endsWith('/')||!rel?[rel+'index.html']:[rel,rel+'.html',rel+'/index.html'];
  return variants.find(exists)||null;
}
const read=(name)=>fs.readFileSync(path.join(out,name),'utf8');
const pages=[...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1].replace(/&amp;/g,'&'));
assert(pages.length>0,'Empty sitemap');
let canonicals=0;
for (const link of pages){
 const u=new URL(link);
 assert.equal(u.origin,origin,'Unexpected sitemap domain');
 const asset=resolvedAsset(u.pathname);
 assert(asset,'Missing sitemap asset: '+u.pathname);
 if(asset.endsWith('.html')){
   const html=read(asset);
   const tag=(html.match(/<link\b[^>]*\brel=["']canonical["'][^>]*>/i)||[])[0]||'';
   const val=(tag.match(/\bhref=["']([^"']+)["']/i)||[])[1];
   assert.equal(val,u.href,'Canonical mismatch: '+asset);
   assert(!/<meta\b[^>]*\bname=["']robots["'][^>]*\bcontent=["'][^"']*\bnoindex\b/i.test(html),'Sitemap includes a noindex HTML page: '+asset);
   canonicals++;
 }
}
const formChecks=[];
function formContract(file,name,action,fields){
 const html=read(file);
 const forms=[...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gi)].map(m=>m[0]);
 const candidate=forms.find(f=>new RegExp('\\bname=["\\x27]'+name+'["\\x27]','i').test(f));
 assert(candidate,'Missing form '+name+' in '+file);
 if(action)assert(candidate.includes('action="'+action+'"'),'Incorrect form destination for '+file);
 for(const field of fields)assert(new RegExp('\\bname=["\\x27]'+field+'["\\x27]','i').test(candidate),'Missing '+field+' in '+file);
 formChecks.push(name);
}
let checkoutLinks=0;
formContract('index.html','chapter-1','/thanks/',['form-name','bot-field','first_name','email']);
formContract('free-chapter/index.html','chapter-1','/thanks/',['form-name','bot-field','first_name','email']);
formContract('contact/index.html','contact','/message-sent/',['form-name','bot-field','name','email','topic','message']);
formContract('speaking/index.html','speaking','/message-sent/',['form-name','bot-field','name','email','message','organization','event_date']);
assert(exists('chapter-1.pdf'));assert(read('thanks/index.html').includes('/chapter-1.pdf'));
const links=[...read('book/index.html').matchAll(/href="(https:\/\/buy\.stripe\.com\/[^"]+)"/g)].map(m=>m[1]);
checkoutLinks=new Set(links).size;assert.equal(checkoutLinks,2);
assert.equal(config.routes['/merch'],'https://www.wearwhynotme.com/');
assert.equal(config.routes['/merch/*'],'https://www.wearwhynotme.com/');
execFileSync(process.execPath,['cloudflare-migration/form-candidate.mjs'],{stdio:'inherit'});
const audit={sitemapUrls:pages.length,canonicals,formContracts:formChecks.length,checkoutLinks,redirectTargets:Object.keys(config.routes).length};
console.log('CONTENT AUDIT PASS: '+JSON.stringify(audit));

const manifest={project:config.project,mode:'staging',visibility:'locked',liveWrites:false,assetCount:copied.length,requiredAssets:config.required.length,audit};
const worker=`const manifest=${JSON.stringify(manifest)};
const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; form-action 'none'"};
export default {
 async fetch(request,env){
  const u=new URL(request.url);
  if (request.method==='GET' && u.pathname==='/__migration-health') {
   let assets=false;
   try { const r=await env.ASSETS.fetch(new Request(new URL('/',u))); assets=r.ok && (r.headers.get('content-type')||'').includes('text/html'); } catch {}
   return Response.json({...manifest,assets},{status:assets?200:503,headers});
  }
  if (request.method==='GET' && u.pathname==='/robots.txt')return new Response('User-agent: *\\nDisallow: /\\n',{headers:{...headers,'Content-Type':'text/plain'}});
  return new Response('Migration preview locked. No live submissions or service calls.',{status:403,headers:{...headers,'Content-Type':'text/plain'}});
 }
};`;
fs.writeFileSync(path.join(out,'_worker.js'),worker);
fs.writeFileSync(path.join(out,'_routes.json'),JSON.stringify({version:1,include:['/*'],exclude:[]}));
fs.writeFileSync(path.join(out,'_headers'),'/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Cache-Control: no-store\n  X-Content-Type-Options: nosniff\n');
const module=await import('data:text/javascript;base64,'+Buffer.from(worker).toString('base64'));
const mock={ASSETS:{fetch:async()=>new Response('<html>fixture</html>',{headers:{'content-type':'text/html'}})}};
const base='https://staging.invalid';
for(const [route,method] of [['/','GET'],['/index.html','GET'],['/api/publish','POST'],['/oauth/token','POST'],['/mcp','GET'],['/hoa/demo','GET'],['/contact','POST'],['/merch','GET']]){
 const response=await module.default.fetch(new Request(base+route,{method}),mock);
 assert.equal(response.status,403);
 assert.match(response.headers.get('X-Robots-Tag'),/noindex/);
}
const health=await module.default.fetch(new Request(base+'/__migration-health'),mock);
assert.equal(health.status,200);
const report=await health.json();
assert.equal(report.liveWrites,false);assert.equal(report.assets,true);assert.equal(report.visibility,'locked');
const robots=await module.default.fetch(new Request(base+'/robots.txt'),mock);
assert.match(await robots.text(),/Disallow: \//);
console.log('FAIL-CLOSED staging self-tests passed; copied '+copied.length+' approved assets; no source, logs, drafts, credentials, or production configuration copied.');

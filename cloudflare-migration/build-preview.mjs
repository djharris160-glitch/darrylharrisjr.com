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
const manifest={project:config.project,mode:'staging',visibility:'locked',liveWrites:false,assetCount:copied.length,requiredAssets:config.required.length};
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

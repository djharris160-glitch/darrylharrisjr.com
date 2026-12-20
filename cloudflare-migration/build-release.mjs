// Offline production candidate build. Only invoke in a separately approved release project.
// Existing preview and live deploy commands are unchanged. Activation defaults to locked.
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
const out=path.resolve('dist-cloudflare-release');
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

const releaseConfig={"site":"darrylharrisjr","host":"darrylharrisjr.com","robots":"User-agent: *\nAllow: /\nSitemap: https://darrylharrisjr.com/sitemap.xml\n","redirects":{"/merch":"https://www.wearwhynotme.com/"},"rewrites":{},"noIndexPaths":["/thanks","/message-sent","/order-confirmed"]};
releaseConfig.robots=fs.readFileSync("site/robots.txt",'utf8');
assert(releaseConfig.robots.includes('Sitemap: https://'+releaseConfig.host+'/sitemap.xml'),'Missing original robots sitemap');
const moduleText=fs.readFileSync('cloudflare-migration/form-candidate.mjs','utf8').split('export async function selfTest')[0].replace(/^import .*;$/gm,'').replace('export async function handleForm','async function handleForm');
const extension=moduleText;
const instantiate='export default makeRelease({...releaseConfig,handleForm});';
const common=fs.readFileSync('cloudflare-migration/site-release.mjs','utf8');
const bundle=common+'\n'+extension+'\nconst releaseConfig='+JSON.stringify(releaseConfig)+';\n'+instantiate+'\n';
fs.writeFileSync(path.join(out,'_worker.js'),bundle);
fs.writeFileSync(path.join(out,'_routes.json'),JSON.stringify({version:1,include:['/*'],exclude:[]}));
// robots.txt remains locked at the static asset level. Only the activated canonical Worker can serve original robots.
console.log('RELEASE CANDIDATE BUILD: '+config.project+'; '+copied.length+' approved assets; no automatic activation.');


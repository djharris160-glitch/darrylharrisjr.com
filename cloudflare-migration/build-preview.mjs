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
const worker="const manifest="+JSON.stringify(manifest)+";\n"+"const audience=\"8c2fc2fd2c8be617176b69755fe5195e2ec7e87f096c909e7ef3abe988c903f5\";\nconst consoleFixture=\"migration-test-author-001\";\nconst formCandidate=(()=>{\n// Candidate form transport: no live storage or notification is configured.\n// Staging must call with its default disabled state; tests inject in-memory capture.\n\n\nconst schemas={\n  \"chapter-1\": {\n    \"path\": [\n      \"/thanks/\",\n      \"/thanks\"\n    ],\n    \"success\": \"/thanks/\",\n    \"required\": [\n      \"first_name\",\n      \"email\"\n    ],\n    \"optional\": [],\n    \"honeypot\": \"bot-field\",\n    \"fixture\": {\n      \"first_name\": \"Test\",\n      \"email\": \"fixture@example.invalid\"\n    }\n  },\n  \"contact\": {\n    \"path\": [\n      \"/message-sent/\",\n      \"/message-sent\"\n    ],\n    \"success\": \"/message-sent/\",\n    \"required\": [\n      \"name\",\n      \"email\",\n      \"topic\",\n      \"message\"\n    ],\n    \"optional\": [],\n    \"honeypot\": \"bot-field\",\n    \"fixture\": {\n      \"name\": \"Test Person\",\n      \"email\": \"fixture@example.invalid\",\n      \"topic\": \"General question\",\n      \"message\": \"Synthetic contact validation\"\n    }\n  },\n  \"speaking\": {\n    \"path\": [\n      \"/message-sent/\",\n      \"/message-sent\"\n    ],\n    \"success\": \"/message-sent/\",\n    \"required\": [\n      \"name\",\n      \"email\",\n      \"message\"\n    ],\n    \"optional\": [\n      \"organization\",\n      \"event_date\"\n    ],\n    \"honeypot\": \"bot-field\",\n    \"fixture\": {\n      \"name\": \"Test Person\",\n      \"email\": \"fixture@example.invalid\",\n      \"message\": \"Synthetic speaking validation\",\n      \"organization\": \"Fixture group\",\n      \"event_date\": \"March 12, 2027\"\n    }\n  }\n};\nconst headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};\nconst reply=(status,data)=>Response.json(data,{status,headers});\nasync function handleForm(request,{enabled=false,capture=null}={}){\n if(!enabled||typeof capture!=='function')return reply(503,{ok:false,error:'Form transport disabled'});\n if(request.method!=='POST')return reply(405,{ok:false,error:'POST required'});\n const u=new URL(request.url);\n const origin=request.headers.get('origin');\n if((origin&&origin!==u.origin)||request.headers.get('sec-fetch-site')==='cross-site')return reply(403,{ok:false,error:'Cross-site submission'});\n if(!(request.headers.get('content-type')||'').toLowerCase().startsWith('application/x-www-form-urlencoded'))return reply(415,{ok:false,error:'Unsupported form encoding'});\n const max=16384;\n if(Number(request.headers.get('content-length'))>max)return reply(413,{ok:false,error:'Submission too large'});\n const reader=request.body?.getReader();\n if(!reader)return reply(400,{ok:false,error:'Empty submission'});\n const chunks=[];let size=0;\n while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();return reply(413,{ok:false,error:'Submission too large'});}chunks.push(value);}\n const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.length;}\n const params=new URLSearchParams(new TextDecoder().decode(bytes));\n const values=Object.create(null);\n for(const [key,value] of params){if(Object.hasOwn(values,key))return reply(400,{ok:false,error:'Duplicate field'});values[key]=value.trim();}\n const name=values['form-name'];\n if(!Object.hasOwn(schemas,name))return reply(400,{ok:false,error:'Unknown form'});\n const schema=schemas[name];\n if(!schema.path.includes(u.pathname))return reply(404,{ok:false,error:'Unknown form route'});\n const success=()=>schema.jsonPath===u.pathname?reply(200,{ok:true}):new Response(null,{status:303,headers:{...headers,Location:schema.success}});\n if(values[schema.honeypot])return success();\n const allowed=new Set(['form-name',schema.honeypot,...schema.required,...schema.optional]);\n for(const key of Object.keys(values)){if(!allowed.has(key))return reply(400,{ok:false,error:'Unexpected field'});}\n for(const key of schema.required){if(!values[key])return reply(422,{ok:false,error:'Required field missing'});}\n if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(values.email)||values.email.length>254)return reply(422,{ok:false,error:'Invalid email'});\n const fields=Object.create(null);\n for(const key of [...schema.required,...schema.optional]){\n  if(values[key]&&values[key].length>(['message','comments','features-of-interest'].includes(key)?4000:300))return reply(422,{ok:false,error:'Field too long'});\n  if(values[key])fields[key]=values[key];\n }\n try { const saved=await capture({site:\"darrylharrisjr\",form:name,fields});if(!saved)return reply(503,{ok:false,error:'Unable to save submission'}); }\n catch{return reply(503,{ok:false,error:'Unable to save submission'});}\n return success();\n}\n\nreturn {schemas,handleForm};\n})();\nconst textEncoder=new TextEncoder();\nconst issuer='https://empty-glitter-3ac3.cloudflareaccess.com';\nconst decode64=(value)=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'=')),c=>c.charCodeAt(0));\nconst json64=(value)=>JSON.parse(new TextDecoder().decode(decode64(value)));\nlet keyCache=null;\nfunction accessToken(request){\n const assertion=request.headers.get('Cf-Access-Jwt-Assertion');\n const cookies=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith('CF_Authorization='));\n return assertion||(cookies.length===1?cookies[0].slice('CF_Authorization='.length):null);\n}\nasync function csrfFor(request){\n const token=accessToken(request);\n if(!token)return null;\n const bytes=await crypto.subtle.digest('SHA-256',textEncoder.encode('staging-form-csrf-v1|'+new URL(request.url).origin+'|'+token));\n return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');\n}\nasync function readCsrf(request){\n if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/x-www-form-urlencoded'))return null;\n if(Number(request.headers.get('Content-Length'))>512)return null;\n const reader=request.body?.getReader();if(!reader)return null;\n let body='',size=0;\n while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>512){await reader.cancel();return null;}body+=new TextDecoder().decode(value);}\n const params=new URLSearchParams(body);\n if([...params].length!==1||!params.has('csrf'))return null;\n return params.get('csrf');\n}\nasync function accessStatus(request){\n let stage='request';\n try{\n  const u=new URL(request.url),root=manifest.project+'-migration-preview.pages.dev';\n  if(u.hostname!==root&&!u.hostname.endsWith('.'+root))return 'hostname';\n  stage='session';\n  const token=accessToken(request);\n  if(!token||token.length>16000)return 'session';\n  stage='format';\n  const [head,body,sig,...rest]=token.split('.');\n  if(rest.length||!head||!body||!sig)return 'format';\n  const h=json64(head),p=json64(body),now=Math.floor(Date.now()/1000);\n  if(h.alg!=='RS256'||typeof h.kid!=='string'||h.kid.length>128)return 'algorithm';\n  if(p.iss!==issuer)return 'issuer';\n  if(!(Array.isArray(p.aud)?p.aud.includes(audience):p.aud===audience))return 'audience';\n  if(!Number.isFinite(p.exp)||p.exp<=now||(p.nbf!==undefined&&(!Number.isFinite(p.nbf)||p.nbf>now)))return 'time';\n  if(typeof p.email!=='string'||!p.email.includes('@'))return 'identity';\n  stage='key-service';\n  // Read current signing keys from the configured Access issuer; failures stay closed.\n  let verificationKeys;\n  if(keyCache&&keyCache.exp>now&&keyCache.keys.some(k=>k.kid===h.kid)){\n    verificationKeys=keyCache.keys;\n  }else{\n    try{\n      const res=await fetch(issuer+'/cdn-cgi/access/certs',{redirect:'error'});\n      if(!res.ok)throw new Error('Key service unavailable');\n      const data=await res.json();\n      if(!Array.isArray(data.keys))throw new Error('Invalid key service response');\n      keyCache={keys:data.keys,exp:now+300};\n      verificationKeys=data.keys;\n    }catch{\n      return 'key-service';\n    }\n  }\n  const jwk=verificationKeys.find(k=>k.kid===h.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256'));\n  if(!jwk)return 'key-id';\n  stage='signature';\n  const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);\n  return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode64(sig),textEncoder.encode(head+'.'+body))?'ok':'signature';\n }catch{return stage;}\n}\nconst lockedHeaders={'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':\"default-src 'none'; frame-ancestors 'none'; form-action 'none'\"};\nconst smokeHeaders={...lockedHeaders,'Referrer-Policy':'same-origin','Content-Type':'text/html; charset=utf-8','Content-Security-Policy':\"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'\"};\nasync function notifySiteFixture(env){\n try{\n  if(!env.NOTIFICATION_TEST)return false;\n  const response=await env.NOTIFICATION_TEST.fetch(new Request('https://notification-service.invalid/__pages-notify-smoke',{method:'POST',headers:{'Content-Type':'application/json','X-Migration-Fixture':'pages-form-notify-v1'},body:JSON.stringify({site:manifest.project})}));\n  if(!response.ok)return false;\n  const data=await response.json();\n  const names=Object.keys(formCandidate.schemas);\n  return data?.ok===true&&data?.testOnly===true&&data?.site===manifest.project&&data?.notificationAccepted===true&&Array.isArray(data.forms)&&data.forms.length===names.length&&names.every(n=>data.forms.includes(n));\n }catch{return false;}\n}\nasync function getNotificationReady(env){\n try{\n  if(!env.NOTIFICATION_TEST)return false;\n  const r=await env.NOTIFICATION_TEST.fetch(new Request('https://notification-service.invalid/__health'));\n  if(!r.ok)return false;\n  const d=await r.json();\n  const db=manifest.project==='darrylharrisjr'?d.author:d.dj;\n  return d.mode==='staging'&&d.liveWrites===false&&d.emailsEnabled===true&&db?.testOnly===true;\n }catch{return false;}\n}\n// Authenticated preview only. Preserve noindex and deny all browser form submissions,\n// third-party calls and access to source/private files. Never publish this build to a custom domain.\nconst previewHeaders={...lockedHeaders,'X-Frame-Options':'DENY','Content-Security-Policy':\"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; media-src 'self' data:; connect-src 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'\"};\nasync function previewAsset(request,env){\n const u=new URL(request.url);\n let decoded;try{decoded=decodeURIComponent(u.pathname);}catch{return new Response('Not found',{status:404,headers:lockedHeaders});}\n if(decoded.includes('\\\\')||decoded.split('/').some(p=>p==='..'||p==='.'||p.startsWith('.')||/^_(worker|routes|headers|redirects)/i.test(p)||/^(netlify|logs|config|content|scripts|private|drafts|lib)$/i.test(p)))return new Response('Not found',{status:404,headers:lockedHeaders});\n if(decoded==='/merch'||decoded.startsWith('/merch/'))return new Response(null,{status:301,headers:{...lockedHeaders,Location:'https://www.wearwhynotme.com/'}});\n const r=await env.ASSETS.fetch(new Request(u,{method:request.method}));\n const headers=new Headers(r.headers);\n for(const [k,v] of Object.entries(previewHeaders))headers.set(k,v);\n headers.delete('Set-Cookie');\n return new Response(request.method==='HEAD'||[204,205,304].includes(r.status)?null:r.body,{status:r.status,headers});\n}\nasync function isPreviewOwner(request){\n try {\n  const token=accessToken(request);if(!token)return false;\n  const p=json64(token.split('.')[1]);\n  if(!['djharris160@gmail.com','teamharris09@gmail.com'].includes(String(p.email).toLowerCase()))return false;\n  return (await accessStatus(request))==='ok';\n }catch{return false;}\n}\nasync function smokeTest(request,env){\n const u=new URL(request.url);\n const csrf=await csrfFor(request);\n if(!csrf)return new Response('Forbidden',{status:403,headers:lockedHeaders});\n if(request.method==='GET')return new Response('<!doctype html><meta name=\"viewport\" content=\"width=device-width\"><h1>Private migration test</h1><p>Run fixed synthetic form fixtures against the staging database and send a single test-only receipt to the verified owner inbox. No real submissions.</p><form method=\"POST\"><input type=\"hidden\" name=\"csrf\" value=\"'+csrf+'\"><button>Run database form tests</button></form>',{headers:smokeHeaders});\n if(request.method!=='POST'||request.headers.get('Origin')!==u.origin||request.headers.get('sec-fetch-site')==='cross-site')return new Response('Forbidden: request origin',{status:403,headers:lockedHeaders});\n const submitted=await readCsrf(request);\n if(!submitted||submitted.length!==csrf.length||submitted!==csrf)return new Response('Forbidden: form authenticity',{status:403,headers:lockedHeaders});\n const results=[];\n try{\n   for(const [name,schema] of Object.entries(formCandidate.schemas)){\n     const id='runtime-fixture-v1-'+name;\n     const params=new URLSearchParams({'form-name':name,...schema.fixture});\n     const sub=new Request(new URL(schema.path[0],u),{method:'POST',headers:{'Origin':u.origin,'Content-Type':'application/x-www-form-urlencoded'},body:params});\n     const response=await formCandidate.handleForm(sub,{enabled:true,capture:async(row)=>{\n       if(row.form!==name||row.fields.email!=='fixture@example.invalid')return false;\n       const payload=JSON.stringify({test:true,fields:row.fields});\n       const prior=await env.FORMS_DB.prepare('SELECT form,payload,test_only FROM submissions WHERE id=?').bind(id).first();\n       if(!prior)await env.FORMS_DB.prepare('INSERT OR IGNORE INTO submissions(id,form,payload,test_only) VALUES (?,?,?,1)').bind(id,name,payload).run();\n       const stored=await env.FORMS_DB.prepare('SELECT form,payload,test_only FROM submissions WHERE id=?').bind(id).first();\n       return stored?.form===name&&stored?.payload===payload&&stored?.test_only===1;\n     }});\n     const expected=schema.jsonPath===schema.path[0]?200:303;\n     const redirect=response.status!==303||response.headers.get('location')===schema.success;\n     results.push({form:name,pass:response.status===expected&&redirect,status:response.status});\n   }\n }catch{return Response.json({ok:false,error:'Staging database unavailable'},{status:503,headers:lockedHeaders});}\n const storagePassed=results.length>0&&results.every(x=>x.pass);\n const notificationAccepted=storagePassed&&await notifySiteFixture(env);\n const ok=storagePassed&&notificationAccepted;\n return Response.json({ok,testOnly:true,results,storagePassed,notificationAccepted,liveWrites:false},{status:ok?200:503,headers:lockedHeaders});\n}\nasync function getDbReady(env){\n try{\n  const fixture=await env.FORMS_DB.prepare('SELECT test_only FROM submissions WHERE id=?').bind(consoleFixture).first();\n  return fixture?.test_only===1;\n }catch{return false;}\n}\nexport default {\n async fetch(request,env){\n  const u=new URL(request.url);\n  if(request.method==='GET'&&u.pathname==='/__migration-health'){\n   let assets=false;\n   try{const r=await env.ASSETS.fetch(new Request(new URL('/',u)));assets=r.ok&&(r.headers.get('content-type')||'').includes('text/html');}catch{}\n   const stagingDatabase=await getDbReady(env);\n   const stagingNotifications=await getNotificationReady(env);\n   return Response.json({...manifest,assets,stagingDatabase,stagingNotifications,ownerPreview:true},{status:assets&&stagingDatabase&&stagingNotifications?200:503,headers:lockedHeaders});\n  }\n  if(request.method==='GET'&&u.pathname==='/robots.txt')return new Response('User-agent: *\\nDisallow: /\\n',{headers:{...lockedHeaders,'Content-Type':'text/plain'}});\n  if(u.pathname==='/__migration-smoke'){\n   const status=await accessStatus(request);\n   if(status==='ok')return smokeTest(request,env);\n   // Coarse failure class only; no session contents or personal data are returned or logged.\n   return new Response('Migration test locked. Access validation: '+status,{status:403,headers:{...lockedHeaders,'Content-Type':'text/plain'}});\n  }\n  if(['GET','HEAD'].includes(request.method)&&await isPreviewOwner(request))return previewAsset(request,env);\n  return new Response('Migration preview locked. No live submissions or service calls.',{status:403,headers:{...lockedHeaders,'Content-Type':'text/plain'}});\n }\n};";
fs.writeFileSync(path.join(out,'_worker.js'),worker);
fs.writeFileSync(path.join(out,'_routes.json'),JSON.stringify({version:1,include:['/*'],exclude:[]}));
fs.writeFileSync(path.join(out,'_headers'),'/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Cache-Control: no-store\n  X-Content-Type-Options: nosniff\n');
const module=await import('data:text/javascript;base64,'+Buffer.from(worker).toString('base64'));
const fixtureRows=new Map();let notifyCalls=0;
const expectedForms=["chapter-1","contact","speaking"];
const mock={ASSETS:{fetch:async()=>new Response('<html>fixture</html>',{headers:{'content-type':'text/html'}})},FORMS_DB:{prepare:(sql)=>({bind:(id,form,payload)=>({first:async()=>sql.startsWith('SELECT test_only')?{test_only:1}:fixtureRows.get(id)||null,run:async()=>{assert(sql.startsWith('INSERT OR IGNORE'));fixtureRows.set(id,{form,payload,test_only:1});}})})},NOTIFICATION_TEST:{fetch:async(request)=>{const u=new URL(request.url);if(u.pathname==='/__health')return Response.json({mode:'staging',liveWrites:false,emailsEnabled:true,author:{testOnly:true},dj:{testOnly:true}});assert.equal(u.pathname,'/__pages-notify-smoke');assert.equal(request.method,'POST');assert.equal(request.headers.get('X-Migration-Fixture'),'pages-form-notify-v1');assert.deepEqual(await request.json(),{site:"darrylharrisjr"});notifyCalls++;return Response.json({ok:true,testOnly:true,site:"darrylharrisjr",forms:expectedForms,notificationAccepted:true});}}};
const base='https://staging.invalid';
for(const [route,method] of [['/','GET'],['/index.html','GET'],['/api/publish','POST'],['/oauth/token','POST'],['/mcp','GET'],['/hoa/demo','GET'],['/contact','POST'],['/merch','GET']]){
 const response=await module.default.fetch(new Request(base+route,{method}),mock);
 assert.equal(response.status,403);
 assert.match(response.headers.get('X-Robots-Tag'),/noindex/);
}
const health=await module.default.fetch(new Request(base+'/__migration-health'),mock);
assert.equal(health.status,200);
const report=await health.json();
assert.equal(report.stagingDatabase,true);assert.equal((await module.default.fetch(new Request(base+'/__migration-smoke'),mock)).status,403);assert.equal((await module.default.fetch(new Request(base+'/__migration-smoke',{method:'POST',headers:{'Origin':base}}),mock)).status,403);assert.equal(report.liveWrites,false);assert.equal(report.assets,true);assert.equal(report.visibility,'locked');
const robots=await module.default.fetch(new Request(base+'/robots.txt'),mock);
assert.match(await robots.text(),/Disallow: \//);
assert.equal(report.stagingNotifications,true);
assert.equal((await module.default.fetch(new Request(base+'/__migration-health'),{...mock,NOTIFICATION_TEST:null})).status,503);
assert.equal(notifyCalls,0);
// Local-only signing key and mocked JWKS. No real Access sessions or external requests.
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',pair.publicKey);jwk.kid='unit-test-key';jwk.alg='RS256';
const b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const aud=worker.match(/const audience="([^"]+)"/)[1];
const iss=worker.match(/const issuer='([^']+)'/)[1];
const t=b64({alg:'RS256',kid:jwk.kid})+'.'+b64({iss,aud,exp:Math.floor(Date.now()/1000)+300,email:'djharris160@gmail.com'});
const sig=Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(t))).toString('base64url');
const jwt=t+'.'+sig;
const savedFetch=globalThis.fetch;
try {
 globalThis.fetch=async(url)=>{assert.equal(String(url),iss+'/cdn-cgi/access/certs');return Response.json({keys:[jwk]});};
 const origin='https://darrylharrisjr-migration-preview.pages.dev', auth={'Cf-Access-Jwt-Assertion':jwt};
 const root=await module.default.fetch(new Request(origin+'/',{headers:auth}),mock);
 assert.equal(root.status,200);assert.match(root.headers.get('X-Robots-Tag'),/noindex/);assert.match(root.headers.get('Content-Security-Policy'),/form-action 'none'/);
 const unauthorized=await module.default.fetch(new Request(origin+'/contact',{method:'POST',headers:auth}),mock);assert.equal(unauthorized.status,403);
 const privateFile=await module.default.fetch(new Request(origin+'/_worker.js',{headers:auth}),mock);assert.equal(privateFile.status,404);
 const smoke=await module.default.fetch(new Request(origin+'/__migration-smoke',{headers:auth}),mock);assert.equal(smoke.status,200);
 const csrf=(await smoke.text()).match(/name="csrf" value="([a-f0-9]+)"/)[1];
 const testRequest=()=>new Request(origin+'/__migration-smoke',{method:'POST',headers:{...auth,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf})});
 const failed=await module.default.fetch(testRequest(),{...mock,NOTIFICATION_TEST:null});assert.equal(failed.status,503);assert.equal(notifyCalls,0);
 const passed=await module.default.fetch(testRequest(),mock);assert.equal(passed.status,200);assert.equal((await passed.json()).notificationAccepted,true);assert.equal(notifyCalls,1);assert.equal(fixtureRows.size,expectedForms.length);
 const redir=await module.default.fetch(new Request(origin+'/merch/item',{headers:auth}),mock);assert.equal(redir.status,301);assert.equal(redir.headers.get('Location'),'https://www.wearwhynotme.com/');
}finally{globalThis.fetch=savedFetch;}
console.log('OWNER-PREVIEW AND NOTIFICATION BINDING PASS: authenticated read-only preview, locked unauthenticated requests, denied source and real forms, fixed fixture storage, service success/failure, SEO redirect; mocked JWKS/D1/notification only.');
console.log('FAIL-CLOSED staging self-tests passed; copied '+copied.length+' approved assets; no source, logs, drafts, credentials, or production configuration copied.');

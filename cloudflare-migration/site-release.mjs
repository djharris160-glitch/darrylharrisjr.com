// Production candidate. A manual, approved activation flag AND canonical host are required.
// No staging data or test Worker is used. Do not attach custom domains until acceptance testing.
const SECURITY={'X-Content-Type-Options':'nosniff','X-Frame-Options':'SAMEORIGIN','Referrer-Policy':'strict-origin-when-cross-origin','Permissions-Policy':'geolocation=(), microphone=(), camera=()'};
const PRIVATE={...SECURITY,'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow, noarchive'};
const locked=(message='Release not activated',status=503)=>new Response(message,{status,headers:PRIVATE});
const json=(data,status=200)=>Response.json(data,{status,headers:PRIVATE});
const safeReply=(response,extra={})=>{
 const headers=new Headers(response.headers);
 for(const [k,v] of Object.entries({...SECURITY,...extra}))headers.set(k,v);
 return new Response([204,205,304].includes(response.status)?null:response.body,{status:response.status,headers});
};
const getPath=(u)=>{
 try{const decoded=decodeURIComponent(u.pathname);if(/[%\\\u0000-\u001f]/.test(decoded)||decoded.includes('//')||decoded.split('/').some(p=>p==='.'||p==='..'))return null;return decoded;}catch{return null;}
};
function isPrivate(path){
 return path.split('/').some(p=>p.startsWith('.')||/^_(worker|routes|headers|redirects)/i.test(p)||/^(netlify|logs?|scripts?|private|drafts?|lib|docs?|partials|content|config|node_modules|tests?|functions?|cloudflare-migration)$/i.test(p));
}
const available=(env,site)=>site==='homesbyamberharris'
 ? env.PUBLISHING_RELEASE_ENABLED==='true'&&env.GITHUB_REPO==='djharris160-glitch/homesbyamberharris'&&env.GITHUB_BRANCH==='main'&&Boolean(env.PUBLISH_TOKEN&&env.APPROVAL_SECRET&&env.GITHUB_TOKEN)&&['true','false'].includes(env.AUTO_PUBLISH_ENABLED)&&['true','false'].includes(env.PUBLISHING_PAUSED)&&env.GUIDELINES_ACCEPTED==='true'
 : Boolean(env.LEADS_DB&&env.LEAD_NOTIFIER&&env.FORMS_RELEASE_ENABLED==='true');

// TEMPORARY runtime verification. Fixed synthetic fixtures only; expires automatically.
// Never accessible on a live custom domain, never accepts arbitrary article or form content.
const DIAG_HASH='64183f655127c4908ca09d761f2a99e2447f108ad86426bd03dfeca705f29318';
const DIAG_EXPIRES=Date.parse('2026-12-21T03:30:00Z');
const DIAG_PATH='/_migration-verification-20261220';
const DIAG_BRANCH='cloudflare-runtime-verification-20261220';
const DIAG_SLUG='internal-cloudflare-runtime-verification-20261220';
const DIAG_EMAIL='migration-runtime-check-20261220@example.invalid';
const diagFixtures={
 darrylharrisjr:[
  ['/thanks/',{'form-name':'chapter-1',first_name:'SYNTHETIC MIGRATION TEST',email:DIAG_EMAIL},303],
  ['/message-sent/',{'form-name':'contact',name:'SYNTHETIC MIGRATION TEST',email:DIAG_EMAIL,topic:'General question',message:'Synthetic Cloudflare form-to-email verification. No customer inquiry.'},303],
  ['/message-sent/',{'form-name':'speaking',name:'SYNTHETIC MIGRATION TEST',email:DIAG_EMAIL,message:'Synthetic Cloudflare speaking form verification. No customer inquiry.',organization:'Migration verification'},303]
 ],
 djgolive:[
  ['/',{'form-name':'hoa-demo-request','first-name':'SYNTHETIC','last-name':'MIGRATION TEST',email:DIAG_EMAIL,'community-name':'Migration verification only','board-position':'Board member','community-size':'101-250',management:'Self-managed',comments:'Synthetic Cloudflare form-to-email verification. Not a customer inquiry.'},200]
 ]
};
async function checkDiagnosticKey(request){
 if(!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')||request.headers.get('sec-fetch-site')==='cross-site')return false;
 if(Number(request.headers.get('content-length'))>128||!request.body)return false;
 const reader=request.body.getReader();const chunks=[];let length=0;
 while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>128){await reader.cancel();return false}chunks.push(value)}
 const raw=new Uint8Array(length);let offset=0;for(const c of chunks){raw.set(c,offset);offset+=c.byteLength}
 const params=new URLSearchParams(new TextDecoder().decode(raw));
 const key=params.get('key')??'';
 if(params.size!==1||!(/^[0-9a-f]{64}$/.test(key)))return false;
 const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))),b=>b.toString(16).padStart(2,'0')).join('');
 let mismatch=0;for(let i=0;i<64;i++)mismatch|=actual.charCodeAt(i)^DIAG_HASH.charCodeAt(i);
 return mismatch===0;
}
async function verifyFormsRuntime(site,host,env,release){
 if(!env.LEADS_DB||!env.LEAD_NOTIFIER)return {ok:false,step:'missing bindings'};
 const count=await env.LEADS_DB.prepare('SELECT COUNT(*) AS n FROM leads').first();
 if(Number(count.n)!==0)return {ok:false,step:'database is not empty; no test submitted'};
 const fixtures=diagFixtures[site];const results=[];
 const scoped={...env,RELEASE_ENABLED:'true',FORMS_RELEASE_ENABLED:'true'};
 for(const [p,fields,expected] of fixtures){
  const resp=await release.fetch(new Request('https://'+host+p,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Origin':'https://'+host},body:new URLSearchParams(fields)}),scoped,{});
  const row=await env.LEADS_DB.prepare("SELECT id,state,attempts,provider_message_id FROM leads WHERE form=? AND json_extract(payload,'$.email')=?").bind(fields['form-name'],DIAG_EMAIL).first();
  results.push({form:fields['form-name'],http:resp.status,expected,state:row?.state??'missing',attempts:row?.attempts??0,providerConfirmed:Boolean(row?.provider_message_id),reference:row?.id??null});
 }
 return {ok:results.every(r=>r.http===r.expected&&r.state==='sent'&&r.providerConfirmed),results};
}
async function verifyAmberRuntime(host,env,apiRequest){
 const checks={};
 if(!env.PUBLISH_TOKEN||!env.GITHUB_TOKEN||!env.APPROVAL_SECRET||env.GITHUB_REPO!=='djharris160-glitch/homesbyamberharris'||env.GITHUB_BRANCH!=='main'||env.PUBLISHING_PAUSED!=='true'||env.AUTO_PUBLISH_ENABLED!=='false'||env.PUBLISHING_RELEASE_ENABLED!=='false')return {ok:false,step:'unexpected publishing configuration'};
 const base='https://'+host;
 const req=(path,method='GET',body,headers={})=>new Request(base+path,{method,headers,body});
 const ctl=(path,body)=>req(path,'POST',new URLSearchParams(body),{'Content-Type':'application/x-www-form-urlencoded','Origin':base});
 const rpc=(method,params,token)=>req('/mcp','POST',JSON.stringify({jsonrpc:'2.0',id:1,method,params}),{'Content-Type':'application/json',...(token?{authorization:'Bearer '+token}:{})});
 const redirect='https://migration-verification.invalid/callback';
 const pkce=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(pkce)));
 const challenge=btoa(String.fromCharCode(...digest)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const ua=await apiRequest(rpc('tools/list',{}),env);checks.authRequired=ua.status===401;
 const reg=await apiRequest(req('/oauth/register','POST',JSON.stringify({redirect_uris:[redirect],client_name:'Private runtime verification'}),{'Content-Type':'application/json'}),env);
 const registration=await reg.json();checks.registration=reg.status===201&&Boolean(registration.client_id);
 const params={client_id:registration.client_id,redirect_uri:redirect,code_challenge:challenge,code_challenge_method:'S256',scope:'publish',state:'synthetic-verification',response_type:'code',connect_key:env.PUBLISH_TOKEN};
 const auth=await apiRequest(ctl('/oauth/authorize',params),env);
 const location=auth.headers.get('Location');
 checks.ownerAuthorization=auth.status===302&&Boolean(location)&&location.startsWith(redirect+'?');
 if(!checks.ownerAuthorization)return {ok:false,checks};
 const code=new URL(location).searchParams.get('code');
 const bad=await apiRequest(ctl('/oauth/token',{grant_type:'authorization_code',code,redirect_uri:redirect,code_verifier:'wrong'}),env);checks.pkceReject=bad.status===400;
 const exchange=await apiRequest(ctl('/oauth/token',{grant_type:'authorization_code',code,redirect_uri:redirect,code_verifier:pkce}),env);
 const tokens=await exchange.json();checks.tokenExchange=exchange.status===200&&Boolean(tokens.access_token&&tokens.refresh_token);
 if(!checks.tokenExchange)return {ok:false,checks};
 const refresh=await apiRequest(ctl('/oauth/token',{grant_type:'refresh_token',refresh_token:tokens.refresh_token}),env);
 const refreshed=await refresh.json();checks.refresh=refresh.status===200&&Boolean(refreshed.access_token);
 if(!checks.refresh)return {ok:false,checks};
 const token=refreshed.access_token;
 const tools=await apiRequest(rpc('tools/list',{},token),env);const listed=await tools.json();checks.mcpTools=tools.status===200&&listed.result?.tools?.some(t=>t.name==='publish_article')&&listed.result?.tools?.some(t=>t.name==='get_publishing_status');
 const status=await apiRequest(rpc('tools/call',{name:'get_publishing_status',arguments:{}},token),env);
 checks.paused=(await status.json()).result?.structuredContent?.effective_mode==='paused';
 const paused=await apiRequest(rpc('tools/call',{name:'publish_article',arguments:{}},token),env);
 checks.pauseStopsPublishing=(await paused.json()).result?.structuredContent?.status==='paused';
 const headers={'Authorization':'Bearer '+env.GITHUB_TOKEN,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'cloudflare-runtime-verification'};
 const url='https://api.github.com/repos/djharris160-glitch/homesbyamberharris/contents/';
 const mainRead=await fetch(url+'logs/publish-audit.jsonl?ref=main',{headers,redirect:'error'});checks.githubCredentialRead=mainRead.status===200;
 const branchRead=await fetch(url+'cloudflare-migration/RELEASE.md?ref='+DIAG_BRANCH,{headers,redirect:'error'});checks.isolatedBranchExists=branchRead.status===200;
 const fixtureUrl=url+'content/articles/'+DIAG_SLUG+'.md?ref='+DIAG_BRANCH;
 const existing=await fetch(fixtureUrl,{headers,redirect:'error'});checks.noExistingFixture=existing.status===404;
 if(!Object.values(checks).every(Boolean))return {ok:false,checks};
 // Only this specifically created isolated verification branch can receive the fixed fixture.
 // No approval emails, no live main writes. These overrides are request-local only.
 const isolated={...env,GITHUB_BRANCH:DIAG_BRANCH,PUBLISHING_PAUSED:'false',AUTO_PUBLISH_ENABLED:'true'};
 const payload={slug:DIAG_SLUG,title:'Internal Cloudflare Runtime Verification Fixture',category:'Homeownership',body:'INTERNAL MIGRATION TEST ONLY. This synthetic article verifies the isolated publishing transport. No public advice, listing, customer record or live website change. '+('A pre-approval is a lender’s written estimate of how much you can borrow based on your documents and credit history. ').repeat(26)};
 const publish=await apiRequest(rpc('tools/call',{name:'publish_article',arguments:payload},token),isolated);
 const result=(await publish.json()).result?.structuredContent;
 checks.isolatedWrite=publish.status===200&&result?.status==='published'&&result?.slug===DIAG_SLUG&&Boolean(result?.commit);
 const actual=await fetch(fixtureUrl,{headers,redirect:'error'});checks.fixtureExistsOnTestBranch=actual.status===200;
 return {ok:Object.values(checks).every(Boolean),checks,commit:checks.isolatedWrite?result.commit:null};
}
async function runDiagnostic(request,u,site,host,env,release,apiRequest){
 if(Date.now()>DIAG_EXPIRES||env.RELEASE_ENABLED==='true'||u.protocol!=='https:'||u.hostname!==site+'-release-rehearsal.pages.dev')return locked('Not found',404);
 if(request.method==='GET')return new Response('<!doctype html><meta name="robots" content="noindex,nofollow"><title>Private migration verification</title><h1>Private migration verification</h1><form method="POST"><label>Temporary verification key <input type="password" name="key" autocomplete="off" required></label><button>Run synthetic verification</button></form>',{headers:{...PRIVATE,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
 if(request.method!=='POST'||request.headers.get('Origin')!==u.origin||!await checkDiagnosticKey(request))return locked('Not found',404);
 try{
  const result=site==='homesbyamberharris'?await verifyAmberRuntime(host,env,apiRequest):await verifyFormsRuntime(site,host,env,release);
  return json(result,result.ok?200:502);
 }catch{return json({ok:false,step:'runtime verification exception; inspect private evidence'},502)}
}

export function makeRelease({site,host,robots,handleForm,apiRoute,apiRequest,redirects={},rewrites={},noIndexPaths=[]}){
 const privatePath=p=>noIndexPaths.includes(p.replace(/\/$/,''));
 const release={async fetch(request,env,ctx={}) {
  const u=new URL(request.url),p=getPath(u);
  if(!p)return locked('Not found',404);
  if(p===DIAG_PATH)return runDiagnostic(request,u,site,host,env,release,apiRequest);
  if(env.RELEASE_ENABLED!=='true'||!available(env,site)||![host,'www.'+host].includes(u.hostname)){
   if(p==='/robots.txt'&&request.method==='GET')return new Response('User-agent: *\nDisallow: /\n',{headers:{...PRIVATE,'Content-Type':'text/plain'}});
   return locked();
  }
  if(u.hostname==='www.'+host){u.hostname=host;return new Response(null,{status:308,headers:{...SECURITY,Location:u.href}});}
  if(u.protocol!=='https:')return locked('HTTPS required',400);
  if(apiRoute?.(p))return safeReply(await apiRequest(request,env),{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'});
  if(isPrivate(p))return locked('Not found',404);
  if(p==='/robots.txt'&&['GET','HEAD'].includes(request.method))return new Response(request.method==='HEAD'?null:robots,{headers:{...SECURITY,'Content-Type':'text/plain; charset=utf-8','Cache-Control':'public, max-age=300'}});
  if(request.method==='POST'&&handleForm){
   // Public browsers must supply the same canonical Origin. Do not accept cross-site or missing Origin.
   if(request.headers.get('Origin')!==u.origin||request.headers.get('Sec-Fetch-Site')==='cross-site')return json({ok:false,error:'Invalid form origin'},403);
   return safeReply(await handleForm(request,{enabled:true,capture:async(row)=>{
    if(row.site!==site)return false;
    const id=crypto.randomUUID(),now=Date.now();
    const result=await env.LEADS_DB.prepare('INSERT INTO leads (id,form,payload,created_at,available_at) VALUES (?,?,?,?,?)').bind(id,row.form,JSON.stringify(row.fields),now,now).run();
    if(!result.success||result.meta?.changes!==1)return false;
    // Durable storage is authoritative. If delivery is temporarily down, the private
    // notification Worker retries pending rows. Never ask the visitor to resubmit after persistence.
    const notify=async()=>{try{await env.LEAD_NOTIFIER.fetch(new Request('https://lead-notifier.invalid/deliver',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({site,id})}));}catch{/* pending row retained */}};
    if(typeof ctx.waitUntil==='function')ctx.waitUntil(notify());else await notify();
    return true;
   }}),{'Cache-Control':'no-store'});
  }
  if(!['GET','HEAD'].includes(request.method))return json({error:'Method not allowed'},405);
  const redirect=redirects[p]??(site==='darrylharrisjr'&&p.startsWith('/merch/')?'https://www.wearwhynotme.com/':null);
  if(redirect)return new Response(null,{status:301,headers:{...SECURITY,Location:redirect}});
  if(Object.hasOwn(rewrites,p))u.pathname=rewrites[p];
  try{
   const response=await env.ASSETS.fetch(new Request(u,{method:request.method,headers:request.headers}));
   return safeReply(response,privatePath(p)?{'X-Robots-Tag':'noindex, nofollow, noarchive','Cache-Control':'no-store'}:{});
  }catch{return locked('Site temporarily unavailable',503);}
 }};
 return release;
}

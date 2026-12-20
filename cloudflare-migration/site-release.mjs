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
export function makeRelease({site,host,robots,handleForm,apiRoute,apiRequest,redirects={},rewrites={},noIndexPaths=[]}){
 const privatePath=p=>noIndexPaths.includes(p.replace(/\/$/,''));
 return {async fetch(request,env,ctx={}) {
  const u=new URL(request.url),p=getPath(u);
  if(!p)return locked('Not found',404);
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
}

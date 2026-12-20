// Private production service Worker. No public route or workers.dev exposure.
// Bind only the proposed production leads databases, never the staging test-only tables.
// Set verified owner recipient and sender using approved account configuration.
const reply=(d,status=200)=>Response.json(d,{status,headers:{'Cache-Control':'no-store'}});
const names=['darrylharrisjr','djgolive'];
const dbFor=(site,env)=>site===names[0]?env.AUTHOR_LEADS_DB:site===names[1]?env.DJ_LEADS_DB:null;
const emailFor=(site,env)=>site===names[0]?env.AUTHOR_LEAD_TO:site===names[1]?env.DJ_LEAD_TO:null;
const MAX_ATTEMPTS=8,LEASE=600000;
async function deliver(site,id,env,now=Date.now()){
 const db=dbFor(site,env),to=emailFor(site,env);
 if(env.DELIVERY_ENABLED!=='true'||!db||!to||!env.LEAD_FROM||!env.EMAIL)return {status:'unconfigured'};
 const claim=await db.prepare("UPDATE leads SET state='sending', attempts=attempts+1, lease_until=? WHERE id=? AND attempts < ? AND ((state='pending' AND available_at<=?) OR (state='sending' AND lease_until<=?))").bind(now+LEASE,id,MAX_ATTEMPTS,now,now).run();
 if(!claim.success||claim.meta?.changes!==1)return {status:'not-claimed'};
 const row=await db.prepare('SELECT form,payload,attempts FROM leads WHERE id=?').bind(id).first();
 if(!row)return {status:'missing'};
 try{
  // Plain text only. User-supplied values are never used in address, subject, or headers.
  const fields=JSON.parse(row.payload);
  const text=Object.entries(fields).map(([key,value])=>key+': '+String(value)).join('\n');
  const res=await env.EMAIL.send({to,from:env.LEAD_FROM,subject:'New website lead: '+site,text:'New '+row.form+' submission\nReference: '+id+'\n\n'+text});
  if(!res?.messageId)throw Error('Delivery not confirmed');
  await db.prepare("UPDATE leads SET state='sent', sent_at=?, provider_message_id=?, lease_until=0 WHERE id=? AND state='sending' AND attempts=?").bind(now,res.messageId,id,row.attempts).run();
  return {status:'sent'};
 }catch{
  const next=now+Math.min(3600000,30000*2**row.attempts);
  await db.prepare("UPDATE leads SET state=?, available_at=?, lease_until=0 WHERE id=? AND state='sending' AND attempts=?").bind(row.attempts>=MAX_ATTEMPTS?'review':'pending',next,id,row.attempts).run();
  return {status:'retry'};
 }
}
export default {
 async fetch(req,env){
  const u=new URL(req.url);
  if(req.method!=='POST'||u.pathname!=='/deliver'||u.hostname!=='lead-notifier.invalid')return reply({error:'Not found'},404);
  if(env.DELIVERY_ENABLED!=='true')return reply({error:'Delivery disabled'},503);
  let data;try{data=await req.json()}catch{return reply({error:'Malformed request'},400)}
  if(!names.includes(data?.site)||!/^[0-9a-f-]{36}$/i.test(data?.id??''))return reply({error:'Invalid reference'},400);
  try{const result=await deliver(data.site,data.id,env);return reply(result,result.status==='unconfigured'?503:200)}catch{return reply({error:'Delivery failed; row retained'},503)}
 },
 async scheduled(event,env,ctx){
  if(env.DELIVERY_ENABLED!=='true')return;
  // Bounded retries. Owner monitoring must separately alert on review rows and backlog.
  for(const site of names){
   const db=dbFor(site,env);if(!db)continue;
   try{
    const now=Date.now();
    await db.prepare("UPDATE leads SET state='review',lease_until=0 WHERE state='sending' AND lease_until<=? AND attempts>=?").bind(now,MAX_ATTEMPTS).run();
    const rows=await db.prepare("SELECT id FROM leads WHERE attempts < ? AND ((state='pending' AND available_at<=?) OR (state='sending' AND lease_until<=?)) ORDER BY available_at LIMIT 20").bind(MAX_ATTEMPTS,now,now).all();
    for(const row of rows.results??[])try{await deliver(site,row.id,env)}catch{/* lease/pending state recovered next schedule */}
   }catch{/* no sensitive values logged; dashboard should monitor backlog */}
  }
 }
};

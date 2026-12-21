import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import * as awaitlessCrypto from 'node:crypto';
import {makeRelease} from './site-release.mjs';
import notifier from './lead-notifier.mjs';
import {handleForm} from './form-candidate.mjs';
const base=path.dirname(new URL(import.meta.url).pathname);
const sites=['darrylharrisjr.com','djgolive','homesbyamberharris'];
const config=()=>JSON.parse(fs.readFileSync(path.join(base,'release-config.json'),'utf8'));
const schema=fs.readFileSync(path.join(base,'lead-schema.sql'),'utf8');
let passes=0;const checked=(cond,label)=>{assert.ok(cond,label);passes++;};
const eq=(a,b,label)=>{assert.equal(a,b,label);passes++;};
const db=()=>{const sql=new DatabaseSync(':memory:');sql.exec(schema);return {sql,prepare(statement){return {bind(...params){return{async run(){const r=sql.prepare(statement).run(...params);return {success:true,meta:{changes:Number(r.changes)}}},async first(){return sql.prepare(statement).get(...params)},async all(){return {results:sql.prepare(statement).all(...params)}}}}}}}};
const author=db(),dj=db(),sent=[];
const mailEnv={AUTHOR_LEADS_DB:author,DJ_LEADS_DB:dj,AUTHOR_LEAD_TO:'author@example.invalid',DJ_LEAD_TO:'dj@example.invalid',LEAD_FROM:'notification@example.invalid',DELIVERY_ENABLED:'true',EMAIL:{send:async v=>{sent.push(v);return {messageId:'fixture-'+sent.length}}}};
const stubAssets={fetch:async request=>new Response('<!doctype html><title>'+new URL(request.url).pathname+'</title>',{headers:{'Content-Type':'text/html'}})};
const mkEnv=(d)=>({RELEASE_ENABLED:'true',FORMS_RELEASE_ENABLED:'true',LEADS_DB:d,ASSETS:stubAssets,LEAD_NOTIFIER:{fetch:req=>notifier.fetch(req,mailEnv)}});
const formSpecs=[
 [0,'chapter-1','/thanks/',{first_name:'Fixture',email:'fixture@example.invalid'},303],
 [0,'contact','/message-sent/',{name:'Fixture',email:'fixture@example.invalid',topic:'Book',message:'Test only'},303],
 [0,'speaking','/message-sent/',{name:'Fixture',email:'fixture@example.invalid',message:'Test only'},303],
 [1,'hoa-demo-request','/',{'first-name':'Fixture','last-name':'Test',email:'fixture@example.invalid','community-name':'Example','board-position':'Board member','community-size':'101-250',management:'Self-managed'},200]
];
for (const i of [0]) {
 const conf=config(i),target=i===0?author:dj,handler=handleForm;
 const site=makeRelease({...conf,handleForm:handler}),env=mkEnv(target),origin='https://'+conf.host;
 const call=(p,options={},e=env)=>site.fetch(new Request(origin+p,options),e);
 eq((await call('/')).status,200,conf.site+' canonical page');
 eq((await call('/',{}, {...env,RELEASE_ENABLED:'false'})).status,503,'release locked by default');
 eq((await site.fetch(new Request('https://not-the-domain.invalid/'),env)).status,503,'preview locked');
 eq((await site.fetch(new Request('https://www.'+conf.host+'/test?x=1'),env)).headers.get('location'),origin+'/test?x=1','www redirect');
 eq((await call('/robots.txt')).status,200,'robots available');checked((await(await call('/robots.txt')).text()).includes('Sitemap: '+origin+'/sitemap.xml'),'canonical sitemap in robots');
 checked((await(await call('/robots.txt',{}, {...env,RELEASE_ENABLED:'false'})).text()).includes('Disallow: /'),'locked robots');
 for(const p of ['/cloudflare-migration/lead-schema.sql','/_worker.js','/lib/private.js','/netlify/functions/publish.js','/.git/config','/content/pending/article.md'])eq((await call(p)).status,404,'private asset blocked '+p);
 for(const [from,to] of Object.entries(conf.redirects)){const r=await call(from);eq(r.status,301,'old redirect');eq(r.headers.get('location'),to,'redirect target');}
 if(i===0)eq((await call('/merch/book')).headers.get('location'),'https://www.wearwhynotme.com/','merch wildcard');
 if(i===1){eq((await call('/hoa/demo')).status,200,'demo request landing');checked((await call('/hoa/demo')).headers.get('X-Robots-Tag').includes('noindex'),'demo landing noindex');}
 for(const spec of formSpecs.filter(x=>x[0]===i)){
  const [_,name,route,fields,expected]=spec;const data=new URLSearchParams({'form-name':name,...fields});
  const request=(h={},body=data)=>({method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Origin:origin,...h},body});
  const before=target.sql.prepare('SELECT count(*) n FROM leads').get().n;
  const r=await call(route,request());eq(r.status,expected,name+' success');eq(target.sql.prepare('SELECT count(*) n FROM leads').get().n,before+1,name+' stored');
  eq(target.sql.prepare('SELECT state FROM leads ORDER BY rowid DESC LIMIT 1').get().state,'sent',name+' owner notification');
  eq((await call(route,request({Origin:'https://other.invalid'}))).status,403,'cross origin denied');
  eq((await call(route,request({},new URLSearchParams({'form-name':name,...fields,email:'wrong'})))).status,422,'invalid email denied');
  eq((await call(route,request(),{...env,FORMS_RELEASE_ENABLED:'false'})).status,503,'bindings gate');
 }
 // Simulate unavailable delivery service after successful D1 insert.
 const [_,name,route,fields,expected]=formSpecs.find(x=>x[0]===i);
 const before=sent.length,body=new URLSearchParams({'form-name':name,...fields});
 const r=await call(route,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Origin:origin},body},{...env,LEAD_NOTIFIER:{fetch:async()=>{throw Error('unavailable')}}});
 eq(r.status,expected,'persisted request survives notification outage');eq(sent.length,before,'no false email sent');
 eq(target.sql.prepare('SELECT state FROM leads ORDER BY rowid DESC LIMIT 1').get().state,'pending','durable outbox');
 await notifier.scheduled({},mailEnv,{});eq(target.sql.prepare('SELECT state FROM leads ORDER BY rowid DESC LIMIT 1').get().state,'sent','scheduled retry recovery');
 await notifier.scheduled({},mailEnv,{});eq(sent.length,before+1,'no duplicate on retry');
 console.log(conf.site+': '+passes+' cumulative checks passed');
}
console.log(passes+' offline release checks passed.');

// Candidate form transport: no live storage or notification is configured.
// Staging must call with its default disabled state; tests inject in-memory capture.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const schemas={
  "chapter-1": {
    "path": [
      "/thanks/",
      "/thanks"
    ],
    "success": "/thanks/",
    "required": [
      "first_name",
      "email"
    ],
    "optional": [],
    "honeypot": "bot-field",
    "fixture": {
      "first_name": "Test",
      "email": "fixture@example.invalid"
    }
  },
  "contact": {
    "path": [
      "/message-sent/",
      "/message-sent"
    ],
    "success": "/message-sent/",
    "required": [
      "name",
      "email",
      "topic",
      "message"
    ],
    "optional": [],
    "honeypot": "bot-field",
    "fixture": {
      "name": "Test Person",
      "email": "fixture@example.invalid",
      "topic": "General question",
      "message": "Synthetic contact validation"
    }
  },
  "speaking": {
    "path": [
      "/message-sent/",
      "/message-sent"
    ],
    "success": "/message-sent/",
    "required": [
      "name",
      "email",
      "message"
    ],
    "optional": [
      "organization",
      "event_date"
    ],
    "honeypot": "bot-field",
    "fixture": {
      "name": "Test Person",
      "email": "fixture@example.invalid",
      "message": "Synthetic speaking validation",
      "organization": "Fixture group",
      "event_date": "March 12, 2027"
    }
  }
};
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const reply=(status,data)=>Response.json(data,{status,headers});
export async function handleForm(request,{enabled=false,capture=null}={}){
 if(!enabled||typeof capture!=='function')return reply(503,{ok:false,error:'Form transport disabled'});
 if(request.method!=='POST')return reply(405,{ok:false,error:'POST required'});
 const u=new URL(request.url);
 const origin=request.headers.get('origin');
 if((origin&&origin!==u.origin)||request.headers.get('sec-fetch-site')==='cross-site')return reply(403,{ok:false,error:'Cross-site submission'});
 if(!(request.headers.get('content-type')||'').toLowerCase().startsWith('application/x-www-form-urlencoded'))return reply(415,{ok:false,error:'Unsupported form encoding'});
 const max=16384;
 if(Number(request.headers.get('content-length'))>max)return reply(413,{ok:false,error:'Submission too large'});
 const reader=request.body?.getReader();
 if(!reader)return reply(400,{ok:false,error:'Empty submission'});
 const chunks=[];let size=0;
 while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();return reply(413,{ok:false,error:'Submission too large'});}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.length;}
 const params=new URLSearchParams(new TextDecoder().decode(bytes));
 const values=Object.create(null);
 for(const [key,value] of params){if(Object.hasOwn(values,key))return reply(400,{ok:false,error:'Duplicate field'});values[key]=value.trim();}
 const name=values['form-name'];
 if(!Object.hasOwn(schemas,name))return reply(400,{ok:false,error:'Unknown form'});
 const schema=schemas[name];
 if(!schema.path.includes(u.pathname))return reply(404,{ok:false,error:'Unknown form route'});
 const success=()=>schema.jsonPath===u.pathname?reply(200,{ok:true}):new Response(null,{status:303,headers:{...headers,Location:schema.success}});
 if(values[schema.honeypot])return success();
 const allowed=new Set(['form-name',schema.honeypot,...schema.required,...schema.optional]);
 for(const key of Object.keys(values)){if(!allowed.has(key))return reply(400,{ok:false,error:'Unexpected field'});}
 for(const key of schema.required){if(!values[key])return reply(422,{ok:false,error:'Required field missing'});}
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)||values.email.length>254)return reply(422,{ok:false,error:'Invalid email'});
 const fields=Object.create(null);
 for(const key of [...schema.required,...schema.optional]){
  if(values[key]&&values[key].length>(['message','comments','features-of-interest'].includes(key)?4000:300))return reply(422,{ok:false,error:'Field too long'});
  if(values[key])fields[key]=values[key];
 }
 try { const saved=await capture({site:"darrylharrisjr",form:name,fields});if(!saved)return reply(503,{ok:false,error:'Unable to save submission'}); }
 catch{return reply(503,{ok:false,error:'Unable to save submission'});}
 return success();
}
export async function selfTest(){
 const origin='https://staging.invalid';let count=0;const saved=[];
 const capture=async row=>{saved.push(row);return true;};
 const create=(path,fields,originHeader=origin)=>new Request(origin+path,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Origin':originHeader},body:new URLSearchParams(fields)});
 for(const [name,schema] of Object.entries(schemas)){
  const fields={'form-name':name,...schema.fixture};
  const path=schema.path[0];const before=saved.length;
  assert.equal((await handleForm(create(path,fields))).status,503);count++;
  const response=await handleForm(create(path,fields),{enabled:true,capture});
  assert.equal(response.status,path===schema.jsonPath?200:303);if(response.status===303)assert.equal(response.headers.get('location'),schema.success);count++;
  assert.equal(saved.length,before+1);assert.equal(saved.at(-1).form,name);assert.equal(saved.at(-1).fields.email,'fixture@example.invalid');count++;
  assert.equal((await handleForm(create(path,{...fields,email:'bad-email'}),{enabled:true,capture})).status,422);count++;
  assert.equal((await handleForm(create(path,{...fields,unexpected:'x'}),{enabled:true,capture})).status,400);count++;
  const missing={...fields};delete missing[schema.required[0]];
  assert.equal((await handleForm(create(path,missing),{enabled:true,capture})).status,422);count++;
  assert.equal((await handleForm(create(path,fields,'https://other.invalid'),{enabled:true,capture})).status,403);count++;
  assert.equal((await handleForm(create(path,{...fields,[schema.honeypot]:'spam'}),{enabled:true,capture})).status,response.status);assert.equal(saved.length,before+1);count++;
  assert.equal((await handleForm(create(path,fields),{enabled:true,capture:async()=>false})).status,503);count++;
  assert.equal((await handleForm(create('/not-a-form',fields),{enabled:true,capture})).status,404);count++;
  for(const alternate of schema.path.slice(1)){const r=await handleForm(create(alternate,fields),{enabled:true,capture});assert.equal(r.status,alternate===schema.jsonPath?200:303);if(r.status===303)assert.equal(r.headers.get('location'),schema.success);count++;}
 }
 assert.equal((await handleForm(new Request(origin+'/'),{enabled:true,capture})).status,405);count++;
 assert.equal((await handleForm(create('/',{'form-name':'unknown'}),{enabled:true,capture})).status,400);count++;
 console.log('FORM TRANSPORT PASS: '+count+' mock checks; real storage and notifications remain disabled.');
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await selfTest();

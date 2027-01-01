import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {loadTs} from './helpers/load-ts.mjs';
const data=s=>`data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const compile=(name,replacements={})=>{let s=readFileSync(name,'utf8');for(const [a,b] of Object.entries(replacements))s=s.replaceAll("'"+a+"'",JSON.stringify(b)).replaceAll('"'+a+'"',JSON.stringify(b));return data(ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText)};
const sender=compile('app/rdm-account-control.server.ts');
const proofSource=compile('app/rdm-production-proof.server.ts',{'./rdm-account-control.server':sender});
const {readRdmConfig,genuineRdmOwnerIdentity,executeRdmAccountCommand}=await import(sender);
const origin='https://rdm-study-v40.boiech-ai.workers.dev',senderOrigin='https://application-management.boiech-ai.workers.dev';
const env={APPLICATION_MANAGEMENT_DEPLOYMENT_CHANNEL:'cloudflare-production',AM_RDM_PRODUCTION_ENABLED:'true',AM_RDM_PRODUCTION_TRANSPORT:'service-auth',AM_RDM_PRODUCTION_ORIGIN:origin,RDM_PRODUCTION_CONTROL_BRIDGE_SECRET:'synthetic-prod-not-live-'.padEnd(36,'!'),AM_RDM_SOURCE_HEAD:'a'.repeat(40),AM_RDM_SOURCE_TREE:'b'.repeat(40),AM_RDM_RELEASE:'fixture-production',RDM_PRODUCTION_ACCESS_CLIENT_ID:'synthetic-fixture.access',RDM_PRODUCTION_ACCESS_CLIENT_SECRET:'fixture-access-not-live-'.padEnd(36,'!')};
const user={userId:'production:owner@example.test',email:'owner@example.test'},actor={email:user.email,role:'owner',owner:true,status:'approved'};
const enc=new TextEncoder(),hex=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',enc.encode(s))).toString('hex'),b64=x=>Buffer.from(x).toString('base64url');
const runtime={applicationId:'rdm',repository:'BlueDragon33/Russian-Display-Master',runtime:'rdm',controlContract:'application-management',controlGeneration:2,sourceTrack:'production',commandBinding:'v1-body-nonce',sharingVersion:2,release:env.AM_RDM_RELEASE,sourceHead:env.AM_RDM_SOURCE_HEAD,sourceTree:env.AM_RDM_SOURCE_TREE,authMode:'d1_session'};
const health={ok:true,application:'russian-display-master',channel:'cloudflare-production',ready:true};
test('production exact target and identity; preview/standalone or shared key cannot be admitted',()=>{
 assert(readRdmConfig(env));assert.equal(readRdmConfig({...env,AM_RDM_PRODUCTION_TRANSPORT:undefined}),null);assert.equal(readRdmConfig({...env,AM_RDM_PRODUCTION_TRANSPORT:'invalid'}),null);assert(readRdmConfig({...env,AM_RDM_PRODUCTION_TRANSPORT:'app-hmac',RDM_PRODUCTION_ACCESS_CLIENT_ID:undefined,RDM_PRODUCTION_ACCESS_CLIENT_SECRET:undefined}));assert.equal(readRdmConfig({...env,RDM_PRODUCTION_ACCESS_CLIENT_SECRET:undefined}),null);assert.equal(readRdmConfig({...env,RDM_PRODUCTION_ACCESS_CLIENT_SECRET:env.RDM_PRODUCTION_CONTROL_BRIDGE_SECRET}),null);assert.equal(readRdmConfig({...env,AM_RDM_PRODUCTION_ENABLED:'false'}),null);assert.equal(readRdmConfig({...env,AM_RDM_INITIAL_OWNER_ENABLED:'true'}),null);
 assert.equal(readRdmConfig({...env,AM_RDM_PRODUCTION_ORIGIN:'https://rdm-account-share-r12-preview.boiech-ai.workers.dev'}),null);
 assert.equal(readRdmConfig({...env,RDM_CONTROL_BRIDGE_SECRET:env.RDM_PRODUCTION_CONTROL_BRIDGE_SECRET}),null);
 assert(genuineRdmOwnerIdentity(user,'cloudflare-production'));assert(!genuineRdmOwnerIdentity(user,'cloudflare-preview'));assert(!genuineRdmOwnerIdentity({...user,userId:'standalone:local-owner'},'cloudflare-production'));
});
test('actual sender requires exact production health/runtime; HMAC audience and pins, no preview key',async()=>{
 const config=readRdmConfig(env);assert(config);
 let posts=0,mode='bad',transport='service-auth',runtimeCalls=0; const fetcher=async(url,init)=>{
   assert.equal(new URL(url).origin,origin);assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');const headers=new Headers(init.headers);assert(!headers.has('x-rdm-preview-key'));
   if(transport==='service-auth'){assert.equal(headers.get('cf-access-client-id'),env.RDM_PRODUCTION_ACCESS_CLIENT_ID);assert.equal(headers.get('cf-access-client-secret'),env.RDM_PRODUCTION_ACCESS_CLIENT_SECRET);}else{assert(!headers.has('cf-access-client-id'));assert(!headers.has('cf-access-client-secret'));}
   if(url.endsWith('/__health')){assert(!headers.has('authorization'));return Response.json(health);}
   const path=new URL(url).pathname,method=path==='/api/control/runtime'?'GET':'POST';
   assert.equal(init.method,method);const [version,data,sig]=headers.get('authorization').slice(7).split('.');assert.equal(version,'v1');const p=JSON.parse(Buffer.from(data,'base64url').toString());assert.equal(p.aud,'rdm-control-production');assert.equal(p.channel,'cloudflare-production');assert.equal(p.origin,origin);assert.equal(p.release,runtime.release);assert.equal(p.sourceHead,runtime.sourceHead);assert.equal(p.sourceTree,runtime.sourceTree);assert.equal(p.actor,user.email);assert.equal(p.method,method);assert.equal(p.path,path);assert.equal(p.bodySha256,await hex(init.body??''));const key=await crypto.subtle.importKey('raw',enc.encode(config.secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);assert(await crypto.subtle.verify('HMAC',key,Buffer.from(sig,'base64url'),enc.encode(version+'.'+data)));
   if(path==='/api/control/runtime'){runtimeCalls++;return Response.json({...runtime,sourceTrack:mode==='bad'?'preview':'production'});}
   posts++;assert.equal(path,'/api/control/accounts');return Response.json({ok:true,accounts:[],sharePolicy:{registration_mode:'approval_required',revision:1}});
 };
 assert.equal((await executeRdmAccountCommand(config,actor,{action:'list'},fetcher,async()=>true)).status,503);assert.equal(posts,0);
 mode='good';assert.equal((await executeRdmAccountCommand(config,actor,{action:'list'},fetcher,async()=>true)).status,200);assert.equal(posts,1);
 transport='app-hmac';const app=readRdmConfig({...env,AM_RDM_PRODUCTION_TRANSPORT:'app-hmac'});assert(app);assert(!Object.hasOwn(app,'accessClientSecret'));assert.equal((await executeRdmAccountCommand(app,actor,{action:'list'},fetcher,async()=>true)).status,200);assert.equal(posts,2);assert.equal(runtimeCalls,3);
});
test('scoped enrolled production device proof is one-shot, command-bound and fresh owner/device',async()=>{
 const {issueRdmProductionChallenge,consumeRdmProductionProof,revalidateRdmProductionDevice}=await import(proofSource);
 const db=new DatabaseSync(':memory:');for(const f of ['0000_powerful_squadron_supreme.sql','0004_production_accounts.sql'])db.exec(readFileSync('drizzle/'+f,'utf8'));
 // Node 22.13 sqlite treats numbered ?N parameters as named slots; D1 binds by index.
 // Preserve the production SQL, including reused slots, and adapt only this local fixture.
 const D1={prepare(sql){return{bind(...args){
  const numbered=[...sql.matchAll(/\?(\d+)/g)].map(m=>Number(m[1]));
  const parameters=numbered.length?[Object.fromEntries(args.map((value,i)=>['?'+(i+1),value]))]:args;
  if(numbered.length)assert.equal(Math.max(...numbered),args.length);
  return{async first(){return db.prepare(sql).get(...parameters)||null},async run(){return{meta:db.prepare(sql).run(...parameters)}}};
 }}}};
 const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']),pub=await crypto.subtle.exportKey('jwk',pair.publicKey),key={kty:pub.kty,crv:pub.crv,x:pub.x,y:pub.y},id=await hex(JSON.stringify(key));
 const account={email:user.email,role:'owner',status:'active',display_name:'Fixture',password_hash:'synthetic-unused',password_salt:'synthetic-unused',password_iterations:1,must_change_password:0};const cols=db.prepare('PRAGMA table_info(control_accounts)').all().map(c=>c.name).filter(c=>Object.hasOwn(account,c));db.prepare('INSERT INTO control_accounts ('+cols.join(',')+') VALUES ('+cols.map(()=>'?').join(',')+')').run(...cols.map(c=>account[c]));
 db.prepare("INSERT INTO control_devices(device_id,display_code,public_key_jwk,email,status) VALUES (?,?,?,?,?)").run(id,'FIXTURE',JSON.stringify(key),user.email,'approved');
 const config=readRdmConfig(env),command={action:'list'},challenge=await issueRdmProductionChallenge(D1,user,config,id,await hex(JSON.stringify(command)));assert(challenge);assert(!/^[A-Za-z0-9_-]{40,100}$/.test(challenge.challenge));const sig=b64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,enc.encode(challenge.message)));
 assert(!await consumeRdmProductionProof(D1,user,config,{action:'audit'},id,challenge.challenge,sig));
 assert(!await consumeRdmProductionProof(D1,{...user,userId:'other-id'},config,command,id,challenge.challenge,sig));
 const results=await Promise.all([consumeRdmProductionProof(D1,user,config,command,id,challenge.challenge,sig),consumeRdmProductionProof(D1,user,config,command,id,challenge.challenge,sig)]);assert.equal(results.filter(Boolean).length,1);
 assert(await revalidateRdmProductionDevice(D1,user,id));db.prepare("UPDATE control_devices SET status='blocked' WHERE device_id=?").run(id);assert(!await revalidateRdmProductionDevice(D1,user,id));
 db.prepare("UPDATE control_devices SET status='approved' WHERE device_id=?").run(id);db.prepare("UPDATE control_accounts SET status='blocked' WHERE email=?").run(user.email);assert(!await issueRdmProductionChallenge(D1,user,config,id,await hex(JSON.stringify(command))));assert(!await revalidateRdmProductionDevice(D1,user,id));
 db.prepare("UPDATE control_accounts SET status='active' WHERE email=?").run(user.email);
 globalThis.__rdmProdFixture={...env,DB:D1};
 globalThis.__rdmProdHeaders=new Headers({'oai-authenticated-user-id':user.userId,'oai-authenticated-user-email':user.email});
 const cloud=data('export const env=globalThis.__rdmProdFixture');
 const hdr=data('export async function headers(){return globalThis.__rdmProdHeaders}');
 const nav=data('export function redirect(){throw Error("UNEXPECTED_REDIRECT")}');
 const auth=compile('app/chatgpt-auth.ts',{'cloudflare:workers':cloud,'next/headers':hdr,'next/navigation':nav});
 const control=compile('app/control-device.server.ts',{'./chatgpt-auth':auth,'cloudflare:workers':cloud});
 const routeSource=compile('app/api/apps/rdm/accounts/route.ts',{'../../../../chatgpt-auth':auth,'../../../../control-device.server':control,'../../../../rdm-account-control.server':sender,'../../../../rdm-production-proof.server':proofSource,'cloudflare:workers':cloud});
 const originalFetch=globalThis.fetch;let outbound=0;globalThis.fetch=async(url,init)=>{outbound++;assert.equal(new URL(url).origin,origin);if(url.endsWith('/__health'))return Response.json(health);if(url.endsWith('/api/control/runtime'))return Response.json(runtime);return Response.json({ok:true,accounts:[],sharePolicy:{registration_mode:'approval_required',revision:1}})};
 try{
  const {POST}=await import(routeSource);
  const req=(body,host=senderOrigin,path='/api/apps/rdm/accounts')=>new Request(host+path,{method:'POST',headers:{origin:host,'content-type':'application/json'},body:JSON.stringify(body)});
  const chReq={productionChallenge:{deviceId:id,commandDigest:await hex(JSON.stringify(command))}};
  assert.equal((await POST(req(chReq,'https://other.invalid'))).status,403);assert.equal(outbound,0);
  for(const alias of ['/api/apps/rdm/accounts/','/api/apps/RDM/accounts','/api/apps/%72dm/accounts','/api/apps/rdm//accounts']){assert.equal((await POST(req(chReq,senderOrigin,alias))).status,403,alias);assert.equal(outbound,0);}
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM control_challenges WHERE nonce LIKE 'rdmprod1.%'").get().n,0);
  const challengeResponse=await POST(req(chReq));assert.equal(challengeResponse.status,200);const ch=await challengeResponse.json();
  const proof={command,controlDeviceId:id,challenge:ch.challenge,signature:b64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,enc.encode(ch.message)))};
  assert.equal((await POST(req(proof))).status,200);assert.equal(outbound,3);
  assert.equal((await POST(req(proof))).status,403);assert.equal(outbound,3);
  // Compose the actual Worker gate with the actual route, using only the in-memory D1 and mock receiver.
  let enrolled=false;const {productionStepUpGate}=loadTs('worker/production-auth.ts',{'./totp':{totpState:async()=>({configured:true,enabled:enrolled})}});
  const write={action:'approve',account_id:'acc_'+'f'.repeat(32),scope:'rdm.shared.a1',durationDays:1,expectedRevision:1};
  const wr=await POST(req({productionChallenge:{deviceId:id,commandDigest:await hex(JSON.stringify(write))}}));assert.equal(wr.status,200);const wc=await wr.json();
  const wp={command:write,controlDeviceId:id,challenge:wc.challenge,signature:b64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,enc.encode(wc.message)))};
  const gated=async(stepUpAt)=>{const request=req(wp);return await productionStepUpGate(request,{}, {email:user.email,stepUpAt})??await POST(request);};
  const liveChallenge=()=>db.prepare('SELECT COUNT(*) AS n FROM control_challenges WHERE nonce=?').get(wc.challenge).n;
  assert.equal(liveChallenge(),1);assert.equal((await gated(null)).status,403);assert.equal(liveChallenge(),1);assert.equal(outbound,3);
  enrolled=true;assert.equal((await gated(Math.floor(Date.now()/1000)-1801)).status,403);assert.equal(liveChallenge(),1);assert.equal(outbound,3);
  // Explicit subsequent call after verified current session: target is absent, so no remote write; nonce is consumed once.
  assert.equal((await gated(Math.floor(Date.now()/1000))).status,409);assert.equal(liveChallenge(),0);assert.equal(outbound,6);
  assert.equal((await gated(Math.floor(Date.now()/1000))).status,403);assert.equal(outbound,6);
  globalThis.__rdmProdFixture.AM_RDM_PRODUCTION_ENABLED='false';assert.equal((await POST(req(chReq))).status,503);assert.equal(outbound,6);globalThis.__rdmProdFixture.AM_RDM_PRODUCTION_ENABLED='true';
  globalThis.__rdmProdHeaders=new Headers({'oai-authenticated-user-id':'preview-owner:'+user.email,'oai-authenticated-user-email':user.email});
  assert.equal((await POST(req(chReq))).status,403);assert.equal(outbound,6);
 }finally{globalThis.fetch=originalFetch;delete globalThis.__rdmProdFixture;delete globalThis.__rdmProdHeaders;}
 db.close();
});

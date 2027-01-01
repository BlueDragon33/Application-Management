import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {loadTs} from './helpers/load-ts.mjs';
const sender=loadTs('app/rdm-account-control.server.ts');
const time=Date.now(),email='owner@example.test';
const env={AM_RDM_PRODUCTION_ENABLED:'true',AM_RDM_PRODUCTION_TRANSPORT:'app-hmac',AM_RDM_PRODUCTION_ORIGIN:'https://rdm-study-v40.boiech-ai.workers.dev',RDM_PRODUCTION_CONTROL_BRIDGE_SECRET:'fixture-not-live-'.padEnd(36,'!'),AM_RDM_SOURCE_HEAD:'a'.repeat(40),AM_RDM_SOURCE_TREE:'b'.repeat(40),AM_RDM_RELEASE:'fixture'};
const initial={issuanceId:'c'.repeat(32),account_id:'acc_'+'d'.repeat(32),login:'fixture-owner',expectedRevision:1,ownerPrincipal:'production:'+email,ownerEmail:email,deviceId:'e'.repeat(64),databaseId:sender.RDM_PRODUCTION_DATABASE_ID,sourceHead:env.AM_RDM_SOURCE_HEAD,sourceTree:env.AM_RDM_SOURCE_TREE,release:env.AM_RDM_RELEASE,issuedAt:time-1000,expiresAt:time+60000,ownerExpiresAt:new Date(time+86400000).toISOString()};
const config=(delta={})=>sender.readRdmConfig({...env,AM_RDM_INITIAL_OWNER_ENABLED:'true',AM_RDM_INITIAL_OWNER_CASE:JSON.stringify({...initial,...delta})});
test('exact configured canonical Owner case is admitted only by explicit opt-in',()=>{
 assert.equal(config()?.initialOwnerCase?.ownerPrincipal,initial.ownerPrincipal);
 for(const delta of [{ownerPrincipal:'owner:test'},{ownerPrincipal:'production:other@example.test'},{ownerEmail:'Owner@example.test'},{ownerEmail:'owner@example.invalid',ownerPrincipal:'production:owner@example.invalid'},{ownerEmail:' owner@example.test',ownerPrincipal:'production: owner@example.test'},{deviceId:'x'},{expiresAt:time-1},{sourceHead:'f'.repeat(40)}])assert.equal(config(delta),null,JSON.stringify(delta));
 assert.equal(sender.readRdmConfig({...env,AM_RDM_INITIAL_OWNER_ENABLED:'true'}),null);
 assert.equal(sender.readRdmConfig({...env,AM_RDM_PRODUCTION_ENABLED:'false',AM_RDM_INITIAL_OWNER_ENABLED:'true',AM_RDM_INITIAL_OWNER_CASE:JSON.stringify(initial)}),null);
 assert(!sender.readRdmConfig({...env,AM_RDM_INITIAL_OWNER_CASE:JSON.stringify(initial)}).initialOwnerCase);
});
test('RDM sensitive nested commands require enrolled fresh TOTP, read and challenge stay separate',async()=>{
 let enabled=false;const auth=loadTs('worker/production-auth.ts',{'./totp':{totpState:async()=>({configured:true,enabled})}});
 const req=(payload,path='/api/apps/rdm/accounts')=>new Request('https://application-management.boiech-ai.workers.dev'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
 const now=Math.floor(Date.now()/1000),identity={email,stepUpAt:null};
 for(const action of ['initial-owner','initial-owner-proof-binding','approve','scope','lock','revoke','sharing-grant-a1-bundle','sharing-document-approve','share-policy-set']){
  const body={command:{action},controlDeviceId:'d',challenge:'c',signature:'s'};
  for(const stamp of [null,now-1801,now+1,now]){enabled=false;const r=await auth.productionStepUpGate(req(body),{}, {...identity,stepUpAt:stamp});assert.equal(r?.status,403,action);assert.equal((await r.json()).applied,false);}
  enabled=true;for(const stamp of [null,now-1801,now+1])assert.equal((await auth.productionStepUpGate(req(body),{}, {...identity,stepUpAt:stamp}))?.status,403,action);
  assert.equal(await auth.productionStepUpGate(req(body),{}, {...identity,stepUpAt:now}),null);
 }
 enabled=false;for(const action of ['list','sharing-list','audit','sharing-document-review'])assert.equal(await auth.productionStepUpGate(req({command:{action}}),{},identity),null);
 assert.equal(await auth.productionStepUpGate(req({productionChallenge:{deviceId:'d',commandDigest:'a'.repeat(64)}}),{},identity),null);
 assert.equal(await auth.productionStepUpGate(req({action:'status'},'/api/apps/boi-ech/cloudflare-preview'),{},identity),null);
});

test('RDM Authenticator dialog only verifies and never replays; existing default wording unchanged',()=>{
 const Dialog=loadTs('app/authenticator-step-up.tsx').default;
 const normal=renderToStaticMarkup(React.createElement(Dialog,{finish(){}}));
 assert.match(normal,/Xác minh và lưu/);
 const verify=renderToStaticMarkup(React.createElement(Dialog,{finish(){},verificationOnly:true}));
 assert.match(verify,/Chỉ xác minh phiên; chưa thực hiện thao tác/);assert.doesNotMatch(verify,/Xác minh và lưu/);
 const ui=fs.readFileSync('app/apps/rdm/rdm-admin.tsx','utf8');
 const handler=ui.match(/<AuthenticatorStepUp verificationOnly[^\n]*?finish=\{verified=>([\s\S]*?)\}\/>/);
 assert(handler);assert.match(handler[1],/setMfa\(null\)/);assert.doesNotMatch(handler[1],/rdmAccountAction|mutate\(|finalizeInitialOwner\(|run\(/);
 assert.match(ui,/error\.data\.code==='STEP_UP_REQUIRED'&&error\.data\.applied===false/);
});

test('RDM exact JSON media type and malformed nested commands cannot skip TOTP',async()=>{
 const auth=loadTs('worker/production-auth.ts',{'./totp':{totpState:async()=>({configured:true,enabled:false})}});
 const identity={email,stepUpAt:null},req=(body,type='application/json')=>new Request('https://application-management.boiech-ai.workers.dev/api/apps/rdm/accounts',{method:'POST',headers:{'content-type':type},body});
 for(const type of ['Application/JSON','APPLICATION/JSON; charset=UTF-8','application/json ; charset=utf-8']){
  const denied=await auth.productionStepUpGate(req(JSON.stringify({command:{action:'initial-owner'}}),type),{},identity);
  assert.equal(denied?.status,403,type);assert.equal((await denied.json()).code,'STEP_UP_REQUIRED');
  assert.equal(await auth.productionStepUpGate(req(JSON.stringify({command:{action:'list'}}),type),{},identity),null);
 }
 for(const [body,type,status] of [['{','application/json',400],['null','application/json',400],['[]','application/json',400],['{}','application/json',400],['{"command":null}','application/json',400],['{"command":{"action":[]}}','application/json',400],['{"command":{"action":"list"},"productionChallenge":{}}','application/json',400],['{"command":{"action":"approve"}}','application/jsonx',415],['{"command":{"action":"approve"}}','text/plain',415]]){
  const denied=await auth.productionStepUpGate(req(body,type),{},identity);assert.equal(denied?.status,status,body+' '+type);assert.equal((await denied.json()).applied,false);
 }
});

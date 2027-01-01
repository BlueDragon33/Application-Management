import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {loadTs} from './helpers/load-ts.mjs';
import {assertRdmGeneratedConfiguration} from '../scripts/rdm-production-config.mjs';
import {preservedProductionEnvironment} from '../scripts/production-release-control.mjs';
const origin='https://rdm-study-v40.boiech-ai.workers.dev',head='7d7626a7dd3e9d62de42654096a31a91a55e6ebe',tree='4a4b595277628e088013b646732d8c400c0bb3ee',release='rdm-account-production-build-7d7626a7dd3e';
const full={AM_RDM_PRODUCTION_ENABLED:'false',AM_RDM_PRODUCTION_ORIGIN:origin,AM_RDM_PRODUCTION_TRANSPORT:'service-binding',AM_RDM_SOURCE_HEAD:head,AM_RDM_SOURCE_TREE:tree,AM_RDM_RELEASE:release};
const base={CONTROL_OWNER_EMAILS:'owner@example.test',CONTROL_PLANE_NETWORK_MODE:'production',APPLICATION_MANAGEMENT_DEPLOYMENT_CHANNEL:'cloudflare-production',APPLICATION_MANAGEMENT_ACCESS_MODE:'standalone',BOI_ECH_BASE_URL:'https://boi-ech.boiech-ai.workers.dev',RELAX_GOOGLE_GUEST_ENABLED:'true'};
const bind={name:'RDM_CONTROL',type:'service',service:'rdm-study-v40'};
const settings=(vars={},others=[])=>({success:true,result:{bindings:[...Object.entries({...base,...vars}).map(([name,text])=>({name,text,type:'plain_text'})),...others]}});
const cleanEnv={PATH:process.env.PATH,APPLICATION_MANAGEMENT_PRODUCTION_D1_DATABASE_ID:'a1111111-b111-4111-8111-111111111111',APPLICATION_MANAGEMENT_PREVIEW_D1_DATABASE_ID:'b1111111-b111-4111-8111-111111111111',GITHUB_SHA:'a'.repeat(40),CONTROL_OWNER_EMAILS:'owner@example.test',BOI_ECH_BASE_URL:base.BOI_ECH_BASE_URL,RELAX_PRODUCTION_ENABLED:'true',RELAX_GOOGLE_GUEST_ENABLED:'true'};
function prepared(env={}){const run=spawnSync(process.execPath,['scripts/prepare-cloudflare-production.mjs'],{env:{...cleanEnv,...env},encoding:'utf8'});assert.equal(run.status,0,run.stderr);return fs.readFileSync('wrangler.production.jsonc','utf8');}
test('materializer explicit default DARK, exact full successor and service binding combined with unchanged Relax',()=>{
 const dark=prepared();assert.match(dark,/"AM_RDM_PRODUCTION_ENABLED"\s*:\s*"false"/);assert.doesNotMatch(dark,/RDM_CONTROL|AM_RDM_SOURCE_HEAD/);assert.match(dark,/RELAX_CONTROL/);assert.match(dark,/RELAX_RUNTIME_GATEWAY/);
 const source=prepared(full);for(const [k,v] of Object.entries(full))assert(source.includes(JSON.stringify(k))&&source.includes(JSON.stringify(v)),k);assert.match(source,/"binding"\s*:\s*"RDM_CONTROL"\s*,\s*"service"\s*:\s*"rdm-study-v40"/);assert.match(source,/RELAX_CONTROL/);assert.match(source,/RELAX_RUNTIME_GATEWAY/);assert.doesNotMatch(source,/RDM_PRODUCTION_CONTROL_BRIDGE_SECRET|AM_RDM_INITIAL_OWNER_CASE|RDM_PRODUCTION_ACCESS_CLIENT/);
 for(const invalid of [{AM_RDM_PRODUCTION_ENABLED:'true'},{...full,AM_RDM_SOURCE_HEAD:'a'.repeat(40)},{...full,AM_RDM_PRODUCTION_ORIGIN:'https://wrong.invalid'},{...full,AM_RDM_PRODUCTION_TRANSPORT:'unknown'},{...full,AM_RDM_RELEASE:'wrong'},{...full,AM_RDM_PRODUCTION_ENABLED:' true '}])assert.notEqual(spawnSync(process.execPath,['scripts/prepare-cloudflare-production.mjs'],{env:{...cleanEnv,...invalid},encoding:'utf8'}).status,0);
});
test('live group preserved only when consistent with explicit protected group; no silent keep-vars activation or generic allowlist',()=>{
 const old=preservedProductionEnvironment(settings(),{});assert.equal(old.BOI_ECH_BASE_URL,base.BOI_ECH_BASE_URL);
 assert.deepEqual(preservedProductionEnvironment(settings(full,[bind]),full),old); // no RDM values in copied GITHUB_ENV
 assert.deepEqual(preservedProductionEnvironment(settings(),full),old); // new explicit dark config, currently absent
 for(const [live,expected,extra] of [[full,{},[bind]],[full,{...full,AM_RDM_PRODUCTION_ENABLED:'true'},[bind]],[{AM_RDM_PRODUCTION_ENABLED:'false'},full,[]],[{AM_RDM_PRODUCTION_TRANSPORT:'service-binding'},full,[]],[{...full,AM_RDM_SOURCE_TREE:'a'.repeat(40)},full,[bind]],[full,full,[{...bind,service:'other'}]],[full,full,[]],[{...full,AM_RDM_UNKNOWN:'x'},full,[bind]],[{RDM_PRODUCTION_CONTROL_BRIDGE_SECRET:'NOT_REAL'}, {},[]],[{AM_RDM_INITIAL_OWNER_CASE:'NOT_REAL'}, {},[]]])assert.throws(()=>preservedProductionEnvironment(settings(live,extra),expected));
 assert.throws(()=>preservedProductionEnvironment(settings({},[{name:'AM_RDM_PRODUCTION_ENABLED',type:'secret_text'}]),{}));
 const fullEnabled={...full,AM_RDM_PRODUCTION_ENABLED:'true'};
 assert.throws(()=>preservedProductionEnvironment(settings(),fullEnabled)); // source advisory never accepts unprovisioned secret
 assert.deepEqual(preservedProductionEnvironment(settings({},[{name:'RDM_PRODUCTION_CONTROL_BRIDGE_SECRET',type:'secret_text'}]),fullEnabled),old);
});
test('built artifact must contain explicit DARK or exactly protected release and exact RDM binding',()=>{
 const service={binding:'RDM_CONTROL',service:'rdm-study-v40'};
 assert.doesNotThrow(()=>assertRdmGeneratedConfiguration({AM_RDM_PRODUCTION_ENABLED:'false'},[],{}));
 assert.doesNotThrow(()=>assertRdmGeneratedConfiguration(full,[service],full));
 for(const [vars,services,explicit] of [[{},[],{}],[{AM_RDM_PRODUCTION_ENABLED:'true'},[],{}],[full,[],full],[full,[{...service,service:'wrong'}],full],[full,[{...service,environment:'preview'}],full],[{...full,RDM_PRODUCTION_CONTROL_BRIDGE_SECRET:'NOT_REAL'},[service],full],[{...full,AM_RDM_INITIAL_OWNER_CASE:'NOT_REAL'},[service],full],[{...full,AM_RDM_UNKNOWN:'x'},[service],full]])assert.throws(()=>assertRdmGeneratedConfiguration(vars,services,explicit));
 assert.throws(()=>preservedProductionEnvironment(settings({},[{name:'AM_RDM_INITIAL_OWNER_ENABLED',type:'secret_text'}]),{}));
 assert.throws(()=>preservedProductionEnvironment(settings(full,[bind,bind]),full));
 assert.throws(()=>preservedProductionEnvironment(settings(),{AM_RDM_PRODUCTION_ENABLED:null}));
});
test('explicit service-binding mode requires typed binding and never falls back to public fetch',async()=>{
 const sender=loadTs('app/rdm-account-control.server.ts');const auth=async()=>true,secret='synthetic-binding-only-not-real-secret-xxxxx',account={email:'owner@example.test',role:'owner',owner:true,status:'approved'};
 const cfg={...full,AM_RDM_PRODUCTION_ENABLED:'true',RDM_PRODUCTION_CONTROL_BRIDGE_SECRET:secret};
 assert.equal(sender.readRdmConfig(cfg),null);assert.equal(sender.readRdmConfig({...cfg,RDM_CONTROL:{}}),null);
 let calls=[];const good={async fetch(req){calls.push(req);assert.equal(new URL(req.url).origin,origin);assert.equal(req.redirect,'error');for(const h of ['cf-access-client-id','cf-access-client-secret','cookie'])assert(!req.headers.has(h));if(req.url.endsWith('/__health'))return Response.json({ok:true,application:'russian-display-master',channel:'cloudflare-production',ready:true});if(req.url.endsWith('/api/control/runtime')){assert(req.headers.has('authorization'));return Response.json({applicationId:'rdm',repository:'BlueDragon33/Russian-Display-Master',runtime:'rdm',controlContract:'application-management',controlGeneration:2,sourceTrack:'production',commandBinding:'v1-body-nonce',sharingVersion:2,release,sourceHead:head,sourceTree:tree,authMode:'d1_session'});}assert.equal(req.method,'POST');assert(req.headers.has('authorization'));return Response.json({ok:true,accounts:[],sharePolicy:{registration_mode:'approval_required',revision:1}})}};
 const config=sender.readRdmConfig({...cfg,RDM_CONTROL:good});assert(config);
 let globalCalls=0;const global=async()=>{globalCalls++;throw Error('UNEXPECTED_GLOBAL_FETCH')};
 assert.equal((await sender.executeRdmAccountCommand(config,account,{action:'list'},global,auth)).status,200);assert.equal(calls.length,3);assert.equal(globalCalls,0);
 let wrongCalls=[];const wrong={fetch(req){wrongCalls.push(req.url);return Response.json({ok:true,unexpected:'old G5'})}};const bad=sender.readRdmConfig({...cfg,RDM_CONTROL:wrong});assert(bad);assert.equal((await sender.executeRdmAccountCommand(bad,account,{action:'list'},global,auth)).status,503);assert.equal(wrongCalls.length,2);assert(wrongCalls.every(u=>!u.endsWith('/api/control/accounts')));assert.equal(globalCalls,0);
});

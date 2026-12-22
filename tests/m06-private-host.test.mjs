import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash,sign} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {handlePrivateProof,denyPrivateProof} from '../worker/coursework-maintenance-host.mjs';
import {maintenanceProofBytes} from '../scripts/coursework-maintenance-proof.mjs';
import {COURSEWORK_RECOVERY_REFERENCE} from '../scripts/coursework-maintenance-recipient.mjs';

const hash = x => 'sha256:'+createHash('sha256').update(x).digest('hex');
const canon = x => Array.isArray(x)?x.map(canon):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
function fixture(){
 const now=Date.now();
 const issuer=generateKeyPairSync('ed25519'), custody=generateKeyPairSync('ed25519');
 const pem=x=>x.publicKey.export({format:'pem',type:'spki'});
 const fp=x=>hash(x.publicKey.export({format:'der',type:'spki'}));
 const a={projectId:'project:application-management',profileId:'profile:application-management',repository:'BlueDragon33/Application-Management',domain:'coursework',workId:'work:test',assignmentId:'assignment:test',sourceRevision:'a'.repeat(40),assignmentRevision:1,senderPrincipalId:'actor:sender',recipientPrincipalId:'actor:recipient',recipientGrantId:'grant:test'};
 const pin={...a,principalId:a.recipientPrincipalId,publicKeyPem:pem(issuer),keyFingerprint:fp(issuer),audience:'hub:test',routeDecisionId:'route:test',issuerDecisionId:'decision:test',issuerId:'m06-coursework',workflowDigest:hash('test'),policyVersion:'1.5.0',routeRevision:'b'.repeat(40),routeExpiresAt:new Date(now+60000).toISOString(),grantExpiresAt:new Date(now+60000).toISOString(),recoveryReuseAuthorized:true,recoveryReference:COURSEWORK_RECOVERY_REFERENCE};
 const dispatch={stage:'dispatched',receiptId:'receipt:dispatch',priorReceiptId:null,actorPrincipalId:a.senderPrincipalId,proofRef:'proof:dispatch',proofDigest:hash('test')};
 const cfg={pin,reviewerId:'actor:reviewer',custodianId:'actor:custodian',custodianFingerprint:fp(custody),custodianPublicKeyPem:pem(custody),dispatch,recovery:{evidenceId:'evidence:test',evidenceDigest:hash('test')}};
 const {custodianPublicKeyPem,...hashed}=cfg;
 const scopeDigest=hash(JSON.stringify(canon(hashed)));
 const state={scopeDigest,active:true,issuerAllowed:true,workflowAdopted:true,custodianActive:true,routeAllowed:true,grantAllowed:true,senderCanMutate:true,ownerId:'actor:owner',assignment:a,receipts:[],recordVersion:1};
 const counts={canonical:0,custody:0};
 const env={AM_M06_CASE:cfg,AM_M06_CANONICAL:{readCurrent:async selector=>{counts.canonical++;assert.deepEqual(selector,{projectId:a.projectId,workId:a.workId,assignmentId:a.assignmentId});return state;}},AM_M06_CUSTODY:{readAttestation:async ({kind,...selector})=>{counts.custody++;assert.equal(kind,'dispatch');assert.deepEqual(selector,{projectId:a.projectId,workId:a.workId,assignmentId:a.assignmentId});
 const issuedAt=now-1000,expiresAt=now+50000;
 return {issuedAt,expiresAt,signature:sign(null,maintenanceProofBytes({kind:'m06.maintenance.dispatch.v1',scopeDigest,custodianId:cfg.custodianId,issuedAt,expiresAt,recordVersion:1,prior:[],value:dispatch}),custody.privateKey).toString('base64url')};}}};
 const request=(principalId=a.senderPrincipalId,extra={})=>new Request('https://coursework-proof.internal/receipt',{method:'POST',headers:{'content-type':'application/json','x-m06-principal':a.senderPrincipalId},body:JSON.stringify({projectId:a.projectId,profileId:a.profileId,repository:a.repository,domain:a.domain,workId:a.workId,principalId,input:{receiptRef:dispatch.proofRef},...extra})});
 return {env,state,request,counts};
}
test('sender service entry uses live canonical reads and independent dispatch attestation',async()=>{
 const x=fixture();const r=await handlePrivateProof('sender',x.request(),x.env);
 assert.equal(r.status,200);assert.equal(r.headers.get('x-m06-attestation'),'maintenance-dispatch.v1');
 assert.equal((await r.json()).value.receipt.receiptId,'receipt:dispatch');
 assert.deepEqual(x.counts,{canonical:2,custody:1});
});
test('wrong service entry, body identity or cross-case selectors cannot authorize dispatch',async()=>{
 const x=fixture();
 for(const [role,r] of [['reviewer',x.request()],['executor',x.request()],['other',x.request()],['sender',x.request('actor:reviewer')],['sender',x.request(undefined,{workId:'work:else'})]]) assert.equal((await handlePrivateProof(role,r,x.env)).status,403);
 assert.deepEqual(x.counts,{canonical:0,custody:0});
});
test('revocation, unavailable ports, absent custody and default ingress remain closed',async()=>{
 const x=fixture();x.state.grantAllowed=false;
 assert.equal((await handlePrivateProof('sender',x.request(),x.env)).status,403);
 assert.equal(x.counts.custody,0);
 x.state.grantAllowed=true;
 assert.equal((await handlePrivateProof('sender',x.request(),{...x.env,AM_M06_CUSTODY:null})).status,403);
 assert.equal((await handlePrivateProof('sender',x.request(),{...x.env,AM_M06_CUSTODY:{readAttestation:async()=>null}})).status,403);
 assert.equal(denyPrivateProof().status,404);
 const config=JSON.parse(readFileSync(new URL('../wrangler.m06-private.json',import.meta.url)));
 assert.equal(config.workers_dev,false);assert.equal(config.preview_urls,false);assert.deepEqual(config.routes,[]);
 assert.equal('services' in config,false);
});

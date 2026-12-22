import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash,generateKeyPairSync,sign} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {createMaintenanceProofBinding,maintenanceProofBytes} from "../scripts/coursework-maintenance-proof.mjs";
import {COURSEWORK_RECOVERY_REFERENCE} from "../scripts/coursework-maintenance-recipient.mjs";

const hash=x=>"sha256:"+createHash("sha256").update(x).digest("hex");
const pem=k=>k.export({type:"spki",format:"pem"});
const fp=k=>hash(k.export({type:"spki",format:"der"}));
const NOW=1796660000000,stamp=t=>new Date(t).toISOString();
const reviewerId="principal:review-fixture",custodianId="principal:custody-fixture",ownerId="principal:owner-fixture";
const origin="https://coursework-proof.internal/";
function fixture(t){
  const issuer=generateKeyPairSync("ed25519"),custodian=generateKeyPairSync("ed25519");
  const assignment={projectId:"project:application-management",profileId:"profile:application-management",
    repository:"BlueDragon33/Application-Management",domain:"coursework",workId:"work:staged-fixture",
    assignmentId:"assignment:staged-fixture",sourceRevision:"56619fcafd81d6956c9756456784c154f21cf9f5",
    assignmentRevision:7,senderPrincipalId:"principal:sender-fixture",recipientPrincipalId:"principal:receiver-fixture",
    recipientGrantId:"audit:grant-fixture"};
  const a=assignment;
  const pin={...a,principalId:a.recipientPrincipalId,policyVersion:"1.5.0",routeRevision:"a".repeat(40),
    audience:"runtime:staged-fixture",routeDecisionId:"audit:route-fixture",issuerDecisionId:"issuer:fixture",
    issuerId:"fixture-issuer",workflowDigest:hash("workflow"),publicKeyPem:pem(issuer.publicKey),
    keyFingerprint:fp(issuer.publicKey),routeExpiresAt:stamp(NOW+120000),grantExpiresAt:stamp(NOW+120000),
    recoveryReuseAuthorized:true,recoveryReference:COURSEWORK_RECOVERY_REFERENCE};
  const rid=stage=>"receipt:m06:"+hash(JSON.stringify([...Object.values(a),stage])).slice(7);
  const dispatch={stage:"dispatched",receiptId:"receipt:dispatch-fixture",priorReceiptId:null,
    actorPrincipalId:a.senderPrincipalId,proofRef:"proof:dispatch-fixture",proofDigest:hash("dispatch")};
  const received={stage:"received",receiptId:rid("received"),priorReceiptId:dispatch.receiptId,
    actorPrincipalId:a.recipientPrincipalId,proofRef:"proof:received-fixture",proofDigest:hash("proof:received-fixture")};
  const evidenceId="evidence:staged-fixture";
  const evidenceBinding={...Object.fromEntries(Object.entries(a).slice(0,8)),returnReceiptId:rid("returned"),evidenceId};
  const before={count:2,digest:hash("synthetic-original")};
  const raw=Buffer.from(JSON.stringify({kind:"coursework-recovery-digest.v1",binding:evidenceBinding,
    beforeExport:before,targetBeforeImport:{count:2,digest:hash("synthetic-changed")},afterImport:before,afterReload:before}));
  const recovery={evidenceId,evidenceDigest:hash(raw)};
  const config={pin,reviewerId,custodianId,custodianPublicKeyPem:pem(custodian.publicKey),
    custodianFingerprint:fp(custodian.publicKey),dispatch,recovery};
  const {custodianPublicKeyPem,...signedScope}=config;
  const scopeDigest=hash(maintenanceProofBytes(signedScope));
  const scope=Object.fromEntries(Object.entries(a).slice(0,5));
  const input={sourceRevision:a.sourceRevision,assignmentId:a.assignmentId,assignmentRevision:a.assignmentRevision,
    returnReceiptId:rid("returned"),...recovery};
  const staged={...input,receivedReceiptId:received.receiptId,recordVersion:a.assignmentRevision+2};
  const state={scopeDigest,active:true,issuerAllowed:true,workflowAdopted:true,custodianActive:true,
    routeAllowed:true,grantAllowed:true,senderCanMutate:true,ownerId,reviewerId,canReview:true,
    assignment:a,recordVersion:staged.recordVersion,receipts:[dispatch,received]};
  const db=new DatabaseSync(":memory:");t.after(()=>db.close());
  db.exec("CREATE TABLE fixture (state TEXT NOT NULL)");
  db.prepare("INSERT INTO fixture VALUES (?)").run(JSON.stringify(state));
  const snapshot=()=>({state:db.prepare("SELECT state FROM fixture").get().state,
    writes:db.prepare("SELECT total_changes() AS n").get().n});
  // No write port is exposed to the named binding; the fixture seeds only two receipts.
  const readState=()=>JSON.parse(snapshot().state);
  const attest=(kind,patch={},key=custodian.privateKey)=>{
    const claims={kind:"m06.maintenance."+kind+".v1",scopeDigest,custodianId,issuedAt:NOW-1000,
      expiresAt:NOW+100000,recordVersion:kind==="dispatch"?a.assignmentRevision:staged.recordVersion,
      prior:kind==="dispatch"?[]:[dispatch,received],value:kind==="dispatch"?dispatch:input,...patch};
    return {issuedAt:claims.issuedAt,expiresAt:claims.expiresAt,signature:sign(null,maintenanceProofBytes(claims),key).toString("base64url"),
      ...(kind==="recovery"?{bytes:raw}:{})};
  };
  const execActor={authenticated:true,principalId:a.recipientPrincipalId,kind:"executor",scopeDigest,keyFingerprint:pin.keyFingerprint};
  const reviewActor={authenticated:true,principalId:reviewerId,kind:"human",scopeDigest};
  const actor=id=>({...reviewActor,principalId:id});
  async function call({path="recovery",caller=execActor,bodyActor=caller?.principalId??a.recipientPrincipalId,
    selector=staged,scopePatch={},address=origin,until=NOW+60000,statePatch={},lastPatch={},record=attest("recovery"),
    clock=()=>NOW}={}){
    let reads=0;
    const binding=createMaintenanceProofBinding({config,resolveCaller:async()=>caller,clock,
      readCurrent:async()=>({...readState(),...statePatch,...(++reads>1?lastPatch:{})}),
      readAttestation:async kind=>kind==="dispatch"?attest("dispatch"):record});
    const before=snapshot();
    const response=await binding.fetch(new Request(address+path,{method:"POST",
      headers:{"content-type":"application/json","x-m06-proof-until":String(until)},
      body:JSON.stringify({...scope,...scopePatch,principalId:bodyActor,input:selector})}));
    assert.deepEqual(snapshot(),before,"read-only: bytes and SQLite change count unchanged");
    assert.equal(readState().receipts.length,2);
    return response;
  }
  return {a,staged,input,received,raw,call,attest,execActor,reviewActor,actor,state,issuer};
}
test("executor reads exact staged bytes independently; no reviewer sign-off or third receipt",async t=>{
  const f=fixture(t),r=await f.call({statePatch:{canReview:false}});
  assert.equal(r.status,200);assert.equal(r.headers.get("x-m06-attestation"),"maintenance-recovery.v2");
  assert.equal(r.headers.get("cache-control"),"private, no-store");
  const bytes=Buffer.from(await r.arrayBuffer());
  assert.deepEqual(bytes,f.raw);assert.equal(hash(bytes),f.staged.evidenceDigest);
});
test("independent reviewer gets exact verified staged metadata, never raw bytes",async t=>{
  const f=fixture(t),r=await f.call({path:"staged-review",caller:f.reviewActor});
  assert.equal(r.status,200);assert.equal(r.headers.get("x-m06-attestation"),"maintenance-staged-review.v1");
  assert.deepEqual(await r.json(),{workId:f.a.workId,principalId:reviewerId,value:f.staged});
});
test("legacy read without received ID and recordVersion fails closed",async t=>{
  const f=fixture(t);assert.equal((await f.call({selector:f.input})).status,403);
});
test("denies mismatched staged selector or scope, retains exactly two receipts",async t=>{
  const f=fixture(t);
  for(const [key,value] of Object.entries({sourceRevision:"b".repeat(40),assignmentRevision:8,
    recordVersion:10,receivedReceiptId:"receipt:other",evidenceDigest:hash("wrong"),evidenceId:"evidence:other",
    returnReceiptId:"receipt:other",assignmentId:"assignment:other"}))
    assert.equal((await f.call({selector:{...f.staged,[key]:value}})).status,403,key);
  for(const scopePatch of [{workId:"work:other"},{projectId:"project:other"},{domain:"visa"}])
    assert.equal((await f.call({scopePatch})).status,403);
});
test("denies cross-principal, missing auth, wrong key and public URL",async t=>{
  const f=fixture(t);
  for(const attempt of [{caller:f.reviewActor,bodyActor:f.a.recipientPrincipalId},
    {caller:f.actor(f.a.senderPrincipalId),bodyActor:f.a.recipientPrincipalId},
    {caller:f.actor(ownerId),bodyActor:f.a.recipientPrincipalId},{caller:null},{caller:{...f.execActor,authenticated:false}},
    {caller:{...f.execActor,keyFingerprint:hash("other")}},
    {caller:{...f.execActor,scopeDigest:hash("other")}},{address:"https://public.invalid/"},
    {path:"staged-review",caller:f.execActor,bodyActor:reviewerId},
    {path:"staged-review",caller:f.actor(ownerId),bodyActor:reviewerId},
    {path:"staged-review",caller:f.actor(f.a.senderPrincipalId),bodyActor:reviewerId}])
    assert.equal((await f.call(attempt)).status,403);
});
test("independent reviewer must hold current scoped review permission",async t=>{
  const f=fixture(t);
  for(const extra of [{statePatch:{canReview:false}},{statePatch:{reviewerId:"principal:other"}},
    {lastPatch:{canReview:false}},{record:null},{record:{...f.attest("recovery"),bytes:Buffer.from("tampered")}}])
    assert.equal((await f.call({path:"staged-review",caller:f.reviewActor,...extra})).status,403);
});
test("denies missing or wrong artifact, custody signature, version, expiry and changed snapshot",async t=>{
  const f=fixture(t);
  for(const extra of [{record:null},{record:{...f.attest("recovery"),bytes:Buffer.from("tampered")}},
    {record:f.attest("recovery",{recordVersion:8})},{record:f.attest("recovery",{prior:[]})},
    {record:f.attest("recovery",{},f.issuer.privateKey)},{record:f.attest("recovery",{expiresAt:NOW-1})},
    {until:NOW},{until:NOW+110000},{until:undefined,clock:()=>NOW+120000},{statePatch:{recordVersion:10}},{lastPatch:{active:false}},
    {lastPatch:{recordVersion:10}}]) assert.equal((await f.call(extra)).status,403);
});
test("staged routes require exactly dispatched+received, not 0/1/3 receipts",async t=>{
  const f=fixture(t);
  const returned={...f.received,stage:"returned",receiptId:f.staged.returnReceiptId,priorReceiptId:f.received.receiptId,
    proofRef:"proof:return-fixture",proofDigest:hash("proof:return-fixture")};
  for(const receipts of [[],f.state.receipts.slice(0,1),[...f.state.receipts,returned]]){
    const recoveryOutcome=receipts.length===3?{status:"PASS",returnReceiptId:f.staged.returnReceiptId,
      evidenceId:f.staged.evidenceId,evidenceDigest:f.staged.evidenceDigest}:undefined;
    const statePatch={receipts,recordVersion:f.a.assignmentRevision+receipts.length,recoveryOutcome};
    for(const mode of [{},{path:"staged-review",caller:f.reviewActor}])
      assert.equal((await f.call({...mode,statePatch})).status,403);
    // The projected 3-receipt chain is valid for legacy independent review, not staged reads.
    if(receipts.length===3){
      const r=await f.call({path:"receipt",caller:f.reviewActor,selector:{receiptRef:"proof:dispatch-fixture"},statePatch});
      assert.equal(r.status,200);
      assert.equal((await r.json()).value.receipt.stage,"dispatched");
    }
  }
});
test("legacy dispatch review remains separate from staged verification",async t=>{
  const f=fixture(t),r=await f.call({path:"receipt",caller:f.reviewActor,selector:{receiptRef:"proof:dispatch-fixture"},record:null});
  assert.equal(r.status,200);assert.equal((await r.json()).value.receipt.stage,"dispatched");
});

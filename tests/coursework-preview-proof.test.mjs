import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash,generateKeyPairSync,sign} from "node:crypto";
import {readFileSync} from "node:fs";
import {fetchCourseworkPreviewProof} from "../worker/coursework-proof.mjs";

const NOW=1796660000, SHA="d".repeat(40);
const scope={projectId:"project:application-management",profileId:"profile:application-management",
  repository:"BlueDragon33/Application-Management",domain:"coursework"};
const a={...scope,workId:"work:m06-fixture",assignmentId:"assignment:m06-fixture",sourceRevision:SHA,assignmentRevision:1,
  senderPrincipalId:"hub:sender",recipientPrincipalId:"hub:recipient",recipientGrantId:"grant:coursework"};
const digest=x=>"sha256:"+createHash("sha256").update(x).digest("hex");
const receipt=(stage,i)=>({stage,receiptId:"receipt:r"+i,priorReceiptId:i===1?null:"receipt:r"+(i-1),
  actorPrincipalId:i===1?a.senderPrincipalId:a.recipientPrincipalId,proofRef:"proof:r"+i,proofDigest:digest(stage)});
const key=generateKeyPairSync("ed25519");
const exported=key.publicKey.export({format:"jwk"}).x;
const o={status:"PASS",returnReceiptId:"receipt:r3",evidenceId:"evidence:r3"};
const b={...scope,workId:a.workId,assignmentId:a.assignmentId,sourceRevision:SHA,assignmentRevision:1,
  returnReceiptId:o.returnReceiptId,evidenceId:o.evidenceId};
const before={count:2,digest:"sha256:452fe8ae4c06a7a05c28706c5f89929c3d54e688ad9f98680f01a72533b91455"};
const raw=Buffer.from(JSON.stringify({kind:"coursework-recovery-digest.v1",binding:b,beforeExport:before,
  targetBeforeImport:{count:2,digest:"sha256:9c8a65b6ad69c84e10a6a409f34505086c6680910a30c56d7d99db9fa97c64ce"},afterImport:before,afterReload:before}));
o.evidenceDigest=digest(raw);
const p={issuedAt:NOW-10,expiresAt:NOW+60,assignment:a,
  receipts:[receipt("dispatched",1),receipt("received",2),receipt("returned",3)],outcome:o,recovery:raw.toString("base64url")};
const make = value=>{
  const bytes=Buffer.from(JSON.stringify(value));
  const signature=sign(null,Buffer.concat([Buffer.from("application-management/coursework-preview-proof/v1\n"),bytes]),key.privateKey);
  return {APPLICATION_MANAGEMENT_DEPLOYMENT_CHANNEL:"cloudflare-preview",APPLICATION_MANAGEMENT_BUILD_REVISION:SHA,
    COURSEWORK_PREVIEW_ISSUER_PUBLIC_KEY:exported,COURSEWORK_PREVIEW_PROOF_SNAPSHOT:bytes.toString("base64url")+"."+signature.toString("base64url")};
};
const env=make(p);
const request=(op,input={},override={},principalId=a.recipientPrincipalId,host="https://coursework-proof.internal")=>
  new Request(host+"/"+op,{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({...scope,workId:a.workId,principalId,input,...override})});
const run=(q,e=env)=>fetchCourseworkPreviewProof(q,e,NOW);
const checkClosed=async (q,e)=>assert.equal((await run(q,e)).status,404);
test("provides exact Hub context, recipient grant and full receipt chain", async()=>{
  const read=async q=>{
    const response=await run(q);
    assert.equal(response.status,200);assert.equal(response.headers.get("cache-control"),"private, no-store");
    return (await response.json()).value;
  };
  assert.deepEqual(await read(request("context")),{...scope,workId:a.workId,sourceRevision:SHA,senderPrincipalId:a.senderPrincipalId});
  assert.deepEqual(await read(request("recipient",{sourceRevision:SHA,senderPrincipalId:a.senderPrincipalId})),
    {projectId:a.projectId,domain:"coursework",principalId:a.recipientPrincipalId,grantId:a.recipientGrantId});
  for(const r of p.receipts)assert.deepEqual((await read(request("receipt",{receiptRef:r.proofRef}))).receipt,r);
});
test("returns only matched digest-only recovery bytes",async()=>{
  const input={sourceRevision:SHA,assignmentId:a.assignmentId,assignmentRevision:1,returnReceiptId:o.returnReceiptId,
    evidenceId:o.evidenceId,evidenceDigest:o.evidenceDigest};
  const r=await run(request("recovery",input));
  assert.equal(r.headers.get("content-type"),"application/octet-stream");assert.deepEqual(Buffer.from(await r.arrayBuffer()),raw);
  await checkClosed(request("recovery",{...input,evidenceId:"evidence:other"}));
});
test("accepts signed partial chain without unlocking result",async()=>{
  const partial=make({...p,receipts:p.receipts.slice(0,1),recovery:null,outcome:null});
  assert.equal((await run(request("receipt",{receiptRef:"proof:r1"}),partial)).status,200);
  await checkClosed(request("receipt",{receiptRef:"proof:r3"}),partial);
});
test("denies missing signer, damaged/forged snapshot, wrong build and Production",async()=>{
  const badSigner=generateKeyPairSync("ed25519").publicKey.export({format:"jwk"}).x;
  for(const change of [{COURSEWORK_PREVIEW_ISSUER_PUBLIC_KEY:undefined},{COURSEWORK_PREVIEW_ISSUER_PUBLIC_KEY:badSigner},
    {COURSEWORK_PREVIEW_PROOF_SNAPSHOT:env.COURSEWORK_PREVIEW_PROOF_SNAPSHOT.replace(/^./,"A")},
    {APPLICATION_MANAGEMENT_BUILD_REVISION:"0".repeat(40)},{APPLICATION_MANAGEMENT_DEPLOYMENT_CHANNEL:"cloudflare-production"}]){
    await checkClosed(request("context"),{...env,...change});
  }
});
test("denies expired, future or overly long proof",async()=>{
  for(const delta of [{expiresAt:NOW},{issuedAt:NOW+1},{expiresAt:NOW+901}]){
    await checkClosed(request("context"),make({...p,...delta}));
  }
});
test("denies wrong work, actor, scope, URL, oversize and claimed browser flags",async()=>{
  for(const q of [request("context",{},{workId:"work:other"}),request("context",{},{},"hub:stranger"),
    request("context",{},{domain:"visa"}),request("context",{},{},a.senderPrincipalId,"https://external.invalid"),
    request("context",{},{padding:"x".repeat(4097)}),request("context",{status:"PASS"}),
    request("receipt",{receiptRef:"https://external.invalid/artifact"})]){
    await checkClosed(q);
  }
});
test("denies re-ordered receipts, unlinked return, and corrupt or augmented recovery",async()=>{
  for(const value of [{...p,receipts:[p.receipts[1],p.receipts[0],p.receipts[2]]},
    {...p,outcome:{...o,returnReceiptId:"receipt:other"}},
    {...p,recovery:Buffer.from("{}").toString("base64url")},
    (()=>{const bytes=Buffer.from(JSON.stringify({...JSON.parse(raw),student:"synthetic extra"}));
      return {...p,recovery:bytes.toString("base64url"),outcome:{...o,evidenceDigest:digest(bytes)}};})(),
    (()=>{const bytes=Buffer.from(JSON.stringify({...JSON.parse(raw),targetBeforeImport:before}));
      return {...p,recovery:bytes.toString("base64url"),outcome:{...o,evidenceDigest:digest(bytes)}};})()]){
    await checkClosed(request("context"),make(value));
  }
});
test("only the explicit Preview artifact wires the named Cloudflare entrypoint",()=>{
  const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
  const source=read("worker/index.ts"), preview=read("worker/preview-entry.ts");
  assert.doesNotMatch(source,/cloudflare:workers|CourseworkPreviewProof|coursework-proof\.mjs/);
  assert.match(source,/export default worker/);
  assert.match(preview,/export \{ default \} from "\.\/index"/);
  assert.match(preview,/export class CourseworkPreviewProof extends WorkerEntrypoint/);
  assert.equal(preview.match(/fetchCourseworkPreviewProof\(/g)?.length,1);
  assert.match(read("wrangler.cloudflare.example.jsonc"),/"main": "\.\/worker\/preview-entry\.ts"/);
  assert.match(read("wrangler.production.example.jsonc"),/"main": "\.\/worker\/index\.ts"/);
  assert.match(read("wrangler.local.jsonc"),/"main": "\.\/worker\/index\.ts"/);
  assert.match(read("vite.config.ts"),/main: "\.\/worker\/index\.ts"/);
});

const ORIGIN = "https://coursework-proof.internal";
const SCOPE = Object.freeze({projectId:"project:application-management",profileId:"profile:application-management",
  repository:"BlueDragon33/Application-Management",domain:"coursework"});
const STAGES = ["dispatched","received","returned"];
const ENCODER = new TextEncoder();
const DECODER = new TextDecoder("utf-8",{fatal:true});
const TAG = ENCODER.encode("application-management/coursework-preview-proof/v1\n");
const LIMIT = 16384;
const FIXTURE = "sha256:452fe8ae4c06a7a05c28706c5f89929c3d54e688ad9f98680f01a72533b91455";
const CHANGED_FIXTURE = "sha256:9c8a65b6ad69c84e10a6a409f34505086c6680910a30c56d7d99db9fa97c64ce";
const id = s => typeof s === "string" && s.length <= 160 && /^[a-z][a-z0-9-]*:[A-Za-z0-9._:-]+$/.test(s);
const hash = s => typeof s === "string" && /^sha256:[a-f0-9]{64}$/.test(s);
const sha = s => typeof s === "string" && /^[a-f0-9]{40}$/.test(s);
const exact = (obj,keys) => obj && typeof obj === "object" && !Array.isArray(obj) &&
  Object.keys(obj).length === keys.length && keys.every(k=>Object.hasOwn(obj,k));
const same = (a,b,keys) => keys.every(k=>a?.[k]===b?.[k]);
const scopeKeys = Object.keys(SCOPE);
const assignmentKeys = [...scopeKeys,"workId","assignmentId","sourceRevision","assignmentRevision",
  "senderPrincipalId","recipientPrincipalId","recipientGrantId"];
const evidenceKeys = ["sourceRevision","assignmentId","assignmentRevision","returnReceiptId","evidenceId","evidenceDigest"];
const responseHeaders = {"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const closed = () => new Response(null,{status:404,headers:responseHeaders});
const json = (workId,principalId,value) => {
  const bytes=ENCODER.encode(JSON.stringify({workId,principalId,value}));
  return bytes.length <= LIMIT ? new Response(bytes,{headers:{...responseHeaders,"content-type":"application/json"}}) : closed();
};
function base64url(str,max) {
  if(typeof str!=="string"||!str.length||str.length>Math.ceil(max*4/3)||!/^[A-Za-z0-9_-]+$/.test(str)) return null;
  const decoded=atob(str.replaceAll("-","+").replaceAll("_","/"));
  return decoded.length<=max ? Uint8Array.from(decoded,c=>c.charCodeAt(0)) : null;
}
async function sha256(bytes) {
  return "sha256:"+Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
}
async function readRequest(request) {
  if(!request.body) return null;
  const reader=request.body.getReader();
  const out=new Uint8Array(4096);
  let length=0;
  try {
    for(;;) {
      const item=await reader.read();
      if(item.done) break;
      if(length+item.value.length>out.length){await reader.cancel();return null;}
      out.set(item.value,length);
      length+=item.value.length;
    }
  } finally {reader.releaseLock();}
  return JSON.parse(DECODER.decode(out.subarray(0,length)));
}
function validAssignment(a,revision) {
  return exact(a,assignmentKeys) && same(a,SCOPE,scopeKeys) && sha(a.sourceRevision) && a.sourceRevision===revision &&
    Number.isSafeInteger(a.assignmentRevision) && a.assignmentRevision>0 &&
    ["workId","assignmentId","senderPrincipalId","recipientPrincipalId","recipientGrantId"].every(key=>id(a[key])) &&
    a.senderPrincipalId!==a.recipientPrincipalId;
}
function validReceipts(receipts,a) {
  if(!Array.isArray(receipts)||receipts.length>3)return false;
  const ids=new Set(),refs=new Set();
  return receipts.every((r,i)=>{
    if(!exact(r,["stage","receiptId","priorReceiptId","actorPrincipalId","proofRef","proofDigest"])||
      r.stage!==STAGES[i]||!id(r.receiptId)||!id(r.proofRef)||!hash(r.proofDigest)||
      ids.has(r.receiptId)||refs.has(r.proofRef)||
      r.priorReceiptId!==(i===0?null:receipts[i-1].receiptId)||
      r.actorPrincipalId!==(i===0?a.senderPrincipalId:a.recipientPrincipalId))return false;
    ids.add(r.receiptId);refs.add(r.proofRef);return true;
  });
}
async function verifiedRecovery(encoded,a,o) {
  const bytes=base64url(encoded,LIMIT);
  if(!bytes||await sha256(bytes)!==o.evidenceDigest)return null;
  const r=JSON.parse(DECODER.decode(bytes));
  const bindingKeys=[...scopeKeys,"workId",...evidenceKeys.slice(0,-1)];
  if(!exact(r,["kind","binding","beforeExport","targetBeforeImport","afterImport","afterReload"])||
    r.kind!=="coursework-recovery-digest.v1"||!exact(r.binding,bindingKeys)||
    !same(r.binding,{...a,...o},bindingKeys))return null;
  const keys=["count","digest"];
  const before=r.beforeExport,target=r.targetBeforeImport;
  const isState=value=>exact(value,keys)&&hash(value.digest)&&Number.isSafeInteger(value.count)&&value.count>=0;
  if(!isState(before)||before.count!==2||before.digest!==FIXTURE||
    !isState(target)||target.count!==2||target.digest!==CHANGED_FIXTURE||
    ![r.afterImport,r.afterReload].every(value=>isState(value)&&same(value,before,keys)))return null;
  return bytes;
}
async function release(env,now) {
  if(env?.APPLICATION_MANAGEMENT_DEPLOYMENT_CHANNEL!=="cloudflare-preview")return null;
  const encoded=env.COURSEWORK_PREVIEW_PROOF_SNAPSHOT;
  if(typeof encoded!=="string"||encoded.length>50000)return null;
  const publicKey=base64url(env.COURSEWORK_PREVIEW_ISSUER_PUBLIC_KEY,32);
  if(publicKey?.length!==32)return null;
  const [payload,signature,...extra]=encoded.split(".");
  if(extra.length)return null;
  const raw=base64url(payload,32768),sig=base64url(signature,64);
  if(!raw||sig?.length!==64)return null;
  const key=await crypto.subtle.importKey("raw",publicKey,"Ed25519",false,["verify"]);
  const framed=new Uint8Array(TAG.length+raw.length);
  framed.set(TAG);framed.set(raw,TAG.length);
  if(!await crypto.subtle.verify("Ed25519",key,sig,framed))return null;
  const p=JSON.parse(DECODER.decode(raw));
  if(!exact(p,["issuedAt","expiresAt","assignment","receipts","outcome","recovery"])||
    !Number.isSafeInteger(p.issuedAt)||!Number.isSafeInteger(p.expiresAt)||p.issuedAt>now||
    p.expiresAt<=now||p.expiresAt-p.issuedAt>15*60||
    !validAssignment(p.assignment,env.APPLICATION_MANAGEMENT_BUILD_REVISION)||!validReceipts(p.receipts,p.assignment))return null;
  let bytes=null;
  if(p.receipts.length===3){
    const o=p.outcome;
    if(!exact(o,["status","returnReceiptId","evidenceId","evidenceDigest"])||
      !["PASS","FAIL","BLOCKED"].includes(o.status)||o.returnReceiptId!==p.receipts[2].receiptId||
      !id(o.evidenceId)||!hash(o.evidenceDigest))return null;
    if(o.status==="PASS"){
      bytes=await verifiedRecovery(p.recovery,p.assignment,o);
      if(!bytes)return null;
    } else if(p.recovery!==null)return null;
  } else if(p.outcome!==null||p.recovery!==null)return null;
  return {...p,bytes};
}

/** To be invoked ONLY from the named AM service entrypoint: signed and short-lived synthetic proof.
 * The authorized issuer must validate the current grant and real evidence before signing. */
export async function fetchCourseworkPreviewProof(request,env,now=Math.floor(Date.now()/1000)){
  try {
    const url=new URL(request.url);
    const op=url.pathname.slice(1);
    if(url.origin!==ORIGIN||url.username||url.password||url.search||url.hash||request.method!=="POST"||
      !["context","recipient","receipt","recovery"].includes(op)||
      request.headers.get("content-type")!=="application/json")return closed();
    const q=await readRequest(request);
    if(!exact(q,[...scopeKeys,"workId","principalId","input"])||!same(q,SCOPE,scopeKeys)||
      !id(q.workId)||!id(q.principalId))return closed();
    const p=await release(env,now);
    if(!p)return closed();
    const a=p.assignment;
    if(q.workId!==a.workId||![a.senderPrincipalId,a.recipientPrincipalId].includes(q.principalId))return closed();
    const result=value=>json(q.workId,q.principalId,value);
    if(op==="context" && exact(q.input,[])) return result({...SCOPE,workId:a.workId,sourceRevision:a.sourceRevision,
      senderPrincipalId:a.senderPrincipalId});
    if(op==="recipient" && exact(q.input,["sourceRevision","senderPrincipalId"]) && same(q.input,a,["sourceRevision","senderPrincipalId"])){
      return result({projectId:a.projectId,domain:a.domain,principalId:a.recipientPrincipalId,grantId:a.recipientGrantId});
    }
    if(op==="receipt" && exact(q.input,["receiptRef"])){
      const receipt=p.receipts.find(r=>r.proofRef===q.input.receiptRef);
      if(receipt)return result({assignment:a,receipt,...(receipt.stage==="returned"?{recoveryOutcome:p.outcome}:{})});
    }
    if(op==="recovery" && p.bytes && exact(q.input,evidenceKeys) && same(q.input,{...a,...p.outcome},evidenceKeys)){
      return new Response(p.bytes,{headers:{...responseHeaders,"content-type":"application/octet-stream"}});
    }
    return closed();
  } catch{return closed();}
}

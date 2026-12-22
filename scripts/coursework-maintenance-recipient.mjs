import { createHash } from "node:crypto";

// Server-only adapter for an explicitly authorized 1.5 maintenance lane.
// Not imported by the public Worker, Preview entry, or browser. No transport,
// credential storage, canonical receipt issuance, or grant creation here.
const projectId = "project:application-management";
const profileId = "profile:application-management";
const repository = "BlueDragon33/Application-Management";
const domain = "coursework";
const policyVersion = "1.5.0";
const stages = ["dispatched", "received", "returned"];
const id = value => typeof value === "string" && value.length <= 160 && /^[a-z][a-z0-9-]*:[A-Za-z0-9._:-]+$/.test(value);
const digest = value => typeof value === "string" && /^sha256:[a-f0-9]{64}$/.test(value);
const sha = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
const integer = value => Number.isSafeInteger(value) && value > 0;
const same = (a,b,keys) => !!a && !!b && keys.every(k=>a[k]===b[k]);
const assignmentKeys = ["projectId","profileId","repository","domain","workId","assignmentId","sourceRevision","assignmentRevision","senderPrincipalId","recipientPrincipalId","recipientGrantId"];
const fixed = {projectId,profileId,repository,domain};
// A reference to prior measured, LOCAL evidence, never a new receipt or PASS.
// The Hub must authorize reuse on the assigned revision and verify the source.
export const COURSEWORK_RECOVERY_REFERENCE = Object.freeze({
  repository:"BlueDragon33/Software-Blueprint-Hub",
  revision:"cb7829ac2c7c22b75b0bc1860fdc5b7d47e09d64",
  path:"experiments/d1-publication/M06-coursework-browser-receipt.json",
  gitBlob:"eac644381c6c5f4f7b92a9cdec3208a7b53e1794"
});
const reject = reason => Object.freeze({ok:false,reason});
const receiptKeys = ["stage","receiptId","priorReceiptId","actorPrincipalId","proofRef","proofDigest"];
const operation = (a,stage) => "coursework-op:"+createHash("sha256")
  .update(JSON.stringify([...assignmentKeys.map(k=>a[k]),stage])).digest("hex");

export function createCourseworkMaintenanceRecipient({pin,readCurrent,prepareProof,submitRecipient,sign,clock=Date.now}) {
  // pin comes from approved deployment-owned configuration, never request JSON.
  const a=Object.freeze(Object.fromEntries(assignmentKeys.map(k=>[k,pin?.[k]])));
  const cfg=Object.freeze({audience:pin?.audience,issuerId:pin?.issuerId,workflowDigest:pin?.workflowDigest,
    keyFingerprint:pin?.keyFingerprint});
  if(!same(a,fixed,Object.keys(fixed)) || ![a.workId,a.assignmentId,a.senderPrincipalId,a.recipientPrincipalId,a.recipientGrantId,cfg.audience].every(id) ||
    a.senderPrincipalId===a.recipientPrincipalId || !sha(a.sourceRevision) || !integer(a.assignmentRevision) ||
    !/^[a-z][a-z0-9-]{1,79}$/.test(cfg.issuerId??"") || !digest(cfg.workflowDigest) || !digest(cfg.keyFingerprint) ||
    ![readCurrent,prepareProof,submitRecipient,sign,clock].every(x=>typeof x==="function")) throw new TypeError("COURSEWORK_MAINTENANCE_CONFIG_INVALID");
  const context=Object.freeze({...a,...cfg,policyVersion});
  async function read() {
    const s=await readCurrent(context), now=clock(), g=s?.grant;
    if(!Number.isSafeInteger(now) || !same(s?.assignment,a,assignmentKeys) || !integer(s?.recordVersion) || s.recordVersion<a.assignmentRevision ||
      s?.operatingRouteApproved!==true || !same(g,{grantId:a.recipientGrantId,principalId:a.recipientPrincipalId,...cfg,policyVersion},
        ["grantId","principalId","issuerId","workflowDigest","keyFingerprint","policyVersion","audience"]) ||
      g.active!==true || g.issuerAllowed!==true || g.workflowAdopted!==true || g.distinctFromSystemOwner!==true ||
      !Number.isSafeInteger(g.expiresAt) || g.expiresAt<=now) return null;
    const rs=s.receipts;
    if(!Array.isArray(rs) || rs.length<1 || rs.length>3 || s.recordVersion<a.assignmentRevision+rs.length ||
      new Set(rs.map(r=>r?.receiptId)).size!==rs.length || new Set(rs.map(r=>r?.proofRef)).size!==rs.length ||
      !rs.every((r,i)=>r?.stage===stages[i] && id(r.receiptId) && id(r.proofRef) && digest(r.proofDigest) &&
        r.priorReceiptId===(i===0?null:rs[i-1].receiptId) && r.actorPrincipalId===(i===0?a.senderPrincipalId:a.recipientPrincipalId))) return null;
    const outcome=s.recoveryOutcome;
    if(rs.length===3 ? !outcome || !["PASS","FAIL","BLOCKED"].includes(outcome.status) ||
      outcome.returnReceiptId!==rs[2].receiptId || !id(outcome.evidenceId) || !digest(outcome.evidenceDigest) : outcome!==undefined) return null;
    return {recordVersion:s.recordVersion,receipts:rs.map(r=>Object.freeze(Object.fromEntries(receiptKeys.map(k=>[k,r[k]])))),
      expiresAt:g.expiresAt,recoveryReuseAuthorized:s.recoveryReuseAuthorized===true,
      recoveryOutcome:outcome?Object.freeze({status:outcome.status,returnReceiptId:outcome.returnReceiptId,evidenceId:outcome.evidenceId,evidenceDigest:outcome.evidenceDigest}):undefined};
  }
  async function signed(claims) {
    const signature=await sign(Object.freeze(claims)); // exact JSON UTF-8 bytes, Ed25519; external key custody
    if(typeof signature!=="string"||!/^[A-Za-z0-9_-]{86}$/.test(signature)) throw new Error("COURSEWORK_SIGNATURE_INVALID");
    return Object.freeze({claims:Object.freeze(claims),signature});
  }
  const observed=(s,index,replayed)=>Object.freeze({ok:true,replayed,workId:a.workId,assignmentId:a.assignmentId,
    recordVersion:s.recordVersion,receipt:s.receipts[index],...(index===2?{recoveryOutcome:s.recoveryOutcome}:{})});
  const windowFor=s=>{
    const now=clock(), expiry=Math.min(s.expiresAt,now+60_000);
    if(!Number.isSafeInteger(now)||expiry<=now) throw new Error("COURSEWORK_GRANT_EXPIRED");
    return {issuedAt:new Date(now).toISOString(),expiresAt:new Date(expiry).toISOString()};
  };
  return async function execute(stage) {
    if(stage!=="received"&&stage!=="returned") return reject("RECIPIENT_STAGE_INVALID");
    const index=stages.indexOf(stage);
    try {
      let s=await read();
      if(!s) return reject("AUTHORITY_OR_ASSIGNMENT_UNVERIFIED");
      if(s.receipts.length>index) return observed(s,index,true);
      if(s.receipts.length!==index) return reject("PREDECESSOR_MISSING");
      if(stage==="returned"&&!s.recoveryReuseAuthorized) return reject("RECOVERY_REUSE_NOT_AUTHORIZED");
      const operationId=operation(a,stage), version=s.recordVersion, prior=s.receipts;
      const samePrior=state=>prior.every((r,i)=>same(state.receipts[i],r,receiptKeys));
      // Prepare authenticates a fresh intent and issues a proof reference, NOT a
      // canonical receipt. It must not depend on the target stage already existing.
      const intent={kind:"blueprint.coursework-recipient-prepare.v1",...a,...cfg,policyVersion,
        stage,operationId,expectedRecordVersion:version,priorReceiptId:s.receipts[index-1].receiptId,
        recoveryReference:stage==="returned"?COURSEWORK_RECOVERY_REFERENCE:null,...windowFor(s)};
      const proof=await prepareProof(await signed(intent));
      if(!same(proof,{workId:a.workId,assignmentId:a.assignmentId,principalId:a.recipientPrincipalId,stage,operationId,expectedRecordVersion:version},
        ["workId","assignmentId","principalId","stage","operationId","expectedRecordVersion"]) || !id(proof?.receiptRef)) return reject("PROOF_REFERENCE_UNVERIFIED");
      // Re-read before commit; Hub must also check live authority within its CAS.
      s=await read();
      if(!s) return reject("AUTHORITY_OR_ASSIGNMENT_UNVERIFIED");
      if(s.receipts.length>index) return observed(s,index,true);
      if(s.recordVersion!==version||s.receipts.length!==index||!samePrior(s)) return reject("RECORD_CHANGED");
      if(stage==="returned"&&!s.recoveryReuseAuthorized) return reject("RECOVERY_REUSE_NOT_AUTHORIZED");
      // Exact ordered claims already understood by Hub createCourseworkRecipientCommand.
      const claims={kind:"blueprint.coursework-recipient.v1",projectId,domain,audience:cfg.audience,
        workflowDigest:cfg.workflowDigest,principalId:a.recipientPrincipalId,workId:a.workId,
        expectedRecordVersion:version,receiptRef:proof.receiptRef,...windowFor(s)};
      try { await submitRecipient(await signed(claims)); } catch { /* uncertain commit: read back, never auto-retry */ }
      const after=await read();
      if(!after || after.recordVersion!==version+1 || after.receipts.length!==index+1 ||
        !samePrior(after) || after.receipts[index].proofRef!==proof.receiptRef || after.receipts[index].priorReceiptId!==intent.priorReceiptId) return reject("COMMIT_NOT_CONFIRMED");
      return observed(after,index,false);
    } catch { return reject("PROTECTED_ROUTE_UNAVAILABLE"); }
  };
}

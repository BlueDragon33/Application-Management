import {createHash, createPublicKey, verify} from "node:crypto";
import {COURSEWORK_RECOVERY_REFERENCE} from "./coursework-maintenance-recipient.mjs";

// Server-only, named private binding. No default Worker export, route, signing,
// storage or authority writer. Caller identity MUST come from a trusted host
// channel outside the request. readCurrent must fail closed on missing decisions.
const fields=["projectId","profileId","repository","domain","workId","assignmentId","sourceRevision",
  "assignmentRevision","senderPrincipalId","recipientPrincipalId","recipientGrantId"];
const pick=(obj,keys)=>Object.fromEntries(keys.map(k=>[k,obj[k]]));
const id=x=>typeof x==="string"&&x.length<=160&&/^[a-z][a-z0-9-]*:[A-Za-z0-9._:-]+$/.test(x);
const digest=x=>"sha256:"+createHash("sha256").update(x).digest("hex");
const hash=x=>typeof x==="string"&&/^sha256:[a-f0-9]{64}$/.test(x);
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==="object"?
  Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const encode=x=>JSON.stringify(canonical(x));
const equal=(x,y)=>encode(x)===encode(y);
const privateHeaders={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const deny=()=>new Response(null,{status:403,headers:privateHeaders});
const origin="https://coursework-proof.internal/";
const stages=["dispatched","received","returned"];
const check=x=>{if(!x)throw Error("M06_PROOF_DENIED");};
const time=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;

// Wire format for detached independent attestations. No signer here.
export const maintenanceProofBytes=claims=>Buffer.from(encode(claims));

export function createMaintenanceProofBinding({config,resolveCaller,readCurrent,readAttestation,clock=Date.now}){
  const {pin:p,reviewerId,custodianId,custodianPublicKeyPem,custodianFingerprint,
    dispatch,recovery}=structuredClone(config);
  const a=pick(p,fields),scope=pick(a,fields.slice(0,5));
  const deadline=Math.min(Date.parse(p.routeExpiresAt),Date.parse(p.grantExpiresAt));
  const key=createPublicKey(custodianPublicKeyPem),issuer=createPublicKey(p.publicKeyPem);
  const fingerprint=k=>digest(k.export({type:"spki",format:"der"}));
  const participants=[p.senderPrincipalId,p.recipientPrincipalId,reviewerId,custodianId];
  check([resolveCaller,readCurrent,readAttestation,clock].every(f=>typeof f==="function")&&
    p.projectId==="project:application-management"&&p.profileId==="profile:application-management"&&
    p.repository==="BlueDragon33/Application-Management"&&p.domain==="coursework"&&
    p.policyVersion==="1.5.0"&&p.principalId===a.recipientPrincipalId&&p.recoveryReuseAuthorized===true&&
    equal(p.recoveryReference,COURSEWORK_RECOVERY_REFERENCE)&&time(p.routeExpiresAt)&&time(p.grantExpiresAt)&&
    [p.sourceRevision,p.routeRevision].every(v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v))&&
    Number.isSafeInteger(a.assignmentRevision)&&a.assignmentRevision>0&&new Set(participants).size===4&&
    [...participants,a.workId,a.assignmentId,p.audience,p.routeDecisionId,p.recipientGrantId,p.issuerDecisionId,
      dispatch.receiptId,dispatch.proofRef,recovery.evidenceId].every(id)&&
    /^[a-z][a-z0-9-]{1,79}$/.test(p.issuerId)&&hash(p.workflowDigest)&&hash(recovery.evidenceDigest)&&
    key.asymmetricKeyType==="ed25519"&&issuer.asymmetricKeyType==="ed25519"&&
    fingerprint(key)===custodianFingerprint&&fingerprint(issuer)===p.keyFingerprint&&custodianFingerprint!==p.keyFingerprint);
  const scopeDigest=digest(encode({pin:p,reviewerId,custodianId,custodianFingerprint,dispatch,recovery}));
  const rid=stage=>"receipt:m06:"+digest(JSON.stringify([...fields.map(k=>a[k]),stage])).slice(7);
  const dispatched={stage:"dispatched",receiptId:dispatch.receiptId,priorReceiptId:null,
    actorPrincipalId:a.senderPrincipalId,proofRef:dispatch.proofRef,proofDigest:dispatch.proofDigest};
  check(hash(dispatch.proofDigest)&&equal(dispatch,dispatched));
  const input={sourceRevision:a.sourceRevision,assignmentId:a.assignmentId,assignmentRevision:a.assignmentRevision,
    returnReceiptId:rid("returned"),evidenceId:recovery.evidenceId,evidenceDigest:recovery.evidenceDigest};
  // The caller must name the actual predecessor and exact canonical version.
  // The custodian signature already binds both via prior and recordVersion.
  const stagedInput={...input,receivedReceiptId:rid("received"),recordVersion:a.assignmentRevision+2};
  const now=()=>{const t=clock();check(Number.isSafeInteger(t)&&t<deadline);return t;};
  async function current(principalId,op){
    const who=await resolveCaller();
    check(who?.authenticated===true&&who.principalId===principalId&&who.scopeDigest===scopeDigest);
    const s=structuredClone(await readCurrent());
    check(s?.scopeDigest===scopeDigest&&s.active===true&&s.issuerAllowed===true&&s.workflowAdopted===true&&
      s.custodianActive===true&&s.routeAllowed===true&&s.grantAllowed===true&&s.senderCanMutate===true&&
      id(s.ownerId)&&![reviewerId,p.recipientPrincipalId,custodianId].includes(s.ownerId)&&
      equal(s.assignment,a)&&Array.isArray(s.receipts)&&s.recordVersion===a.assignmentRevision+s.receipts.length);
    const rs=s.receipts;
    if(op==="dispatch")check(principalId===a.senderPrincipalId&&who.kind==="human"&&rs.length===0);
    else {
      check(rs.length<=3&&equal(rs[0],dispatched));
      for(let i=1;i<rs.length;i++){
        const r=rs[i];
        check(r.stage===stages[i]&&r.actorPrincipalId===a.recipientPrincipalId&&r.receiptId===rid(stages[i])&&
          r.priorReceiptId===rs[i-1].receiptId&&id(r.proofRef)&&digest(r.proofRef)===r.proofDigest);
      }
      if(op==="review"||op==="staged-review"){
        check(principalId===reviewerId&&who.kind==="human"&&s.reviewerId===reviewerId&&s.canReview===true);
        if(op==="staged-review")check(rs.length===2);
      }
      else check(principalId===a.recipientPrincipalId&&who.kind==="executor"&&who.keyFingerprint===p.keyFingerprint&&rs.length===2);
    }
    check(rs.length===3?equal(s.recoveryOutcome,{status:"PASS",returnReceiptId:input.returnReceiptId,
      evidenceId:input.evidenceId,evidenceDigest:input.evidenceDigest}):s.recoveryOutcome===undefined);
    now();
    return s;
  }
  async function attest(kind,s,until){
    const record=structuredClone(await readAttestation(kind));
    const {issuedAt,expiresAt,signature}=record;
    const claims={kind:"m06.maintenance."+kind+".v1",scopeDigest,custodianId,issuedAt,expiresAt,
      recordVersion:kind==="dispatch"?a.assignmentRevision:a.assignmentRevision+2,
      prior:kind==="dispatch"?[]:s.receipts.slice(0,2),value:kind==="dispatch"?dispatched:input};
    const t=now();
    check(Number.isSafeInteger(issuedAt)&&Number.isSafeInteger(expiresAt)&&issuedAt<=t&&t<expiresAt&&
      expiresAt<=deadline&&expiresAt>=until&&typeof signature==="string"&&/^[A-Za-z0-9_-]{86}$/.test(signature));
    const sig=Buffer.from(signature,"base64url");
    check(sig.toString("base64url")===signature&&verify(null,maintenanceProofBytes(claims),key,sig));
    if(kind==="recovery")check(record.bytes instanceof Uint8Array&&record.bytes.length>0&&
      record.bytes.length<=16384&&digest(record.bytes)===input.evidenceDigest);
    return {bytes:record.bytes,expiresAt};
  }
  return Object.freeze({async fetch(request){
    try{
      const binary=request.url===origin+"recovery";
      const stagedReview=request.url===origin+"staged-review",staged=binary||stagedReview;
      check((staged||request.url===origin+"receipt")&&request.method==="POST"&&
        request.headers.get("content-type")==="application/json"&&request.body);
      const reader=request.body.getReader(),chunks=[];
      let n=0;
      for(;;){
        const {value,done}=await reader.read();if(done)break;
        if((n+=value.length)>4096){await reader.cancel();return deny();}
        chunks.push(value);
      }
      const body=JSON.parse(new TextDecoder("utf8",{fatal:true}).decode(Buffer.concat(chunks)));
      const principalId=body.principalId;
      check(equal(body,{...scope,principalId,input:staged?stagedInput:{receiptRef:dispatch.proofRef}}));
      const op=binary?"recovery":stagedReview?"staged-review":principalId===reviewerId?"review":"dispatch";
      const s=await current(principalId,op);
      const until=staged?Number(request.headers.get("x-m06-proof-until")):0;
      if(staged)check(s.recordVersion===stagedInput.recordVersion&&s.receipts[1].receiptId===stagedInput.receivedReceiptId&&
        Number.isSafeInteger(until)&&until>now()&&until<=deadline);
      const first=await attest("dispatch",s,until);
      const rec=staged||s.receipts.length===3?await attest("recovery",s,until):null;
      check(equal(s,await current(principalId,op))&&now()<Math.min(first.expiresAt,rec?.expiresAt??deadline)&&(!staged||now()<until));
      // All three operations are reads. Only the authenticated executor receives bytes.
      // Independent review verifies the same proof without producing a receipt or a sign-off.
      if(binary)return new Response(rec.bytes,{headers:{...privateHeaders,"content-type":"application/octet-stream",
        "x-m06-attestation":"maintenance-recovery.v2"}});
      if(stagedReview)return Response.json({workId:a.workId,principalId,value:stagedInput},
        {headers:{...privateHeaders,"x-m06-attestation":"maintenance-staged-review.v1"}});
      return Response.json({workId:a.workId,principalId,value:{assignment:a,receipt:dispatched}},
        {headers:{...privateHeaders,"x-m06-attestation":op==="review"&&s.receipts.length===3?"maintenance-return-review.v1":"maintenance-dispatch.v1"}});
    }catch{return deny();}
  }});
}

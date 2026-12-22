import {createHash} from "node:crypto";
import {createCourseworkMaintenanceRecipient} from "./coursework-maintenance-recipient.mjs";

// Server-only composition. The caller receives a private Service Binding and
// signing ports from the authorized AM executor, never from a request body.
const stamp=t=>new Date(t).toISOString();
const strictDate=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&stamp(Date.parse(v))===v;
const opaqueId=v=>typeof v==="string"&&v.length<=160&&/^[a-z][a-z0-9-]*:[A-Za-z0-9._:-]+$/.test(v);
const signaturePattern=/^[A-Za-z0-9_-]{86}$/;

export function createPrivateCourseworkRecipient({pin,binding,signClaims,signBytes,clock=Date.now}){
 const scope=Object.freeze({...pin});
 if(!/^[a-f0-9]{40}$/.test(scope.routeRevision??"")||
    ![scope.routeDecisionId,scope.recipientGrantId,scope.workId,scope.recipientPrincipalId].every(opaqueId)||
    !strictDate(scope.routeExpiresAt)||!strictDate(scope.grantExpiresAt)||
    typeof binding?.invoke!=="function"||[signClaims,signBytes,clock].some(x=>typeof x!=="function")){
   throw Error("M06_PRIVATE_CALLER_NOT_CONFIGURED");
 }
 const invoke=binding.invoke.bind(binding), deadline=Math.min(Date.parse(scope.routeExpiresAt),Date.parse(scope.grantExpiresAt));
 async function call(operation,input){
   const issued=clock(), expires=Math.min(issued+60000,deadline);
   if(!Number.isSafeInteger(issued)||expires<=issued)throw Error("M06_PRIVATE_SCOPE_EXPIRED");
   const encoded=JSON.stringify(input);
   if(typeof encoded!=="string"||Buffer.byteLength(encoded)>16384)throw Error("M06_PRIVATE_PAYLOAD_INVALID");
   const payload=JSON.parse(encoded);
   if(operation!=="read"&&(!strictDate(payload.claims?.expiresAt)||Date.parse(payload.claims.expiresAt)>expires)){
     throw Error("M06_INNER_WINDOW_OUTSIDE_SCOPE");
   }
   const issuedAt=stamp(issued),expiresAt=stamp(expires);
   const payloadDigest="sha256:"+createHash("sha256").update(encoded).digest("hex");
   const signature=await signBytes(Buffer.from(JSON.stringify(["blueprint.m06.private-call.v1",operation,scope.routeRevision,
     scope.routeDecisionId,scope.recipientGrantId,scope.workId,scope.recipientPrincipalId,issuedAt,expiresAt,payloadDigest])));
   const checkedAt=clock();
   if(typeof signature!=="string"||!signaturePattern.test(signature)||!Number.isSafeInteger(checkedAt)||checkedAt<issued||checkedAt>=expires){
     throw Error("M06_PRIVATE_SIGNATURE_OR_WINDOW_INVALID");
   }
   return invoke(operation,{payload,issuedAt,expiresAt,signature});
 }
 return createCourseworkMaintenanceRecipient({pin:scope,sign:signClaims,clock,
   async readCurrent(context){
     const result=await call("read",context);
     // Never extend a grant: the adapter's inner signed commands must also
     // expire before the pinned outer route/case deadline.
     return result?.grant&&Number.isSafeInteger(result.grant.expiresAt)
       ? {...result,grant:{...result.grant,expiresAt:Math.min(deadline,result.grant.expiresAt)}}
       : result;
   },
   prepareProof:payload=>call("prepare",payload),
   submitRecipient:payload=>call("submit",payload)
 });
}

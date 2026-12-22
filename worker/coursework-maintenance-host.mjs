import {createHash} from "node:crypto";
import {createMaintenanceProofBinding} from "../scripts/coursework-maintenance-proof.mjs";

const headers = {"cache-control":"private, no-store","x-content-type-options":"nosniff"};
export const denyPrivateProof = () => new Response(null,{status:404,headers});
const forbidden = () => new Response(null,{status:403,headers});
const canonical = x => Array.isArray(x)?x.map(canonical):x&&typeof x==="object"?
  Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;

// The role is a constant of the named Service Binding entrypoint, never read
// from headers or JSON. The bound Hub caller must check its authenticated
// actor before selecting that capability. Do not bind these entrypoints to
// any public proxy or use them as general-purpose inter-worker routes.
export async function handlePrivateProof(role,request,env){
  try{
    if(!["sender","executor","reviewer"].includes(role))return forbidden();
    const canonicalPort=env.AM_M06_CANONICAL;
    const custodyPort=env.AM_M06_CUSTODY;
    if(typeof canonicalPort?.readCurrent!=="function"||typeof custodyPort?.readAttestation!=="function")return forbidden();
    const config=structuredClone(env.AM_M06_CASE);
    const {pin,reviewerId,custodianId,custodianFingerprint,dispatch,recovery}=config;
    const principalId=role==="sender"?pin.senderPrincipalId:role==="executor"?pin.recipientPrincipalId:reviewerId;
    const scopeDigest="sha256:"+createHash("sha256")
      .update(JSON.stringify(canonical({pin,reviewerId,custodianId,custodianFingerprint,dispatch,recovery}))).digest("hex");
    const selector={projectId:pin.projectId,workId:pin.workId,assignmentId:pin.assignmentId};
    const proof=createMaintenanceProofBinding({
      config,
      resolveCaller:async()=>({authenticated:true,principalId,kind:role==="executor"?"executor":"human",scopeDigest,
        ...(role==="executor"?{keyFingerprint:pin.keyFingerprint}:{})}),
      readCurrent:()=>canonicalPort.readCurrent(selector),
      readAttestation:kind=>custodyPort.readAttestation({...selector,kind})
    });
    return await proof.fetch(request);
  }catch{return forbidden();}
}

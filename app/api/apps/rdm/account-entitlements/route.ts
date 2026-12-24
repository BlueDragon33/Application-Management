import { resolveClientBridge } from "../../../../client-origin.server";
import { controlErrorResponse, verifyControlProof } from "../../../../control-device.server";
import { buildRdmOwnerCommand, validateRdmIdentity, rdmPreviewRequestOptions } from "../../../../rdm-control-bridge";
export const dynamic = "force-dynamic";
function json(value:unknown,status=200){return Response.json(value,{status,headers:{"cache-control":"private,no-store","x-content-type-options":"nosniff"}});}
async function boundedFetch(url:string,init:RequestInit){
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),8000);
 try{return await fetch(url,{...init,cache:"no-store",redirect:"error",signal:controller.signal});}
 finally{clearTimeout(timer);}
}
async function envValues(){
 try{return (await import("cloudflare:workers")).env as unknown as Record<string,unknown>;}
 catch{return process.env as unknown as Record<string,unknown>;}
}
export async function POST(request:Request){
 try{
   if(!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return json({error:"CONTENT_TYPE"},415);
   const raw=await request.text();if(new TextEncoder().encode(raw).length>4096)return json({error:"REQUEST_TOO_LARGE"},413);
   let input:Record<string,unknown>;
   try{input=JSON.parse(raw);if(!input||typeof input!=="object"||Array.isArray(input))throw new Error();}catch{return json({error:"INVALID_JSON"},400);}
   const proofDeviceId=typeof input.controlDeviceId==="string"?input.controlDeviceId:undefined;
   const actor=await verifyControlProof(proofDeviceId?{...input,deviceId:proofDeviceId}:input);
   if(actor.role!=="owner")return json({error:"OWNER_REQUIRED"},403);
   const env=await envValues();
   // This branch is approved for one protected Preview only; never invoke production.
   const expectedPreviewOrigin="https://rdm-account-share-r12-preview.boiech-ai.workers.dev";
   if(env.APPLICATION_MANAGEMENT_DEPLOYMENT_CHANNEL!=="cloudflare-preview"||env.RDM_CONTROL_BASE_URL!==expectedPreviewOrigin||env.RDM_EXPECTED_SOURCE_TRACK!=="preview")return json({error:"RDM_PREVIEW_ONLY"},503);
   const pin={release:String(env.RDM_EXPECTED_RELEASE||""),sourceHead:String(env.RDM_EXPECTED_SOURCE_HEAD||""),sourceTree:String(env.RDM_EXPECTED_SOURCE_TREE||""),sourceTrack:"preview" as const};
   let bridge;
   try{bridge=await resolveClientBridge("rdm");}catch{return json({error:"RDM_BRIDGE_NOT_CONFIGURED"},503);}
   if(bridge.baseUrl!==expectedPreviewOrigin||bridge.secret.length<32)return json({error:"RDM_BRIDGE_NOT_CONFIGURED"},503);
   let runtimeOptions:RequestInit;
   try{runtimeOptions=rdmPreviewRequestOptions(bridge.baseUrl,env.RDM_PREVIEW_ACCESS_KEY);}catch{return json({error:"RDM_PREVIEW_GATE_NOT_CONFIGURED"},503);}
   const identity=await boundedFetch(bridge.baseUrl+"/api/control/runtime",runtimeOptions);
   if(identity.status!==200||!identity.headers.get("content-type")?.includes("application/json")||!validateRdmIdentity(await identity.json().catch(()=>null),pin,2))return json({error:"RDM_RUNTIME_UNVERIFIED"},409);
   let command;
   try{command=await buildRdmOwnerCommand({email:actor.email,role:actor.role},bridge.secret,input);}
   catch{return json({error:"INVALID_COMMAND"},400);}
   const response=await boundedFetch(bridge.baseUrl+"/api/control/accounts",rdmPreviewRequestOptions(bridge.baseUrl,env.RDM_PREVIEW_ACCESS_KEY,command.token,command.body));
   if(response.status>=300&&response.status<400)return json({error:"BRIDGE_REDIRECT_BLOCKED"},502);
   if(!response.headers.get("content-type")?.includes("application/json"))return json({error:"BRIDGE_RESPONSE_INVALID"},502);
   return json(await response.json(),response.status);
 }catch(error){return controlErrorResponse(error);}
}


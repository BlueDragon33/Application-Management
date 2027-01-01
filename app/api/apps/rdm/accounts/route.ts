import { applicationAuthMode, getChatGPTUser } from '../../../../chatgpt-auth';
import { controlErrorResponse, getControlDatabase } from '../../../../control-device.server';
import { executeRdmAccountCommand, genuineRdmOwnerIdentity, readRdmConfig, validateRdmCommand, RDM_AM_PRODUCTION_ORIGIN } from '../../../../rdm-account-control.server';
import {issueRdmProductionChallenge, consumeRdmProductionProof, revalidateRdmProductionDevice} from '../../../../rdm-production-proof.server';
export const dynamic = 'force-dynamic';
const deny=(code:string,status:number)=>Response.json({ok:false,code},{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
export async function POST(request:Request){
  try{
    const [user,mode]=await Promise.all([getChatGPTUser(),applicationAuthMode()]);
    if(!user||!genuineRdmOwnerIdentity(user,mode)||new URL(request.url).origin!==RDM_AM_PRODUCTION_ORIGIN)return deny('RDM_GENUINE_MANAGED_SESSION_REQUIRED',403);
    if(new URL(request.url).pathname!=='/api/apps/rdm/accounts')return deny('RDM_PATH_DENIED',403);
    if(request.headers.get('origin')!==new URL(request.url).origin)return deny('RDM_ORIGIN_DENIED',403);
    if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return deny('RDM_JSON_REQUIRED',415);
    if(Number(request.headers.get('content-length')||0)>8192)return deny('RDM_REQUEST_TOO_LARGE',413);
    const reader=request.body?.getReader();if(!reader)return deny('RDM_JSON_REQUIRED',400);
    let size=0;const chunks:Uint8Array[]=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8192){await reader.cancel();return deny('RDM_REQUEST_TOO_LARGE',413);}chunks.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    let input:Record<string,unknown>;try{input=JSON.parse(new TextDecoder().decode(bytes));}catch{return deny('RDM_INVALID_JSON',400);}
    if(!input||typeof input!=='object'||Array.isArray(input))return deny('INVALID_RDM_COMMAND',400);
    let env:Record<string,unknown>;try{env=(await import('cloudflare:workers')).env as unknown as Record<string,unknown>;}catch{env=process.env;}
    const config=readRdmConfig(env);if(!config)return deny('RDM_PRODUCTION_NOT_CONFIGURED',503);
    const db=await getControlDatabase();
    if(Object.hasOwn(input,'productionChallenge')){
      const p=input.productionChallenge as Record<string,unknown>;
      if(Object.keys(input).length!==1||!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).sort().join(',')!=='commandDigest,deviceId')return deny('RDM_INVALID_CHALLENGE',400);
      const challenge=await issueRdmProductionChallenge(db,user,config,p.deviceId,p.commandDigest);
      return challenge?Response.json(challenge,{headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}}):deny('RDM_PRODUCTION_DEVICE_DENIED',403);
    }
    if(Object.keys(input).sort().join(',')!=='challenge,command,controlDeviceId,signature'||!validateRdmCommand(input.command))return deny('INVALID_RDM_COMMAND',400);
    const actor=await consumeRdmProductionProof(db,user,config,input.command,input.controlDeviceId,input.challenge,input.signature);
    if(!actor)return deny('RDM_PRODUCTION_PROOF_DENIED',403);
    return await executeRdmAccountCommand(config,actor,input.command,fetch,()=>revalidateRdmProductionDevice(db,user,input.controlDeviceId));
  }catch(error){return controlErrorResponse(error);}
}

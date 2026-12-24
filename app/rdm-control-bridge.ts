// Candidate transport adapter: canonical AM Owner proof is resolved by the existing route.
type Actor = { email:string; role:string };
type IdentityPin = { release:string; sourceHead:string; sourceTree:string; sourceTrack?:"main"|"preview" };
const encoder = new TextEncoder();
const hex = (bytes: Uint8Array) => Array.from(bytes, b=>b.toString(16).padStart(2,'0')).join('');
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const sharingActions=new Set(['sharing-list','sharing-tier','sharing-class-create','sharing-class-close','sharing-invite-create','sharing-invite-disable','sharing-class-approve','sharing-class-revoke','sharing-grant','sharing-grant-revoke','sharing-document-review','sharing-document-approve','sharing-document-revoke']);
const actions = new Set(['list','audit','share-policy-set','approve','lock','revoke','scope']);
const mutation = new Set(['approve','lock','revoke','scope']);
const scopes = new Set(['rdm.shared.a1','rdm.shared.a1a2']);
export function validateRdmIdentity(value: unknown, pin: IdentityPin, sharingVersion?:number) {
  if(!value || typeof value !== 'object' || !pin.release || !/^[a-f0-9]{40}$/.test(pin.sourceHead) || !/^[a-f0-9]{40}$/.test(pin.sourceTree)) return false;
  const r=value as Record<string,unknown>;
  return r.applicationId==='rdm' && r.repository==='BlueDragon33/Russian-Display-Master' && r.runtime==='rdm'
    && r.controlContract==='application-management' && r.controlGeneration===2 && r.sourceTrack===(pin.sourceTrack??'main')
    && r.authMode==='d1_session' && r.commandBinding==='v1-body-nonce' && r.release===pin.release
    && r.sourceHead===pin.sourceHead && r.sourceTree===pin.sourceTree
    && (sharingVersion===undefined||r.sharingVersion===sharingVersion);
}
export async function buildRdmOwnerCommand(actor:Actor,secret:string,input:Record<string,unknown>) {
  if(actor.role!=='owner'||typeof actor.email!=='string'||actor.email.trim().length<2)throw new Error('OWNER_REQUIRED');
  if(typeof secret!=='string'||secret.length<32)throw new Error('BRIDGE_NOT_CONFIGURED');
  const action=String(input.action||'');
  if(!actions.has(action)&&!sharingActions.has(action))throw new Error('INVALID_ACTION');
  const command:Record<string,unknown>={action};
  if(sharingActions.has(action)){for(const key of ['account_id','tier','name','class_id','days','invite_id','expectedRevision','target_type','target_id','module_id','package','grant_id','document_id','rightsVerified'])if(Object.hasOwn(input,key))command[key]=input[key];}
  if(action==='share-policy-set'){
    if(!['approval_required','closed'].includes(String(input.registration_mode)))throw new Error('INVALID_POLICY');
    if(!Number.isSafeInteger(input.expectedRevision)||Number(input.expectedRevision)<1)throw new Error('REVISION_REQUIRED');
    command.registration_mode=input.registration_mode;command.expectedRevision=input.expectedRevision;
  }
  if(mutation.has(action)){
    if(typeof input.account_id!=='string'||!/^acc_[a-f0-9]{32}$/.test(input.account_id)||!Number.isSafeInteger(input.expectedRevision)||Number(input.expectedRevision)<1)throw new Error('INVALID_TARGET_REVISION');
    command.account_id=input.account_id;command.expectedRevision=input.expectedRevision;
    if(input.scope!==undefined){
      if(!scopes.has(String(input.scope)))throw new Error('INVALID_SCOPE');
      command.scope=input.scope;
    }
    if(action==='scope'&&!command.scope)throw new Error('INVALID_SCOPE');
    if(input.durationDays!==undefined){
      if(!Number.isSafeInteger(input.durationDays)||Number(input.durationDays)<1||Number(input.durationDays)>365)throw new Error('INVALID_DURATION');
      command.durationDays=input.durationDays;
    }
    if(typeof input.purpose==='string')command.purpose=input.purpose.trim().slice(0,200);
  }
  const body=JSON.stringify(command);
  const nonce=hex(crypto.getRandomValues(new Uint8Array(16)));
  const bodySha256=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(body))));
  const claims={iss:'quan-ly-hoc-tap',aud:'rdm-control',actor:actor.email.trim().toLowerCase().slice(0,160),role:'owner',scope:'account-owner',nonce,bodySha256,exp:Date.now()+60_000};
  const signedInput='v1.'+base64url(encoder.encode(JSON.stringify(claims)));
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const token=signedInput+'.'+base64url(new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(signedInput))));
  return {body,token};
}


// Server-only second gate for the isolated pilot; never accepts a client-supplied key.
export function rdmPreviewRequestOptions(origin:string, key:unknown, token?:string, body?:string):RequestInit {
  if(origin!=='https://rdm-account-share-r12-preview.boiech-ai.workers.dev'||typeof key!=='string'||key.length<32||key.length>256||!/^[\x21-\x7e]+$/.test(key))throw new Error('RDM_PREVIEW_GATE_NOT_CONFIGURED');
  if((token===undefined)!==(body===undefined))throw new Error('RDM_PREVIEW_COMMAND_INVALID');
  return {method:token===undefined?'GET':'POST',headers:{'X-RDM-Preview-Key':key,...(token===undefined?{}:{authorization:'Bearer '+token,'content-type':'application/json'})},body,credentials:'omit',cache:'no-store',redirect:'error'};
}

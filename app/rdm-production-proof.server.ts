/** RDM-only scoped device proof, reusing the enrolled AM P256 credential and existing D1 challenge table. */
import {RDM_AM_PRODUCTION_ORIGIN,RDM_PRODUCTION_ORIGIN,type RdmConfig,type RdmActor} from './rdm-account-control.server';
const route='/api/apps/rdm/accounts',enc=new TextEncoder(),ttl=60_000;
const b64=(b:Uint8Array)=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const un64=(s:string)=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
const hex=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const device=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const token=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
type Identity={userId:string;email:string};
async function approvedDevice(db:D1Database,user:Identity,dev:unknown){
  if(!device(dev)||!user.userId||!user.email)return null;
  const email=user.email.trim().toLowerCase();
  try{
    const r=await db.prepare("SELECT d.device_id,d.email,d.status AS device_status,d.public_key_jwk,a.role,a.status AS account_status FROM control_devices d JOIN control_accounts a ON a.email=d.email WHERE d.device_id=?1 AND d.email=?2 AND d.status='approved' AND a.role='owner' AND a.status='active' LIMIT 1").bind(dev,email).first<{device_id:string;email:string;device_status:string;public_key_jwk:string;role:string;account_status:string}>();
    if(!r||r.device_id!==dev||r.email!==email||r.device_status!=='approved'||r.role!=='owner'||r.account_status!=='active')return null;
    const k=JSON.parse(r.public_key_jwk);if(k.kty!=='EC'||k.crv!=='P-256'||!token(k.x)||!token(k.y)||await hex(JSON.stringify({kty:k.kty,crv:k.crv,x:k.x,y:k.y}))!==dev)return null;
    return {kty:'EC',crv:'P-256',x:k.x,y:k.y};
  }catch{return null;}
}
const context=(user:Identity,c:RdmConfig,dev:string,nonce:string,dig:string)=>['rdm-production-device-v1',RDM_AM_PRODUCTION_ORIGIN,route,RDM_PRODUCTION_ORIGIN,c.sourceHead,c.sourceTree,c.release,user.userId,user.email.trim().toLowerCase(),dev,nonce,dig];
const binding=(u:Identity,c:RdmConfig,dev:string,nonce:string,dig:string)=>hex(JSON.stringify(context(u,c,dev,nonce,dig)));
const message=(u:Identity,c:RdmConfig,dev:string,nonce:string,dig:string)=>JSON.stringify(context(u,c,dev,nonce,dig));
export async function issueRdmProductionChallenge(db:D1Database,user:Identity,c:RdmConfig,dev:unknown,dig:unknown){
  if(c.origin!==RDM_PRODUCTION_ORIGIN||!device(dev)||!device(dig)||!await approvedDevice(db,user,dev))return null;
  const rand=b64(crypto.getRandomValues(new Uint8Array(32))),nonce='rdmprod1.'+rand+'.'+await binding(user,c,dev,rand,dig),expiresAt=Date.now()+ttl;
  try{const r=await db.prepare("INSERT INTO control_challenges (nonce,device_id,expires_at) SELECT ?1,?2,?3 WHERE (SELECT COUNT(*) FROM control_challenges WHERE device_id=?2 AND nonce LIKE 'rdmprod1.%' AND expires_at>?4)<4").bind(nonce,dev,expiresAt,Date.now()).run();return r.meta.changes===1?{challenge:nonce,message:message(user,c,dev,nonce,dig),expiresAt}:null;}catch{return null;}
}
export async function revalidateRdmProductionDevice(db:D1Database,user:Identity,dev:unknown){return !!await approvedDevice(db,user,dev);}
export async function consumeRdmProductionProof(db:D1Database,user:Identity,c:RdmConfig,command:unknown,dev:unknown,nonce:unknown,sig:unknown):Promise<RdmActor|null>{
  if(c.origin!==RDM_PRODUCTION_ORIGIN||!device(dev)||typeof nonce!=='string'||!/^rdmprod1\.[A-Za-z0-9_-]{43}\.[a-f0-9]{64}$/.test(nonce)||typeof sig!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(sig))return null;
  const dig=await hex(JSON.stringify(command)),parts=nonce.split('.');if(parts[2]!==await binding(user,c,dev,parts[1],dig))return null;
  const jwk=await approvedDevice(db,user,dev);if(!jwk)return null;
  try{
    const key=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,un64(sig),enc.encode(message(user,c,dev,nonce,dig))))return null;
    const consumed=await db.prepare('DELETE FROM control_challenges WHERE nonce=?1 AND device_id=?2 AND expires_at>?3 RETURNING expires_at').bind(nonce,dev,Date.now()).first<{expires_at:number}>();
    if(!consumed||!await approvedDevice(db,user,dev))return null;
    return {email:user.email.trim().toLowerCase(),role:'owner',owner:true,status:'approved',ownerPrincipal:user.userId,deviceId:dev};
  }catch{return null;}
}

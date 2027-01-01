/** RDM-specific server adapter; uses existing AM Owner/device authorization, not a new account store. */
export type Row = Record<string, unknown>;
type InitialOwnerCase={issuanceId:string;account_id:string;login:string;expectedRevision:1;ownerPrincipal:string;ownerEmail:string;deviceId:string;databaseId:string;sourceHead:string;sourceTree:string;release:string;issuedAt:number;expiresAt:number;ownerExpiresAt:string};
type RdmServiceBinding={fetch(request:Request):Promise<Response>};
export type RdmConfig = {initialOwnerCase?:InitialOwnerCase; origin: string; secret: string; transport:'app-hmac'|'service-auth'|'service-binding'; serviceBinding?:RdmServiceBinding; accessClientId?:string; accessClientSecret?:string; sourceHead: string; sourceTree: string; release: string };
export type RdmActor = { email: string; role: string; owner: boolean; status: string; ownerPrincipal?:string; deviceId?:string };
type Identity = { userId: string; email: string };
type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;
type Authorize = ()=>Promise<boolean>;
export const RDM_PRODUCTION_ORIGIN = 'https://rdm-study-v40.boiech-ai.workers.dev';
export const RDM_PRODUCTION_DATABASE_ID='e93d73f4-d95d-488d-be59-353558999143';
export const RDM_AM_PRODUCTION_ORIGIN = 'https://application-management.boiech-ai.workers.dev';
const validProductionSecret = (key: unknown): key is string => typeof key==='string'&&key.length>=32&&key.length<=256&&/^[\x21-\x7e]+$/.test(key);
const validAccessId=(value:unknown):value is string=>typeof value==='string'&&value.length>=10&&value.length<=128&&/^[A-Za-z0-9._-]+$/.test(value);
const isServiceBinding=(b:unknown):b is RdmServiceBinding=>!!b&&typeof b==='object'&&typeof (b as RdmServiceBinding).fetch==='function';
function validTransport(c:RdmConfig){
  return c.transport==='app-hmac'||(c.transport==='service-binding'&&isServiceBinding(c.serviceBinding))||(c.transport==='service-auth'&&validAccessId(c.accessClientId)&&validProductionSecret(c.accessClientSecret)&&c.accessClientSecret!==c.secret);
}
function rdmBoundFetcher(config:RdmConfig):Fetcher {
  const binding=config.serviceBinding;
  if(config.transport!=='service-binding'||!isServiceBinding(binding))throw new Error('RDM_SERVICE_BINDING_UNAVAILABLE');
  return async(input,init)=>{
    const u=new URL(input),path=u.pathname;
    if(config.origin!==RDM_PRODUCTION_ORIGIN||input!==config.origin+path||!['/__health','/api/control/runtime','/api/control/accounts'].includes(path)||init?.credentials!=='omit'||init?.redirect!=='error')throw new Error('RDM_SERVICE_BINDING_TARGET_DENIED');
    const request=new Request(u,init),h=request.headers;
    if(request.method!==(path==='/api/control/accounts'?'POST':'GET')||h.has('cookie')||Array.from(h.keys()).some(name=>name.startsWith('cf-access-')||name.startsWith('cf-authorization'))||(path==='/__health'?h.has('authorization'):!h.has('authorization')))throw new Error('RDM_SERVICE_BINDING_REQUEST_DENIED');
    return binding.fetch(request); // Exact server binding; never fall back to global fetch.
  };
}
function rdmProductionRequestOptions(config:RdmConfig,path:string,token?:string,body?:string):RequestInit {
  if(config.origin!==RDM_PRODUCTION_ORIGIN||!validTransport(config)||!['/__health','/api/control/runtime','/api/control/accounts'].includes(path))throw new Error('RDM_PRODUCTION_GATE_NOT_CONFIGURED');
  if((path==='/__health')!==(token===undefined)||(path==='/api/control/accounts')!==(body!==undefined))throw new Error('RDM_PRODUCTION_COMMAND_INVALID');
  const headers:Record<string,string>={};
  if(config.transport==='service-auth'){headers['CF-Access-Client-Id']=config.accessClientId!;headers['CF-Access-Client-Secret']=config.accessClientSecret!;}
  if(token!==undefined)headers.authorization='Bearer '+token;
  if(body!==undefined)headers['content-type']='application/json';
  return {method:body===undefined?'GET':'POST',headers,body,credentials:'omit',cache:'no-store',redirect:'error'};
}
const enc = new TextEncoder();
const modules = ['a1','a2','classroom','skills','memory','exam','life'];
const readActions = ['list','sharing-list','audit','sharing-document-review'];
const A1_REQUIRED = ['a1','classroom','skills','exam'] as const;
const exactA1 = (v: unknown) => Array.isArray(v)&&v.length===A1_REQUIRED.length&&A1_REQUIRED.every((m,i)=>v[i]===m);
const a1Target = (type: unknown, target: unknown) => typeof target==='string'&&(type==='account'?/^acc_[a-f0-9]{32}$/.test(target):type==='class'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(target));
const string = (v: unknown, n=160) => typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= n;
const id = (v: unknown) => string(v) && /^[A-Za-z0-9._:-]+$/.test(v as string);
const revision = (v: unknown, min=1) => Number.isSafeInteger(v) && Number(v) >= min;
const days = (v: unknown,max=365) => revision(v) && Number(v)<=max;
const row = (v: unknown): Row => v && typeof v === 'object' && !Array.isArray(v) ? v as Row : {};
const rows = (v: unknown): Row[] => Array.isArray(v) && v.every(x=>x && typeof x==='object' && !Array.isArray(x)) ? v : [];
const oneOf = (v: unknown, choices: readonly string[]) => typeof v==='string' && choices.includes(v);
const same = (v: unknown, c: unknown) => v===c;
const hash = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const deny = (code: string,status=403) => result({ok:false,code},status);
const result = (data: Row,status=200) => Response.json(data,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
export function genuineRdmOwnerIdentity(user: Identity | null, mode: string) {
  // The existing production Worker strips incoming identity headers and writes production:<canonical account email> only after its session gate.
  return !!user && mode==='cloudflare-production' && typeof user.email==='string'
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email) && user.email===user.email.trim().toLowerCase() && !user.email.endsWith('.invalid')
    && string(user.userId,256) && user.userId===`production:${user.email}`;
}
const initialCaseKeys=['issuanceId','account_id','login','expectedRevision','ownerPrincipal','ownerEmail','deviceId','databaseId','sourceHead','sourceTree','release','issuedAt','expiresAt','ownerExpiresAt'].sort().join(',');
const initialFields=(c:Row)=>typeof c.issuanceId==='string'&&/^[a-f0-9]{32}$/.test(c.issuanceId)&&typeof c.account_id==='string'&&/^acc_[a-f0-9]{32}$/.test(c.account_id)&&typeof c.login==='string'&&/^[a-z0-9][a-z0-9._-]{2,31}$/.test(c.login)&&c.expectedRevision===1;
function caseActive(c:InitialOwnerCase){const t=Date.now();return c.issuedAt<=t&&t<c.expiresAt&&c.expiresAt-c.issuedAt<=900000;}
// Match the exact initial-Owner receiver relation; generic ID grammar is unchanged.
function canonicalInitialOwnerPrincipal(p:unknown,email:unknown){
  return typeof email==='string'&&email.length<=160&&email===email.trim().toLowerCase()&&!email.endsWith('.invalid')&&!/[\u0000-\u001f\u007f-\u009f]/.test(email)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&p==='production:'+email;
}
function initialOwnerCase(env:Row,c:RdmConfig):InitialOwnerCase|undefined{
  if(env.AM_RDM_INITIAL_OWNER_ENABLED!=='true'||typeof env.AM_RDM_INITIAL_OWNER_CASE!=='string'||env.AM_RDM_INITIAL_OWNER_CASE.length>4096)return;
  try{const x=row(JSON.parse(env.AM_RDM_INITIAL_OWNER_CASE));if(Object.keys(x).sort().join(',')!==initialCaseKeys||!initialFields(x)||!canonicalInitialOwnerPrincipal(x.ownerPrincipal,x.ownerEmail)||typeof x.deviceId!=='string'||! /^[a-f0-9]{64}$/.test(x.deviceId)||x.databaseId!==RDM_PRODUCTION_DATABASE_ID||x.sourceHead!==c.sourceHead||x.sourceTree!==c.sourceTree||x.release!==c.release||!Number.isSafeInteger(x.issuedAt)||!Number.isSafeInteger(x.expiresAt)||typeof x.ownerExpiresAt!=='string')return;
    const value=x as unknown as InitialOwnerCase,ownerExpiry=Date.parse(value.ownerExpiresAt);if(!caseActive(value)||!Number.isFinite(ownerExpiry)||new Date(ownerExpiry).toISOString()!==value.ownerExpiresAt||ownerExpiry<=value.expiresAt||ownerExpiry-Date.now()>365*86400000)return;return value;
  }catch{return;}
}
function withInitialOwnerCase(env:Row,c:RdmConfig){const x=initialOwnerCase(env,c);return env.AM_RDM_INITIAL_OWNER_ENABLED==='true'?(x?{...c,initialOwnerCase:x}:null):c;}
export function readRdmConfig(env: Row): RdmConfig | null {
  // Explicit opt-in; a missing or invalid one-time case never admits the bridge.
  if(env.AM_RDM_PRODUCTION_ENABLED!=='true') return null;
  const origin=env.AM_RDM_PRODUCTION_ORIGIN,secret=env.RDM_PRODUCTION_CONTROL_BRIDGE_SECRET,transport=env.AM_RDM_PRODUCTION_TRANSPORT,accessClientId=env.RDM_PRODUCTION_ACCESS_CLIENT_ID,accessClientSecret=env.RDM_PRODUCTION_ACCESS_CLIENT_SECRET,sourceHead=env.AM_RDM_SOURCE_HEAD,sourceTree=env.AM_RDM_SOURCE_TREE,release=env.AM_RDM_RELEASE;
  const unrelated=[env.RDM_CONTROL_BRIDGE_SECRET,env.RDM_PREVIEW_ACCESS_KEY,env.CONTROL_SERVICE_SECRET,env.BOI_ECH_CONTROL_SERVICE_SECRET,env.BOI_CONTROL_SERVICE_SECRET];
  if(origin!==RDM_PRODUCTION_ORIGIN||!validProductionSecret(secret)||unrelated.includes(secret)||secret===accessClientSecret||typeof sourceHead!=='string'||! /^[a-f0-9]{40}$/.test(sourceHead)||typeof sourceTree!=='string'||! /^[a-f0-9]{40}$/.test(sourceTree)||typeof release!=='string'||! /^[A-Za-z0-9._:-]{1,128}$/.test(release))return null;
  if(transport==='service-binding')return isServiceBinding(env.RDM_CONTROL)?withInitialOwnerCase(env,{origin,secret,transport,serviceBinding:env.RDM_CONTROL,sourceHead,sourceTree,release}):null;
  if(transport==='app-hmac')return withInitialOwnerCase(env,{origin,secret,transport,sourceHead,sourceTree,release});
  if(transport!=='service-auth'||!validAccessId(accessClientId)||!validProductionSecret(accessClientSecret)||unrelated.includes(accessClientSecret))return null;
  return withInitialOwnerCase(env,{origin,secret,transport,accessClientId,accessClientSecret,sourceHead,sourceTree,release});
}
/** Strict command shape: no caller role, issuer, destination, credentials, or arbitrary route. */
export function validateRdmCommand(input: unknown): Row | null {
  const c=row(input), a=c.action;
  const shape=(...keys:string[])=>Object.keys(c).length===keys.length+1&&keys.every(k=>Object.hasOwn(c,k));
  switch(a){
    case 'list':case 'sharing-list':case 'audit': return shape()?c:null;
    case 'initial-owner-proof-binding':return shape('issuanceId','account_id','login','expectedRevision')&&initialFields(c)?c:null;
    case 'initial-owner':return shape('issuanceId','account_id','login','expectedRevision','possessionProofDigest')&&initialFields(c)&&typeof c.possessionProofDigest==='string'&&/^[a-f0-9]{64}$/.test(c.possessionProofDigest)?c:null;
    case 'share-policy-set': return shape('registration_mode','expectedRevision')&&oneOf(c.registration_mode,['approval_required','closed'])&&revision(c.expectedRevision)?c:null;
    case 'approve': return shape('account_id','scope','durationDays','expectedRevision')&&id(c.account_id)&&oneOf(c.scope,['rdm.shared.a1','rdm.shared.a1a2'])&&days(c.durationDays)&&revision(c.expectedRevision)?c:null;
    case 'scope': return shape('account_id','scope','expectedRevision')&&id(c.account_id)&&oneOf(c.scope,['rdm.shared.a1','rdm.shared.a1a2'])&&revision(c.expectedRevision)?c:null;
    case 'lock':case 'revoke':return shape('account_id','expectedRevision')&&id(c.account_id)&&revision(c.expectedRevision)?c:null;
    case 'sharing-tier':return shape('account_id','tier','expectedRevision')&&id(c.account_id)&&[2,3,4].includes(c.tier as number)&&revision(c.expectedRevision,0)?c:null;
    case 'sharing-class-create':return shape('name')&&string(c.name,100)?c:null;
    case 'sharing-class-close':return shape('class_id')&&id(c.class_id)?c:null;
    case 'sharing-invite-create':return shape('class_id','days')&&id(c.class_id)&&days(c.days,30)?c:null;
    case 'sharing-invite-disable':return shape('class_id','invite_id')&&id(c.class_id)&&id(c.invite_id)?c:null;
    case 'sharing-class-approve':case 'sharing-class-revoke':return shape('class_id','account_id','expectedRevision')&&id(c.class_id)&&id(c.account_id)&&revision(c.expectedRevision)?c:null;
    case 'sharing-grant-a1-bundle':return shape('target_type','target_id','module_ids','package','days')&&a1Target(c.target_type,c.target_id)&&exactA1(c.module_ids)&&c.package==='standard'&&days(c.days)?c:null;
    case 'sharing-grant':return shape('target_type','target_id','module_id','package','days')&&id(c.target_id)&&oneOf(c.target_type,['class','account'])&&oneOf(c.module_id,modules)&&oneOf(c.package,['manual','trial','class','pro'])&&days(c.days,c.package==='trial'?7:365)&&(c.package!=='trial'||c.target_type==='account'&&c.module_id==='a1')?c:null;
    case 'sharing-grant-revoke':return shape('grant_id')&&id(c.grant_id)?c:null;
    case 'sharing-document-review':return shape('document_id')&&id(c.document_id)?c:null;
    case 'sharing-document-approve':return shape('document_id','expectedRevision','rightsVerified')&&id(c.document_id)&&revision(c.expectedRevision)&&c.rightsVerified===true?c:null;
    case 'sharing-document-revoke':return shape('document_id','expectedRevision')&&id(c.document_id)&&revision(c.expectedRevision)?c:null;
    default:return null;
  }
}
async function probe(config:RdmConfig,actor:RdmActor,fetcher:Fetcher,authorize:Authorize){
  const token=await sign(config,actor,'GET','/api/control/runtime','');
  if(!await authorize())throw new Error('RDM_PRODUCTION_DEVICE_REVOKED');
  const get=async(path:string,auth?:string)=>{const r=await fetcher(config.origin+path,{...rdmProductionRequestOptions(config,path,auth),signal:AbortSignal.timeout(2500)});if(r.status!==200)throw Error('RDM_RUNTIME_UNVERIFIED');return row(await r.json());};
  const [i,h]=await Promise.all([get('/api/control/runtime',token),get('/__health')]);
  if(i.applicationId!=='rdm'||i.repository!=='BlueDragon33/Russian-Display-Master'||i.runtime!=='rdm'||i.controlContract!=='application-management'||i.controlGeneration!==2||i.sourceTrack!=='production'||i.commandBinding!=='v1-body-nonce'||i.sharingVersion!==2||i.sourceHead!==config.sourceHead||i.sourceTree!==config.sourceTree||i.release!==config.release||i.authMode!=='d1_session'||Object.keys(h).sort().join(',')!=='application,channel,ok,ready'||h.ok!==true||h.application!=='russian-display-master'||h.channel!=='cloudflare-production'||h.ready!==true)throw Error('RDM_RUNTIME_UNVERIFIED');
}
// Same HMAC v1 wire primitive as BOI's server adapter; different audience, scope,
// TTL, body hash, nonce, and dedicated credential. Never reuse BOI tokens/secret.
async function sign(config:RdmConfig,actor:RdmActor,method:'GET'|'POST',path:'/api/control/runtime'|'/api/control/accounts',body:string){
  const nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  const payload={iss:'quan-ly-hoc-tap',aud:'rdm-control-production',channel:'cloudflare-production',sourceHead:config.sourceHead,sourceTree:config.sourceTree,release:config.release,origin:config.origin,method,path,actor:actor.email.trim().toLowerCase(),role:'owner',scope:'account-owner',exp:Date.now()+45_000,nonce,bodySha256:await hash(body)};
  const data='v1.'+b64(enc.encode(JSON.stringify(payload)));
  const key=await crypto.subtle.importKey('raw',enc.encode(config.secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return data+'.'+b64(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(data))));
}
async function upstream(config:RdmConfig,actor:RdmActor,c:Row,f:Fetcher,authorize:Authorize){
  const body=JSON.stringify(c);
  const token=await sign(config,actor,'POST','/api/control/accounts',body);
  if(!await authorize())throw new Error('RDM_PRODUCTION_DEVICE_REVOKED');
  const r=await f(config.origin+'/api/control/accounts',{...rdmProductionRequestOptions(config,'/api/control/accounts',token,body),signal:AbortSignal.timeout(3500)});
  const data=row(await r.json());
  return {status:r.status,data};
}
const picks=(r:Row,keys:string[])=>Object.fromEntries(keys.map(k=>[k,r[k]]).filter(([,v])=>v===null||['string','number','boolean'].includes(typeof v)));
const flag=(v:unknown)=>v===0||v===1;
const arrayOf=(v:unknown,p:(x:Row)=>boolean)=>Array.isArray(v)&&v.every(x=>x&&typeof x==='object'&&!Array.isArray(x)&&p(x));
const fields:Record<string,string[]>={accounts:['account_id','display_name','login','role','state','scope','expires_at','entitlement_revision'],classes:['class_id','name','active'],members:['class_id','account_id','state','revision'],invites:['invite_id','class_id','expires_at','active'],grants:['grant_id','target_type','target_id','module_id','package','expires_at','active'],tiers:['account_id','tier','revision'],documents:['document_id','class_id','module_id','title','state','revision'],reports:['report_id','account_id','module_id','kind','summary','created_at'],audit:['id','actor','action','target','scope','purpose','created_at']};
function project(data:Row,action:unknown){
  if(action==='sharing-document-review')return {ok:true,...picks(data,['document_id','title','source','rights','text','content_sha256','state','revision'])};
  const out:Row={ok:true};for(const [k,v] of Object.entries(fields))if(Array.isArray(data[k]))out[k]=rows(data[k]).map(x=>picks(x,v));
  if(action==='list')out.sharePolicy=picks(row(data.sharePolicy),['registration_mode','revision']);
  if(action==='sharing-list')out.modules=Array.isArray(data.modules)?data.modules.filter(x=>oneOf(x,modules)):[];
  return out;
}
function validRead(data:Row,action:unknown,c:Row){
  if(action==='list')return arrayOf(data.accounts,x=>id(x.account_id)&&oneOf(x.role,['owner','officer','learner'])&&oneOf(x.state,['pending','active','locked','revoked'])&&oneOf(x.scope,['rdm.shared.a1','rdm.shared.a1a2','rdm.owner.full'])&&revision(x.entitlement_revision)&&typeof x.expires_at==='string')&&revision(row(data.sharePolicy).revision)&&oneOf(row(data.sharePolicy).registration_mode,['approval_required','closed']);
  if(action==='sharing-list')return Array.isArray(data.modules)&&data.modules.length===modules.length&&modules.every(x=>(data.modules as unknown[]).includes(x))
    &&arrayOf(data.classes,x=>id(x.class_id)&&string(x.name,100)&&flag(x.active))
    &&arrayOf(data.members,x=>id(x.class_id)&&id(x.account_id)&&oneOf(x.state,['pending','active','revoked'])&&revision(x.revision))
    &&arrayOf(data.invites,x=>id(x.invite_id)&&id(x.class_id)&&revision(x.expires_at)&&flag(x.active))
    &&arrayOf(data.grants,x=>id(x.grant_id)&&id(x.target_id)&&oneOf(x.target_type,['class','account'])&&oneOf(x.module_id,modules)&&oneOf(x.package,['manual','trial','class','standard','pro'])&&revision(x.expires_at)&&flag(x.active))
    &&arrayOf(data.tiers,x=>id(x.account_id)&&[2,3,4].includes(x.tier as number)&&revision(x.revision))
    &&arrayOf(data.documents,x=>id(x.document_id)&&id(x.class_id)&&oneOf(x.module_id,modules)&&oneOf(x.state,['pending','approved','revoked'])&&string(x.title,120)&&revision(x.revision))
    &&arrayOf(data.reports,x=>id(x.report_id)&&id(x.account_id)&&oneOf(x.module_id,modules)&&oneOf(x.kind,['bug','test'])&&typeof x.summary==='string');
  if(action==='audit')return Array.isArray(data.audit);
  if(action==='sharing-document-review')return data.document_id===c.document_id&&revision(data.revision)&&typeof data.text==='string'&&typeof data.rights==='string'&&typeof data.content_sha256==='string'&&/^[a-f0-9]{64}$/.test(data.content_sha256)&&oneOf(data.state,['pending','approved','revoked']);
  return false;
}
function verifiedMutation(c:Row,ack:Row,state:Row,startedAt:number){
  const expiry=(value:unknown,period:unknown)=>{const end=typeof value==='number'?value:typeof value==='string'?Date.parse(value):NaN;const span=Number(period)*86400000;return Number.isFinite(end)&&end>=startedAt+span&&end<=Date.now()+span;};
  const find=(k:string,fn:(x:Row)=>boolean)=>rows(state[k]).some(fn);
  switch(c.action){
    case 'share-policy-set':return row(state.sharePolicy).registration_mode===c.registration_mode&&row(state.sharePolicy).revision===Number(c.expectedRevision)+1;
    case 'approve':case 'scope':case 'lock':case 'revoke':return find('accounts',x=>same(x.account_id,c.account_id)&&x.entitlement_revision===Number(c.expectedRevision)+1&&x.role!=='owner'&&(c.action==='scope'||x.state===(c.action==='approve'?'active':c.action==='lock'?'locked':'revoked'))&&(!c.scope||x.scope===c.scope)&&(c.action!=='approve'||expiry(x.expires_at,c.durationDays)));
    case 'sharing-tier':return find('tiers',x=>same(x.account_id,c.account_id)&&x.tier===c.tier&&x.revision===Number(c.expectedRevision)+1);
    case 'sharing-class-create':return id(ack.class_id)&&find('classes',x=>x.class_id===ack.class_id&&x.name===c.name&&x.active===1);
    case 'sharing-class-close':return find('classes',x=>x.class_id===c.class_id&&x.active===0);
    case 'sharing-invite-create':return id(ack.invite_id)&&typeof ack.invitePath==='string'&&/^\/class-invite#[a-f0-9]{64}$/.test(ack.invitePath)&&find('invites',x=>x.invite_id===ack.invite_id&&x.class_id===c.class_id&&x.active===1&&expiry(x.expires_at,c.days));
    case 'sharing-invite-disable':return find('invites',x=>x.invite_id===c.invite_id&&x.class_id===c.class_id&&x.active===0);
    case 'sharing-class-approve':case 'sharing-class-revoke':return find('members',x=>x.class_id===c.class_id&&x.account_id===c.account_id&&x.revision===Number(c.expectedRevision)+1&&x.state===(c.action==='sharing-class-approve'?'active':'revoked'));
    case 'sharing-grant-a1-bundle':{
      const issued=ack.issued_at, expires=ack.expires_at;
      if(ack.target_type!==c.target_type||ack.target_id!==c.target_id||ack.package!=='standard'||!exactA1(ack.module_ids)||!revision(issued)||!revision(expires)||Number(issued)<startedAt||Number(issued)>Date.now()||Number(expires)-Number(issued)!==Number(c.days)*86400000)return false;
      const receipts=rows(ack.grants);
      if(receipts.length!==A1_REQUIRED.length||new Set(receipts.map(g=>g.grant_id)).size!==A1_REQUIRED.length||!A1_REQUIRED.every((m,i)=>receipts[i].module_id===m&&id(receipts[i].grant_id)))return false;
      return receipts.every(g=>{
        const persisted=rows(state.grants).filter(x=>x.grant_id===g.grant_id);
        return persisted.length===1&&persisted[0].target_type===c.target_type&&persisted[0].target_id===c.target_id&&persisted[0].module_id===g.module_id&&persisted[0].package==='standard'&&persisted[0].active===1&&persisted[0].expires_at===expires;
      });
    }
    case 'sharing-grant':return id(ack.grant_id)&&find('grants',x=>x.grant_id===ack.grant_id&&x.target_type===c.target_type&&x.target_id===c.target_id&&x.module_id===c.module_id&&x.package===c.package&&x.active===1&&expiry(x.expires_at,c.days));
    case 'sharing-grant-revoke':return find('grants',x=>x.grant_id===c.grant_id&&x.active===0);
    case 'sharing-document-approve':case 'sharing-document-revoke':return find('documents',x=>x.document_id===c.document_id&&x.revision===Number(c.expectedRevision)+1&&x.state===(c.action==='sharing-document-approve'?'approved':'revoked'));
    default:return false;
  }
}
function caseForActor(config:RdmConfig,actor:RdmActor,c?:Row){
  const k=config.initialOwnerCase;
  if(!k||!caseActive(k)||!canonicalInitialOwnerPrincipal(actor.ownerPrincipal,actor.email)||actor.ownerPrincipal!==k.ownerPrincipal||actor.deviceId!==k.deviceId||actor.email!==k.ownerEmail)return null;
  if(c&&(c.issuanceId!==k.issuanceId||c.account_id!==k.account_id||c.login!==k.login||c.expectedRevision!==k.expectedRevision))return null;
  return k;
}
function initialPending(data:Row,k:InitialOwnerCase){
  const a=rows(data.accounts),target=a.filter(x=>x.account_id===k.account_id);
  return a.every(x=>x.role!=='owner')&&target.length===1&&target[0].login===k.login&&target[0].role==='learner'&&target[0].state==='pending'&&target[0].account_revision===1&&target[0].entitlement_revision===1;
}
function initialCasePublic(k:InitialOwnerCase){return {issuanceId:k.issuanceId,account_id:k.account_id,login:k.login,expectedRevision:k.expectedRevision,expiresAt:k.expiresAt};}
function initialReadback(data:Row,k:InitialOwnerCase){
  const a=rows(data.accounts),target=a.filter(x=>x.account_id===k.account_id);
  return a.filter(x=>x.role==='owner').length===1&&target.length===1&&target[0].login===k.login&&target[0].role==='owner'&&target[0].state==='active'&&target[0].scope==='rdm.owner.full'&&target[0].account_revision===2&&target[0].entitlement_revision===2&&target[0].expires_at===k.ownerExpiresAt;
}
const digestInitialCase=(k:InitialOwnerCase)=>hash(JSON.stringify([k.issuanceId,k.account_id,k.login,k.expectedRevision,k.ownerPrincipal,k.ownerEmail,k.deviceId,k.databaseId,k.sourceHead,k.sourceTree,k.release,k.issuedAt,k.expiresAt,k.ownerExpiresAt]));
function proofReadback(ack:Row,k:InitialOwnerCase,caseDigest:string){
  return Object.keys(ack).sort().join(',')==='caseDigest,expiresAt,issuanceId,ok,possessionProof'&&ack.caseDigest===caseDigest&&ack.ok===true&&ack.issuanceId===k.issuanceId&&typeof ack.possessionProof==='string'&&/^[a-f0-9]{64}$/.test(ack.possessionProof)&&Number.isSafeInteger(ack.expiresAt)&&Number(ack.expiresAt)>Date.now()&&Number(ack.expiresAt)-Date.now()<=120000&&Number(ack.expiresAt)<=k.expiresAt;
}
function initialAck(ack:Row,k:InitialOwnerCase){
  return Object.keys(ack).sort().join(',')==='account_id,expires_at,issuanceId,ok,revision,role,scope,state'&&ack.ok===true&&ack.issuanceId===k.issuanceId&&ack.account_id===k.account_id&&ack.role==='owner'&&ack.state==='active'&&ack.scope==='rdm.owner.full'&&ack.expires_at===k.ownerExpiresAt&&ack.revision===2;
}
export async function executeRdmAccountCommand(config:RdmConfig,actor:RdmActor,command:unknown,fetcher:Fetcher=fetch,authorize:Authorize=async()=>false){
  if(!actor.owner||actor.role!=='owner'||actor.status!=='approved'||!string(actor.email,160)||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(actor.email))return deny('OWNER_REQUIRED');
  if(config.origin!==RDM_PRODUCTION_ORIGIN||!validProductionSecret(config.secret)||!validTransport(config))return deny('RDM_PRODUCTION_GATE_NOT_CONFIGURED',503);
  const c=validateRdmCommand(command);if(!c)return deny('INVALID_RDM_COMMAND',400);
  if(config.transport==='service-binding')fetcher=rdmBoundFetcher(config);
  const initial=c.action==='initial-owner-proof-binding'||c.action==='initial-owner';
  const initialCase=initial?caseForActor(config,actor,c):null;if(initial&&!initialCase)return deny('RDM_INITIAL_OWNER_CASE_DENIED',403);
  const isRead=readActions.includes(String(c.action));let attempted=false;
  try{
    if(!await authorize())return deny('RDM_PRODUCTION_DEVICE_REVOKED',403);
    await probe(config,actor,fetcher,authorize);
    if(initial&&initialCase){
      const k=initialCase,before=await upstream(config,actor,{action:'list'},fetcher,authorize);
      if(before.status!==200||before.data.ok!==true||!validRead(before.data,'list',{}))return deny('RDM_PRECONDITION_UNVERIFIED',502);
      if(!caseActive(k)||!initialPending(before.data,k))return deny('RDM_INITIAL_OWNER_TARGET_OR_STATE_DENIED',409);
      const fields={issuanceId:k.issuanceId,account_id:k.account_id,login:k.login,expectedRevision:k.expectedRevision,ownerPrincipal:k.ownerPrincipal,deviceId:k.deviceId};
      const caseDigest=await digestInitialCase(k);
      const proof=await upstream(config,actor,{action:'initial-owner-proof',...fields},fetcher,authorize);
      if(proof.status!==200||!proofReadback(proof.data,k,caseDigest))return deny('RDM_INITIAL_OWNER_POSSESSION_REQUIRED',403);
      const digest=await hash(String(proof.data.possessionProof));
      if(c.action==='initial-owner-proof-binding')return result({ok:true,issuanceId:k.issuanceId,possessionProofDigest:digest,expiresAt:proof.data.expiresAt});
      if(c.possessionProofDigest!==digest||!caseActive(k)||Number(proof.data.expiresAt)<=Date.now())return deny('RDM_INITIAL_OWNER_POSSESSION_MISMATCH',403);
      attempted=true;
      const ack=await upstream(config,actor,{action:'initial-owner',...fields,possessionProof:proof.data.possessionProof,caseDigest},fetcher,authorize);
      if(ack.status!==200||!initialAck(ack.data,k))return deny('RDM_WRITE_UNCERTAIN_REFRESH_REQUIRED',502);
      const after=await upstream(config,actor,{action:'list'},fetcher,authorize);
      if(after.status!==200||after.data.ok!==true||!validRead(after.data,'list',{})||!initialReadback(after.data,k))return deny('RDM_WRITE_UNCERTAIN_REFRESH_REQUIRED',502);
      return result({ok:true,verified:true,readback:project(after.data,'list')});
    }
    const accountWrite=['approve','scope','lock','revoke'].includes(String(c.action));
    if(accountWrite){const before=await upstream(config,actor,{action:'list'},fetcher,authorize);if(before.status!==200||before.data.ok!==true||!validRead(before.data,'list',{}))return deny('RDM_PRECONDITION_UNVERIFIED',502);if(!rows(before.data.accounts).some(x=>x.account_id===c.account_id&&x.role!=='owner'&&x.entitlement_revision===c.expectedRevision))return deny('RDM_TARGET_OR_REVISION_DENIED',409);}
    attempted=!isRead;const startedAt=Date.now();
    const ack=await upstream(config,actor,c,fetcher,authorize);
    if(ack.status!==200||ack.data.ok!==true){if(attempted&&ack.status>=500)return deny('RDM_WRITE_UNCERTAIN_REFRESH_REQUIRED',502);return deny('RDM_RECEIVER_DENIED',ack.status>=400&&ack.status<500?ack.status:502);}
    if(isRead){
      if(!validRead(ack.data,c.action,c))return deny('RDM_READ_UNVERIFIED',502);
      if(c.action==='sharing-document-review'&&await hash(String(ack.data.text))!==ack.data.content_sha256)return deny('RDM_DOCUMENT_DIGEST_MISMATCH',502);
      const projected=project(ack.data,c.action),k=c.action==='list'?caseForActor(config,actor):null;if(k&&initialPending(ack.data,k))projected.initialOwnerCase=initialCasePublic(k);
      return result(projected);
    }
    const readAction=accountWrite||c.action==='share-policy-set'?'list':'sharing-list';
    const after=await upstream(config,actor,{action:readAction},fetcher,authorize);
    if(after.status!==200||after.data.ok!==true||!validRead(after.data,readAction,{})||!verifiedMutation(c,ack.data,after.data,startedAt))return deny('RDM_WRITE_UNCERTAIN_REFRESH_REQUIRED',502);
    return result({ok:true,verified:true,readback:project(after.data,readAction),...(c.action==='sharing-invite-create'?{inviteUrl:config.origin+String(ack.data.invitePath)}: {})});
  }catch{return deny(attempted?'RDM_WRITE_UNCERTAIN_REFRESH_REQUIRED':'RDM_RUNTIME_UNVERIFIED',503);}
}

// Exact, reviewed recipient release. This is configuration validation, not activation authority.
export const RDM_RELEASE_KEYS = ['AM_RDM_PRODUCTION_ENABLED','AM_RDM_PRODUCTION_ORIGIN','AM_RDM_PRODUCTION_TRANSPORT','AM_RDM_SOURCE_HEAD','AM_RDM_SOURCE_TREE','AM_RDM_RELEASE'];
export const RDM_SECRET_KEYS = ['RDM_PRODUCTION_CONTROL_BRIDGE_SECRET','RDM_PRODUCTION_ACCESS_CLIENT_ID','RDM_PRODUCTION_ACCESS_CLIENT_SECRET','AM_RDM_INITIAL_OWNER_CASE'];
const expected = {AM_RDM_PRODUCTION_ORIGIN:'https://rdm-study-v40.boiech-ai.workers.dev',AM_RDM_SOURCE_HEAD:'7d7626a7dd3e9d62de42654096a31a91a55e6ebe',AM_RDM_SOURCE_TREE:'4a4b595277628e088013b646732d8c400c0bb3ee',AM_RDM_RELEASE:'rdm-account-production-build-7d7626a7dd3e'};
const transports=['app-hmac','service-auth','service-binding'];
const enabledKey=RDM_RELEASE_KEYS[0];
const invalid=()=>{throw new Error('RDM_RELEASE_CONFIG_INVALID');};
const matches=(actual,expected)=>Object.keys(actual).length===Object.keys(expected).length&&Object.entries(expected).every(([k,v])=>actual[k]===v);
export function rdmReleaseConfiguration(env={}) {
 const values={};for(const k of RDM_RELEASE_KEYS){const value=env[k];if(value===undefined||value==='')continue;if(typeof value!=='string'||value.trim()!==value)invalid();values[k]=value;}
 if(Object.keys(values).length===0||Object.keys(values).length===1&&values[enabledKey]==='false')return {[enabledKey]:'false'};
 if(Object.keys(values).length!==RDM_RELEASE_KEYS.length||!['true','false'].includes(values[enabledKey])||!transports.includes(values.AM_RDM_PRODUCTION_TRANSPORT)||!Object.entries(expected).every(([k,v])=>values[k]===v))invalid();
 return values;
}
export function rdmServiceBinding(config){return config.AM_RDM_PRODUCTION_TRANSPORT==='service-binding'?{binding:'RDM_CONTROL',service:'rdm-study-v40'}:null;}
export function assertRdmLiveBindings(bindings, explicit={}) {
 const config=rdmReleaseConfiguration(explicit),live={},seen=new Set();let service=false;
 for(const b of bindings){const name=b?.name;if(typeof name!=='string')continue;
  if(![...RDM_RELEASE_KEYS,...RDM_SECRET_KEYS,'RDM_CONTROL','AM_RDM_INITIAL_OWNER_ENABLED'].includes(name)){
   if(name.startsWith('AM_RDM_')||name.startsWith('RDM_PRODUCTION_'))throw new Error('RDM_LIVE_BINDING_SCOPE_INVALID');continue;
  }
  if(seen.has(name))throw new Error('RDM_LIVE_BINDING_SCOPE_INVALID');seen.add(name);
  if(RDM_RELEASE_KEYS.includes(name)){if(b.type!=='plain_text'||typeof b.text!=='string'||b.text==='')throw new Error('RDM_LIVE_BINDING_TYPE_INVALID');live[name]=b.text;}
  else if(RDM_SECRET_KEYS.includes(name)){if(b.type!=='secret_text')throw new Error('RDM_LIVE_SECRET_TYPE_INVALID');}
  else if(name==='AM_RDM_INITIAL_OWNER_ENABLED')throw new Error('RDM_INITIAL_OWNER_SEPARATE_ADMISSION_REQUIRED');
  else{if(b.type!=='service'||b.service!=='rdm-study-v40'||b.environment!=null||b.entrypoint!=null)throw new Error('RDM_LIVE_SERVICE_TARGET_INVALID');service=true;}
 }
 if(Object.keys(live).length){const normalized=rdmReleaseConfiguration(live);if(!matches(live,normalized)||!matches(normalized,config))throw new Error('RDM_LIVE_EXPLICIT_CONFIG_CONFLICT');if(service!==Boolean(rdmServiceBinding(normalized)))throw new Error('RDM_LIVE_SERVICE_CONFIG_CONFLICT');}
 else if(service)throw new Error('RDM_LIVE_SERVICE_CONFIG_CONFLICT');
 if(config[enabledKey]==='true'){
  if(!seen.has('RDM_PRODUCTION_CONTROL_BRIDGE_SECRET'))throw new Error('RDM_REQUIRED_SECRET_UNAVAILABLE');
  if(config.AM_RDM_PRODUCTION_TRANSPORT==='service-auth'&&(!seen.has('RDM_PRODUCTION_ACCESS_CLIENT_ID')||!seen.has('RDM_PRODUCTION_ACCESS_CLIENT_SECRET')))throw new Error('RDM_REQUIRED_SECRET_UNAVAILABLE');
 }
 return config;
}
export function assertRdmGeneratedConfiguration(vars, services, explicit={}) {
 const expectedConfig=rdmReleaseConfiguration(explicit);const actual={};
 for(const [k,v] of Object.entries(vars??{})){if(RDM_RELEASE_KEYS.includes(k))actual[k]=v;else if(RDM_SECRET_KEYS.includes(k)||k.startsWith('AM_RDM_')||k.startsWith('RDM_PRODUCTION_'))invalid();}
 if(!matches(actual,expectedConfig))invalid();
 const rdmServices=(services??[]).filter(s=>s?.binding==='RDM_CONTROL');const expectedService=rdmServiceBinding(expectedConfig);
 if(expectedService?(rdmServices.length!==1||!matches(rdmServices[0],expectedService)):rdmServices.length!==0)invalid();
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const data=s=>`data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const compile=(name,replacements={})=>{let s=readFileSync(name,'utf8');for(const [a,b] of Object.entries(replacements))s=s.replaceAll("'"+a+"'",JSON.stringify(b)).replaceAll('"'+a+'"',JSON.stringify(b));return data(ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText)};
const registry=compile('app/application-registry.ts');
const profiles=compile('app/contract-category-profiles.ts',{'./application-registry':registry});
const control=data('export async function getControlDatabase(){throw Error("UNEXPECTED_DB") }');
const open=compile('app/open-contract.server.ts',{'./application-registry':registry,'./control-device.server':control,'./contract-category-profiles':profiles});
// Source uses the same canonical URL normalization seam; fixture avoids accessing runtime environment for ordinary public HTTPS.
const norm=data('export async function normalizeManagedOrigin(value){return new URL(value).origin}');
const discovery=compile('app/managed-contract-discovery.server.ts',{'./application-registry':registry,'./open-contract.server':norm,'./contract-category-profiles':profiles});
const {isRdmTypedCatalogTarget}=await import(registry);
const {upsertManagedCatalog,probeManagedCatalogEntry}=await import(open);
const {discoverManagedContractOrigin,discoverManagedRepositoryContract}=await import(discovery);
const dotted='https://rdm-study-v40.boiech-ai.workers.dev.';
test('terminal DNS dot on RDM origin is reserved before generic storage or network',async()=>{
 let calls=0;const old=globalThis.fetch;globalThis.fetch=async()=>{calls++;throw Error('UNEXPECTED_NETWORK')};try{
 assert(isRdmTypedCatalogTarget({id:'other',origin:dotted}));
 await assert.rejects(upsertManagedCatalog({id:'other',name:'Other',origin:dotted},{role:'owner'}),/RDM_TYPED_CONTROL_ONLY/);
 const p=await probeManagedCatalogEntry({id:'other',origin:dotted,credential_ciphertext:'not-a-real-credential',credential_iv:'not-a-real-iv'});assert.equal(p.remoteAdminReady,false);assert.equal(p.note,'RDM_TYPED_CONTROL_ONLY');assert.equal(calls,0);
 }finally{globalThis.fetch=old;}
});
test('generic discovery denies exact or dotted RDM before outbound, and stops on returned RDM identity or repository',async()=>{
 let urls=[],manifest={application:{id:'rdm'}};const old=globalThis.fetch;globalThis.fetch=async url=>{urls.push(url);return Response.json(manifest)};try{
 for(const target of ['https://rdm-study-v40.boiech-ai.workers.dev/',dotted+'/management-contract.json'])await assert.rejects(discoverManagedContractOrigin({target,credential:'synthetic-not-live'}),/RDM_TYPED_CONTROL_ONLY/);
 await assert.rejects(discoverManagedRepositoryContract({repository:'BlueDragon33/Russian-Display-Master'}),/RDM_TYPED_CONTROL_ONLY/);assert.equal(urls.length,0);
 for(const returned of [{application:{id:'rdm'}},{application:{id:'other',repository:'BlueDragon33/Russian-Display-Master'}}]){manifest=returned;const before=urls.length;await assert.rejects(discoverManagedContractOrigin({target:'https://synthetic.example.test'}),/RDM_TYPED_CONTROL_ONLY/);assert.equal(urls.length,before+1);}
 manifest={application:{id:'other',name:'Other',category:'Học tập'}};const result=await discoverManagedContractOrigin({target:'https://synthetic.example.test'});assert.equal(result.id,'other');
 }finally{globalThis.fetch=old;}
});
test('reserved raw identity or repository terminates discovery before malformed manifest validation',async()=>{
 let calls=0,manifest;const old=globalThis.fetch;globalThis.fetch=async()=>{calls++;return Response.json(manifest)};try{
 for(const returned of [
  {application:{id:'rdm',category:'unsupported'}},
  {application:'RDM',category:'unsupported'},
  {application:{id:'RDM',category:'unsupported'}},
  {application:{id:'other',category:'unsupported',repository:'BLUEDRAGON33/RUSSIAN-DISPLAY-MASTER'}},
  {application:{id:'other',category:'unsupported'},canonicalApplication:'rdm'},
  {application:{id:'other',category:'unsupported'},appId:'tool-rdm-study-v40'},
  {application:{id:'invalid ID',repository:'BlueDragon33/Russian-Display-Master'}},
  {application:{id:'other',category:'unsupported',repository:'example/other'},repository:'BlueDragon33/Russian-Display-Master'}
 ]){manifest=returned;const before=calls;await assert.rejects(discoverManagedContractOrigin({target:'https://synthetic.example.test'}),/RDM_TYPED_CONTROL_ONLY/);assert.equal(calls,before+1);}
 }finally{globalThis.fetch=old;}
});
test('canonical GitHub RDM repository URL and stored path are reserved before generic outbound',async()=>{
 let calls=0,manifest={application:'other'};const old=globalThis.fetch;globalThis.fetch=async()=>{calls++;return Response.json(manifest)};try{
 const path='/BlueDragon33/Russian-Display-Master/main/management-contract.json';
 for(const origin of ['https://raw.githubusercontent.com','https://github.com']){
  await assert.rejects(discoverManagedContractOrigin({target:origin+path}),/RDM_TYPED_CONTROL_ONLY/);
  await assert.rejects(upsertManagedCatalog({id:'other',origin,contractPath:path},{role:'owner'}),/RDM_TYPED_CONTROL_ONLY/);
  const p=await probeManagedCatalogEntry({id:'other',origin,contract_path:path});assert.equal(p.note,'RDM_TYPED_CONTROL_ONLY');
 }
 assert.equal(calls,0);
 manifest={application:{id:'other',category:'unsupported'}};globalThis.fetch=async()=>{calls++;if(calls===1)return Response.json(manifest);return Response.json({application:{id:'other',category:'Học tập'}})};
 assert.equal((await discoverManagedContractOrigin({target:'https://synthetic.example.test'})).id,'other');assert.equal(calls,2);
 }finally{globalThis.fetch=old;}
});

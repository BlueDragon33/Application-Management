import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import ts from 'typescript';
const data=s=>`data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const compile=(name,replacements={})=>{let s=readFileSync(name,'utf8');for(const [a,b] of Object.entries(replacements))s=s.replaceAll("'"+a+"'",JSON.stringify(b)).replaceAll('"'+a+'"',JSON.stringify(b));return data(ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText)};
const registryUrl=compile('app/application-registry.ts');
const {applicationRegistry,isRdmTypedCatalogTarget}=await import(registryUrl);
const dashboard=readFileSync('app/management-dashboard-v2.tsx','utf8');
test('RDM one canonical learning app, original URL and professional icon, no legacy duplicate tool',()=>{
 const entries=applicationRegistry.filter(x=>x.id==='rdm'||x.publicUrl==='https://rdm-study-v40.boiech-ai.workers.dev/'); assert.equal(entries.length,1);
 const a=entries[0];assert.equal(a.id,'rdm');assert.equal(a.category,'Học tập');assert.equal(a.href,'/apps/rdm');assert.equal(a.publicUrl,'https://rdm-study-v40.boiech-ai.workers.dev/');assert.equal(a.iconPath,'/app-icons/rdm.svg');assert.equal(a.contractState,'pending');
 assert(!/id:\s*"tool-rdm-study-v40"/.test(dashboard));assert(existsSync('public/app-icons/rdm.svg'));assert(existsSync('app/apps/rdm/page.tsx'));
 assert(dashboard.includes('tool-rdm-study-v40')&&dashboard.includes('rdm')); // legacy launcher-order compatibility kept
});
test('typed RDM boundary exists but explicit opt-in absent stays dark',async()=>{
 assert(existsSync('app/rdm-account-control.server.ts'));assert(existsSync('app/api/apps/rdm/accounts/route.ts'));
 const {genuineRdmOwnerIdentity,readRdmConfig}=await import(compile('app/rdm-account-control.server.ts'));
 const user={userId:'production:owner@example.test',email:'owner@example.test'};
 assert(genuineRdmOwnerIdentity(user,'cloudflare-production'));assert(!genuineRdmOwnerIdentity({...user,userId:'other-id'},'cloudflare-production'));assert(!genuineRdmOwnerIdentity({...user,userId:'production:other@example.test'},'cloudflare-production'));assert(!genuineRdmOwnerIdentity(user,'chatgpt-sites'));assert(!genuineRdmOwnerIdentity(user,'cloudflare-preview'));assert(!genuineRdmOwnerIdentity({...user,userId:'standalone:local-owner'},'cloudflare-production'));assert.equal(readRdmConfig({}),null);
});
test('RDM typed control cannot be registered or probed through generic Universal Catalog',()=>{
 const open=readFileSync('app/open-contract.server.ts','utf8'),route=readFileSync('app/api/managed-apps/route.ts','utf8');
 assert(open.includes('RDM_TYPED_CONTROL_ONLY'));assert(route.includes('RDM_TYPED_CONTROL_ONLY'));
 assert(open.indexOf('RDM_TYPED_CONTROL_ONLY')<open.indexOf('const origin = await normalizeManagedOrigin(input.origin)'));
});

test('reserved aliases, hostname and repository deny generic upsert before DB or network and probe returns pending',async()=>{
 assert(isRdmTypedCatalogTarget({id:'rdm'})); assert(isRdmTypedCatalogTarget({id:'tool-rdm-study-v40'}));assert(isRdmTypedCatalogTarget({id:'different',origin:'https://rdm-study-v40.boiech-ai.workers.dev/'}));assert(isRdmTypedCatalogTarget({repository:'BlueDragon33/Russian-Display-Master'}));assert(!isRdmTypedCatalogTarget({id:'relax',origin:'https://example.test/'}));
 const control=data('export async function getControlDatabase(){throw Error("UNEXPECTED_DB") }');
 const profiles=compile('app/contract-category-profiles.ts',{'./application-registry':registryUrl});
 const {upsertManagedCatalog,probeManagedCatalogEntry}=await import(compile('app/open-contract.server.ts',{'./application-registry':registryUrl,'./control-device.server':control,'./contract-category-profiles':profiles}));
 const original=globalThis.fetch; globalThis.fetch=async()=>{throw Error('UNEXPECTED_NETWORK')};try{
 for(const row of [{id:'rdm'},{id:'tool-rdm-study-v40'},{id:'different',origin:'https://rdm-study-v40.boiech-ai.workers.dev'},{id:'different',repository:'BlueDragon33/Russian-Display-Master'}]) await assert.rejects(upsertManagedCatalog(row,{role:'owner'}),/RDM_TYPED_CONTROL_ONLY/);
 const result=await probeManagedCatalogEntry({id:'obsolete',origin:'https://rdm-study-v40.boiech-ai.workers.dev',credential_ciphertext:'not-a-real-credential',credential_iv:'not-a-real-iv'});assert.equal(result.note,'RDM_TYPED_CONTROL_ONLY');assert.equal(result.remoteAdminReady,false);assert.equal(result.contractConnected,false);assert.equal(result.manifest,null);assert.equal(result.credentialConfigured,false);
 }finally{globalThis.fetch=original;}
});

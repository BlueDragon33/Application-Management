import test from "node:test";
import assert from "node:assert/strict";
import {copyFileSync,mkdtempSync,readFileSync,rmSync,existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
const script=new URL("../scripts/prepare-cloudflare-preview.mjs",import.meta.url);
const fixture=new URL("../wrangler.cloudflare.example.jsonc",import.meta.url);
function materialize(flag){
 const cwd=mkdtempSync(join(tmpdir(),"am-relax-preview-fixture-"));
 try {
  copyFileSync(script,join(cwd,"prepare.mjs"));copyFileSync(fixture,join(cwd,"wrangler.cloudflare.example.jsonc"));
  const r=spawnSync(process.execPath,["prepare.mjs"],{cwd,encoding:"utf8",env:{...process.env,
   RELAX_CONTROL_PREVIEW_ENABLED:flag, CONTROL_OWNER_EMAILS:"qa@example.org", GITHUB_SHA:"a".repeat(40),
   APPLICATION_MANAGEMENT_PREVIEW_D1_DATABASE_ID:"11111111-1111-4111-8111-111111111111",
   APPLICATION_MANAGEMENT_PRODUCTION_D1_DATABASE_ID:"22222222-2222-4222-8222-222222222222",
   BOI_ECH_BASE_URL:"",HEALTH_CARE_BASE_URL:"",RU_LIFE_BASE_URL:"",BAUMAN_CONTROL_BASE_URL:"",BAUMAN_APP_ORIGIN:"",GROWUP_BASE_URL:"",GROWUP_CONTROL_BASE_URL:"",PRICE_REPORT_CONTROL_BASE_URL:""}});
  const file=join(cwd,"wrangler.cloudflare.jsonc");
  const config=existsSync(file)?JSON.parse(readFileSync(file,"utf8").replace(/^\s*\/\/.*$/gm,"")):null;
  return {status:r.status,config,stderr:r.stderr};
 } finally {rmSync(cwd,{recursive:true,force:true});}
}
test("no binding by default or when disabled",()=>{
 for(const flag of ["","false"]){const r=materialize(flag);assert.equal(r.status,0,r.stderr);assert.equal(r.config.services,undefined);}
});
test("approved flag connects only the named private Relax preview service",()=>{
 const r=materialize("true");assert.equal(r.status,0,r.stderr);
 assert.deepEqual(r.config.services,[{binding:"RELAX_CONTROL",service:"relax-managed-preview",entrypoint:"RelaxControl"}]);
 assert.equal(r.config.name,"application-management-preview");assert.equal(r.config.d1_databases[0].database_name,"application-management-preview-db");
});
test("refuses a URL or production target as flag before creating a config",()=>{
 for(const flag of ["relax-production","https://example.org"]){const r=materialize(flag);assert.notEqual(r.status,0);assert.equal(r.config,null);}
});

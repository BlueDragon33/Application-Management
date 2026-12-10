import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { runRelaxCommand } from "../app/apps/relax/review-ui.mjs";
import { launcherIconPaths } from "../app/launcher-feature-icons.mjs";

const step={code:"STEP_UP_REQUIRED",applied:false,authenticatorSetupRequired:true};
const protectedCall=()=>Object.assign(new Error("MFA"),{data:step});
test("an explicitly unapplied Relax mutation retries exactly once after MFA",async()=>{
 let sends=0,prompts=0;
 const result=await runRelaxCommand(async()=>{if(++sends===1)throw protectedCall();return "ok";},async setup=>{++prompts;assert.equal(setup,true);return true;});
 assert.deepEqual(result,{kind:"complete",value:"ok"}); assert.equal(sends,2);assert.equal(prompts,1);
});
test("cancellation does not retry and unknown application state never prompts",async()=>{
 let sends=0;
 assert.deepEqual(await runRelaxCommand(async()=>{++sends;throw protectedCall();},async()=>false),{kind:"cancelled"});
 assert.equal(sends,1);
 await assert.rejects(runRelaxCommand(async()=>{throw Object.assign(new Error("unknown"),{data:{code:step.code}})},async()=>{throw Error("must not prompt")}),/unknown/);
});
test("a second MFA challenge is not automatically repeated",async()=>{
 let sends=0,prompts=0;
 await assert.rejects(runRelaxCommand(async()=>{++sends;throw protectedCall();},async()=>{++prompts;return true;}),/MFA/);
 assert.equal(sends,2);assert.equal(prompts,1);
});
test("launcher icons are distinct files and the two old cards are absent",()=>{
 const dashboard=readFileSync(new URL("../app/management-dashboard-v2.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(dashboard,/id: "tool-vietnam-music"/);
 for(const id of ["relax","software-blueprint-hub","pc-manager","tool-rdm-study-v40","tool-russian-time-trainer","tool-russian-daily","tool-study-plan","tool-secret-generator","tool-managed-apps","tool-deploy-ops","tool-kd-mid-visa"]){
  const path=launcherIconPaths[id];
  assert.ok(path,id);
  assert.ok(existsSync(new URL("../public"+path,import.meta.url)),id);
 }
 assert.equal(new Set(Object.values(launcherIconPaths)).size,Object.keys(launcherIconPaths).length);
});

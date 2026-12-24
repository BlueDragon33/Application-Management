import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const preview='00f8a685-452f-472c-81c5-4d0b1c4037c9';
const production='8a626342-21fd-46a7-bfbd-1c3c4866c999';
const other='33333333-3333-4333-8333-333333333333';
const base={APPLICATION_MANAGEMENT_PREVIEW_D1_DATABASE_ID:preview,APPLICATION_MANAGEMENT_PRODUCTION_D1_DATABASE_ID:production,CONTROL_OWNER_EMAILS:'owner@example.invalid',APPLICATION_MANAGEMENT_BUILD_REVISION:'abcdef0'};
const rdm={RDM_CONTROL_BASE_URL:'https://rdm-account-share-r12-preview.boiech-ai.workers.dev',RDM_EXPECTED_RELEASE:'fixture-r12',RDM_EXPECTED_SOURCE_HEAD:'a'.repeat(40),RDM_EXPECTED_SOURCE_TREE:'b'.repeat(40),RDM_EXPECTED_SOURCE_TRACK:'preview'};
function run(extra){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'am-preview-'));try{fs.copyFileSync('wrangler.cloudflare.example.jsonc',path.join(dir,'wrangler.cloudflare.example.jsonc'));const env={PATH:process.env.PATH,...base,...extra};const p=spawnSync(process.execPath,[path.resolve('scripts/prepare-cloudflare-preview.mjs')],{cwd:dir,env,encoding:'utf8'});return {status:p.status,stderr:p.stderr,generated:fs.existsSync(path.join(dir,'wrangler.cloudflare.jsonc'))};}finally{fs.rmSync(dir,{recursive:true,force:true});}}
test('AM standalone preview unchanged',()=>assert.equal(run({}).status,0));
test('RDM exact shared AM preview DB accepted',()=>assert.equal(run({...rdm,RDM_SHARED_PREVIEW_D1_DATABASE_ID:preview}).status,0));
test('RDM without shared database evidence fails before config output',()=>{const r=run(rdm);assert.notEqual(r.status,0);assert.equal(r.generated,false);});
test('RDM with different D1 fails before config output',()=>{const r=run({...rdm,RDM_SHARED_PREVIEW_D1_DATABASE_ID:other});assert.notEqual(r.status,0);assert.equal(r.generated,false);});
test('RDM matching wrong AM D1 still fails',()=>{const r=run({...rdm,APPLICATION_MANAGEMENT_PREVIEW_D1_DATABASE_ID:other,RDM_SHARED_PREVIEW_D1_DATABASE_ID:other});assert.notEqual(r.status,0);assert.equal(r.generated,false);});
test('RDM cannot share production DB',()=>assert.notEqual(run({...rdm,APPLICATION_MANAGEMENT_PREVIEW_D1_DATABASE_ID:production,RDM_SHARED_PREVIEW_D1_DATABASE_ID:production}).status,0));
test('orphaned shared D1 configuration fails closed',()=>assert.notEqual(run({RDM_SHARED_PREVIEW_D1_DATABASE_ID:preview}).status,0));

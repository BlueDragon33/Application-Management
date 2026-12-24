import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rdmPreviewRequestOptions} from '../app/rdm-control-bridge.ts';
const origin='https://rdm-account-share-r12-preview.boiech-ai.workers.dev',key='synthetic-key-for-technical-test-only-0000';
test('runtime and signed commands use only the exact preview origin and server key',()=>{
 const get=rdmPreviewRequestOptions(origin,key);assert.equal(get.method,'GET');assert.equal(new Headers(get.headers).get('X-RDM-Preview-Key'),key);assert.equal(get.credentials,'omit');assert.equal(get.redirect,'error');
 const cmd=rdmPreviewRequestOptions(origin,key,'v1.synthetic.signature','{}');
 assert.equal(new Headers(cmd.headers).get('authorization'),'Bearer v1.synthetic.signature');assert.equal(new Headers(cmd.headers).get('x-rdm-preview-key'),key);
 assert.throws(()=>rdmPreviewRequestOptions('https://rdm-study-v40.boiech-ai.workers.dev',key));assert.throws(()=>rdmPreviewRequestOptions(origin,''));
 const route=readFileSync(new URL('../app/api/apps/rdm/account-entitlements/route.ts',import.meta.url),'utf8');
 assert.ok(route.indexOf('verifyControlProof(')<route.indexOf('rdmPreviewRequestOptions(bridge.baseUrl'));
 assert.ok(route.includes('rdmPreviewRequestOptions(bridge.baseUrl,env.RDM_PREVIEW_ACCESS_KEY,command.token,command.body)'));
});

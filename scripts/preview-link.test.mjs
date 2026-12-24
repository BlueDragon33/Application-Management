import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('the preview account panel never constructs an invitation to production',()=>{
 const source=readFileSync(new URL('../app/apps/rdm/rdm-account-panel.tsx',import.meta.url),'utf8');
 assert.ok(source.includes('https://rdm-account-share-r12-preview.boiech-ai.workers.dev"+path'));
 assert.ok(!source.includes('https://rdm-study-v40.boiech-ai.workers.dev"+path'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createCourseworkBackup,prepareCourseworkBackup} from '../app/apps/coursework-workbench/coursework-domain.mjs';
const stageIds=['brief','scope','references','design','implementation','tests','report','submit'];
function makeRows(n,unit){const fill=(max)=>unit.repeat(Math.floor(max/unit.length));return Array.from({length:n},(_,i)=>({id:`item-${i}`,title:fill(300),subject:fill(300),kind:'course-project',teacher:fill(300),dueDate:'2028-02-29',requirements:fill(12000),notes:fill(12000),stages:Object.fromEntries(stageIds.map(id=>[id,{status:'evidence',evidence:fill(8000)}]))}));}
function verify(data){const out=prepareCourseworkBackup(data); assert.ok(out.json.length>1024*1024,'exercise the large-input path'); assert.equal(out.json,JSON.stringify(createCourseworkBackup(data))); assert.equal(out.bytes,Buffer.byteLength(out.json,'utf8')); assert.equal(out.bytes,new TextEncoder().encode(out.json).byteLength); assert.equal(out.restoreSupported,true);}
test('large ASCII and escaped control input preserve exact serialized byte length',()=>{verify(makeRows(13,'A'));verify(makeRows(13,'\0'));});
test('large mixed one-, two-, three-, four-byte code points preserve exact byte length',()=>{verify(makeRows(13,'aЯệ😀'));});
test('large lone surrogates, JSON escapes and valid pairs preserve exact byte length',()=>{verify(makeRows(13,'\ud800a\udc00😀\n\\"'));});

import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";

const text=readFileSync(new URL("../app/tools/vietnam-music/presentation-model.ts",import.meta.url),"utf8");
const {outputText}=ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {lineAt,normalizeTiming,orderedIds,readProgram,readTimings}=await import("data:text/javascript;base64,"+Buffer.from(outputText).toString("base64"));

const counts=[0,0,40,35,29,13,39,0];
const fixture=()=>orderedIds.map((id,i)=>({id,title:"Bài "+i,ru:"Песня "+i,lines:Array.from({length:counts[i]},()=>({vi:"Lời",ru:"Текст",en:"Text"}))}));
test("hybrid program validates order and total, and derives sources from the fixed allowlist",()=>{
 const f=fixture();f[0].media="https://invalid.example";f[2].media="https://invalid.example";
 const p=readProgram(f);assert.equal(p.reduce((n,x)=>n+x.lines.length,0),156);
 assert.match(p[0].media,/\.mp4$/);assert.equal(p[2].media,undefined);assert.equal(p[7].compilation,true);
});
test("program rejects wrong order, missing lines and oversized strings",()=>{
 assert.throws(()=>readProgram(fixture().reverse()),/Sai thứ tự/);
 const missing=fixture();missing[2].lines.pop();assert.throws(()=>readProgram(missing),/số dòng/);
 const oversized=fixture();oversized[2].lines[0].ru="а".repeat(1001);assert.throws(()=>readProgram(oversized),/tam ngữ/);
});
test("malformed persisted timing cannot produce non-finite offsets, invalid lines or backwards anchors",()=>{
 const data=readTimings({[orderedIds[2]]:{intro:null,offset:Infinity,start:-1,marks:{0:7,1:5,2:15,999:44}},other:{}});
 assert.deepEqual(data,{[orderedIds[2]]:{intro:10,offset:0,start:0,marks:{0:7,2:15}}});
});
test("estimated captions do not start before the first anchor and respect adjusted marks",()=>{
 const c=normalizeTiming({intro:10,offset:2,marks:{2:30}},4);
 assert.equal(lineAt(c,4,50,11),-1);assert.equal(lineAt(c,4,50,12),0);
 assert.equal(lineAt(c,4,50,31),1);assert.equal(lineAt(c,4,50,32),2);
 assert.equal(lineAt(c,4,0,99),-1);
});

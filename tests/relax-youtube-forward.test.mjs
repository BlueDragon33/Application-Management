import test from "node:test";
import assert from "node:assert/strict";
import {forwardRelaxRuntime} from "../worker/relax-runtime.mjs";
const identity={email:"approved@example.org",sessionHash:"a".repeat(43)};
const endpoint="https://am.example/api/apps/relax/runtime/youtube-search";
const req=(method,origin="https://am.example")=>new Request(endpoint,{method,headers:{"content-type":"application/json",origin},...(method==="POST"?{body:JSON.stringify({q:"nhạc Việt"})}:{})});
test("YouTube search forwards exactly the approved Relax route and no public GET",async()=>{
 let calls=0;
 const service={request(input){calls++;assert.equal(input.path,"/api/youtube-search");assert.equal(input.method,"POST");assert.deepEqual(JSON.parse(input.body),{q:"nhạc Việt"});return Response.json({videos:[]});}};
 assert.equal((await forwardRelaxRuntime(req("GET"),{identity,service})).status,404);
 assert.equal((await forwardRelaxRuntime(req("POST","https://else.example"),{identity,service})).status,403);
 assert.equal((await forwardRelaxRuntime(req("POST"),{identity:null,service})).status,401);
 const r=await forwardRelaxRuntime(req("POST"),{identity,service});
 assert.equal(r.status,200);assert.equal(r.headers.get("cache-control"),"private, no-store");assert.equal(calls,1);
});
import test from "node:test";
import assert from "node:assert/strict";
import {forwardRelaxRuntime} from "../worker/relax-runtime.mjs";
const identity={email:"approved@example.org",sessionHash:"a".repeat(43)};
test("only the approved session route forwards an allowlisted device hint",async()=>{
 const seen=[];
 const service={request(input){seen.push(input.metadata);return Response.json({ok:true});}};
 const go=(path,hint)=>forwardRelaxRuntime(new Request("https://am.example/api/apps/relax/runtime/"+path,{headers:{"x-relax-device-hint":hint,"user-agent":"fixture"}}),{identity,service});
 assert.equal((await go("session","phone")).status,200);
 assert.equal((await go("session","secret-extraneous-value")).status,200);
 assert.equal((await go("library","tablet")).status,200);
 assert.equal(seen[0].deviceHint,"phone");
 assert.equal(seen[1].deviceHint,undefined);
 assert.equal(seen[2].deviceHint,undefined);
});
import test from "node:test";
import assert from "node:assert/strict";
import { compassReadbackIssue } from "../app/blueprint-compass-core.mjs";
const repository="BlueDragon33/Application-Management", projectId="application-management";
const valid={ok:true,repository,projectId,head:"b".repeat(40),verdict:{qaPassed:false,productionAuthorized:false}};
const check=(status,data)=>compassReadbackIssue(status,data,repository,projectId);
test("readback distinguishes actual session and unknown-project envelopes",()=>{
  assert.equal(check(401,{ok:false,status:"UNAUTHORIZED"}).code,"SESSION_REQUIRED");
  assert.equal(check(400,{ok:false,status:"UNKNOWN_PROJECT"}).code,"PROJECT_UNVERIFIED");
  assert.equal(check(403,null).code,"ACCESS_UNVERIFIED");
});
test("HTTP failure wins over a success-shaped response",()=>{
  for(const status of [201,301,429,500,503]) assert.equal(check(status,valid).code,"RESPONSE_UNVERIFIED");
  assert.equal(check(401,valid).code,"SESSION_REQUIRED");
  assert.equal(check(502,valid).code,"UPSTREAM_UNVERIFIED");
});
test("upstream detail is retained only for the matching failure envelope",()=>{
  const failure={ok:false,repository,projectId,error:"GitHub HTTP 503"};
  assert.match(check(502,failure).message,/GitHub HTTP 503/);
  assert.doesNotMatch(check(502,{...failure,projectId:"other"}).message,/GitHub HTTP 503/);
  assert.doesNotMatch(check(502,{...failure,repository:"BlueDragon33/BOIECH_AI"}).message,/GitHub HTTP 503/);
});
test("only a matching valid advisory success can feed the existing handoff",()=>{
  assert.equal(check(200,valid),null);
  for(const data of [null,{...valid,projectId:"other"},{...valid,repository:"BlueDragon33/BOIECH_AI"}])
    assert.equal(check(200,data).code,"SOURCE_MISMATCH");
  for(const delta of [{ok:false},{head:null},{head:"0".repeat(40)},{verdict:null},{verdict:{qaPassed:true,productionAuthorized:false}},{verdict:{qaPassed:false,productionAuthorized:true}}])
    assert.equal(check(200,{...valid,...delta}).code,"RESPONSE_UNVERIFIED");
});

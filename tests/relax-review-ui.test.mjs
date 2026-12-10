import test from "node:test";
import assert from "node:assert/strict";
import { reviewRows, presetExpiry } from "../app/apps/relax/review-ui.mjs";

const data=[
 {email:"current@example.test",status:"active",subject:"am_b"},
 {email:"wait@example.test",status:"pending",subject:"am_a"},
 {email:"blocked@example.test",status:"blocked",subject:"am_c"}
];
test("Relax puts pending accounts first without changing the source",()=>{
 assert.deepEqual(reviewRows(data,"","").map(row=>row.subject),["am_a","am_b","am_c"]);
 assert.equal(data[0].subject,"am_b");
});
test("Relax searches email, ID and Vietnamese status while combining filters",()=>{
 assert.deepEqual(reviewRows(data," WAIT@ ","pending"),[data[1]]);
 assert.deepEqual(reviewRows(data,"chờ duyệt",""),[data[1]]);
 assert.deepEqual(reviewRows(data,"AM_C","blocked"),[data[2]]);
 assert.deepEqual(reviewRows(data,"wait","active"),[]);
});
test("Relax presents local calendar date presets without treating them as UTC",()=>{
 const now = new Date(2026,11,10,18,24,52);
 assert.equal(presetExpiry("7",now),"2026-12-17T18:24");
 assert.equal(presetExpiry("30",now),"2027-01-09T18:24");
 assert.equal(presetExpiry("",now),"");
});

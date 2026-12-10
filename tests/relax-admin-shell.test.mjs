import test from "node:test";
import assert from "node:assert/strict";
import { auditActionLabel, deviceKindLabel, recentPending } from "../app/apps/relax/review-ui.mjs";

test("dashboard queue contains only pending rows and reports the visible limit",()=>{
 const pending=[1,2,3,4,5].map(id=>({id,status:"pending"}));
 const rows=[{id:0,status:"active"},...pending,{id:6,status:"blocked"}];
 assert.deepEqual(recentPending(rows),pending.slice(0,4));
 assert.deepEqual(recentPending([]),[]);
});
test("device and audit labels are friendly without hiding unexpected audit actions",()=>{
 assert.equal(deviceKindLabel("phone"),"Điện thoại");
 assert.equal(deviceKindLabel("n/a"),"Không xác định");
 assert.equal(auditActionLabel("account-grant"),"Cấp quyền / gia hạn");
 assert.equal(auditActionLabel("future-action"),"future-action");
});

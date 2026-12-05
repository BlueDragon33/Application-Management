import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { compassPolicySource, compassDirectionOptions, compassPromptDraft } from "../app/blueprint-compass-core.mjs";
const base = {repository:"BlueDragon33/Application-Management",head:"b".repeat(40),request:1,mode:"FINISH_PRODUCT",requirements:"",terminalResult:""};
test("published 1.5 source and six modes retain primary order", () => {
  assert.equal(compassPolicySource.revision,"6898ec66688452a68213c8be092dcaa130557018");
  assert.equal(compassPolicySource.version,"1.5.0");
  assert.deepEqual(compassDirectionOptions.map(x=>x.id),["ONE_ROUND","TWO_ROUNDS","FINISH_PRODUCT","ONE_STEP","ONE_PACKAGE","UNTIL_REQUIRED_GATE"]);
  assert.ok(compassDirectionOptions.every(x=>compassPromptDraft({...base,mode:x.id})));
});
test("prompt distinguishes source and authority, with visible default requirements", () => {
  const draft=compassPromptDraft(base);
  assert.match(draft.text,/Published policy source: 1\.5\.0/);
  assert.match(draft.text,/Verify live ACTIVE Constitution/);
  assert.match(draft.text,/no automatic publish\/merge/);
  assert.match(draft.text,/Tiếp tục phạm vi sản phẩm đã duyệt/);
});
test("every supported context change invalidates prior review identity", () => {
  const first=compassPromptDraft(base);
  for(const delta of [{repository:"BlueDragon33/BOIECH_AI"},{head:"c".repeat(40)},{request:2},{mode:"ONE_ROUND"},{requirements:"Sửa lỗi thật"},{terminalResult:"PENDING"}]) assert.notEqual(compassPromptDraft({...base,...delta}).key,first.key);
  assert.notEqual(compassPromptDraft({...base,requirements:"Hòa".normalize("NFD")}).key,compassPromptDraft({...base,requirements:"Hòa".normalize("NFC")}).key);
});
test("invalid or absent source, mode and oversized context fail closed", () => {
  for(const delta of [{head:null},{head:"main"},{repository:"other/repo"},{mode:"UNKNOWN"},{request:-1},{requirements:"x".repeat(2001)},{terminalResult:"x".repeat(2001)}]) assert.equal(compassPromptDraft({...base,...delta}),null);
});
test("custom context is raw and nonblank replaces default", () => {
  const raw="  Ho\u0300a nhập Nga  ";
  const draft=compassPromptDraft({...base,requirements:raw,terminalResult:"đã báo cáo"});
  assert.ok(draft.text.includes(raw)); assert.ok(!draft.text.includes("Tiếp tục phạm vi sản phẩm đã duyệt"));
  assert.match(draft.text,/Previous result \(reported, not verified\)/);
});
test("existing panel requires explicit generation and review, clears on refresh and inputs", () => {
  const ui=fs.readFileSync(new URL("../app/tools/blueprint-compass/blueprint-compass.tsx",import.meta.url),"utf8");
  assert.ok(ui.includes('useState<CompassDirection>("FINISH_PRODUCT")'));
  assert.ok(ui.includes("compassReviewedPrompt(currentDraft, generated, editedPrompt, reviewedPrompt)"));
  assert.ok(ui.includes('setReviewedPrompt(null); setGenerated(currentDraft); setEditedPrompt(currentDraft?.text ?? "")'));
  assert.ok(ui.includes("disabled={!promptReviewed}"));
  assert.ok(ui.includes("invalidatePrompt(); setRequirements(event.target.value)"));
  assert.ok(ui.includes("invalidatePrompt(); setTerminalResult(event.target.value)"));
  assert.ok(ui.includes("const refresh = () => { invalidatePrompt()"));
  assert.ok(ui.includes('if (id !== selected) { invalidatePrompt(); setRequirements(""); setTerminalResult(""); }'));
  assert.ok(!ui.includes("FINISH_PRODUCT is proposed"));
});

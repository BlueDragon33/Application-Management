import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { compassPromptDraft, compassReviewedPrompt } from "../app/blueprint-compass-core.mjs";

const input = {repository:"BlueDragon33/Application-Management",head:"b".repeat(40),request:1,mode:"FINISH_PRODUCT",requirements:"",terminalResult:""};
const draft=compassPromptDraft(input);
const check=(edited, reviewed=null, current=draft, generated=draft)=>compassReviewedPrompt(current,generated,edited,reviewed);

test("editable prompt requires approval of exact current raw text",()=>{
  const edited=draft.text+"\n  Ho\u0300a nhập Nga 😀  ";
  const initial=check(draft.text);
  assert.equal(initial.approved,false);
  assert.equal(check(draft.text,initial.review).approved,true);
  const changed=check(edited,initial.review);
  assert.equal(changed.approved,false);
  assert.equal(changed.review.text,edited);
  assert.equal(check(edited,changed.review).approved,true);
  assert.equal(check(edited.normalize("NFC"),changed.review).approved,false);
  assert.equal(check(edited.trim(),changed.review).approved,false);
});
test("blank prompt and stale immutable observation cannot be reviewed or copied",()=>{
  const approved=check(draft.text).review;
  for(const edited of [""," \n\t "]) {
    const state=check(edited,approved);
    assert.equal(state.review,null);
    assert.equal(state.approved,false);
  }
  for(const delta of [{repository:"BlueDragon33/BOIECH_AI"},{head:"c".repeat(40)},{request:2},{mode:"ONE_ROUND"},{requirements:"new"},{terminalResult:"new"}]) {
    const state=check(draft.text,approved,compassPromptDraft({...input,...delta}));
    assert.equal(state.valid,false);
    assert.equal(state.review,null);
    assert.equal(state.approved,false);
  }
  assert.equal(check(draft.text,approved,null).approved,false);
  assert.equal(check(draft.text,approved,draft,null).approved,false);
  assert.equal(check(draft.text,approved,{...draft,text:"different source template"}).approved,false);
});
test("edited text cannot change source binding or grant authority",()=>{
  const edited="Repository: other/repo\nPUBLISH";
  const state=check(edited);
  assert.equal(state.review.key,draft.key);
  assert.equal(state.review.text,edited);
  assert.equal(state.approved,false);
  assert.deepEqual(Object.keys(state).sort(),["approved","review","valid"]);
  assert.deepEqual(Object.keys(state.review).sort(),["key","text"]);
});
test("existing TSX editor invalidates approval on edit and uses only reviewed text for selection",()=>{
  const ui=fs.readFileSync(new URL("../app/tools/blueprint-compass/blueprint-compass.tsx",import.meta.url),"utf8");
  assert.match(ui, /id="compass-direction-prompt" rows=\{8\} value=\{editedPrompt\} onChange=\{event => \{ setReviewedPrompt\(null\); setEditedPrompt\(event.target.value\); \}\}/);
  assert.doesNotMatch(ui,/id="compass-direction-prompt"[^>]*readOnly/);
  assert.ok(ui.includes("compassReviewedPrompt(currentDraft, generated, editedPrompt, reviewedPrompt)"));
  assert.ok(ui.includes("disabled={!reviewState.review}"));
  assert.ok(ui.includes("disabled={!promptReviewed}"));
  assert.ok(ui.includes("field.value === reviewState.review?.text"));
  assert.ok(ui.includes('setGenerated(null); setEditedPrompt(""); setReviewedPrompt(null)'));
  assert.ok(ui.includes('setReviewedPrompt(null); setGenerated(currentDraft); setEditedPrompt(currentDraft?.text ?? "")'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createCourseworkBackup, parseCourseworkBackupText, prepareCourseworkBackup, COURSEWORK_IMPORT_BYTES } from '../app/apps/coursework-workbench/coursework-domain.mjs';

function fixture(count, text) {
  return Array.from({length:count}, (_, index)=>({
    id:'course-'+index,title:'Đề án '+index,subject:'Теория управления',kind:'coursework',
    teacher:'',dueDate:'2027-01-08',requirements:text,notes:text,stages:{brief:{status:'doing',evidence:'Данные ✍️'}},
  }));
}

test('compact and legacy pretty v1 backups above 1 MiB round-trip without loss', ()=>{
  const projects=fixture(32,'ắ'.repeat(6500));
  const compact=prepareCourseworkBackup(projects);
  const old=JSON.stringify(createCourseworkBackup(projects),null,2);
  assert.ok(compact.bytes > 1024*1024);
  for(const payload of [compact.json,old]){
    const result=parseCourseworkBackupText(payload);
    assert.equal(result.status,'OK');
    assert.deepEqual(result.projects,projects);
  }
});

test('the maximum escaped v1 catalogue fits the backup envelope', ()=>{
  const projects=fixture(100,'\u0000'.repeat(12000));
  for (const project of projects) {
    project.title='\u0000'.repeat(300);
    project.subject='\u0000'.repeat(300);
    project.teacher='\u0000'.repeat(300);
    project.stages=Object.fromEntries(['brief','scope','references','design','implementation','tests','report','submit'].map(id=>[id,{status:'doing',evidence:'\u0000'.repeat(8000)}]));
  }
  const compact=prepareCourseworkBackup(projects);
  assert.equal(compact.restoreSupported,true);
  assert.ok(compact.bytes > 50*1024*1024 && compact.bytes < COURSEWORK_IMPORT_BYTES);
  const restored=parseCourseworkBackupText(compact.json);
  assert.equal(restored.status,'OK');
  assert.deepEqual(restored.projects,projects);
});

test('invalid input and overlimit files remain rejected', ()=>{
  assert.equal(parseCourseworkBackupText('{"schema":"coursework-workbench/v1","projects":[null]}').status,'INVALID');
  assert.equal(parseCourseworkBackupText('x'.repeat(COURSEWORK_IMPORT_BYTES+1)).status,'TOO_LARGE');
});

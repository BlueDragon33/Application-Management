// Derived source-side transfer adapter from RDM legacy-time-migration.mjs blob 7d0bb307261b845bf4637a6e8367b0bb717b8093.
// Pinned ID/shape inventory only; no learner data, study text, network calls or scheduler.
const {timeLessons,calendarGroups,adaptiveTasks}={"timeLessons":[{"id":"asking","examples":[{"id":"what-time"},{"id":"lesson-start"},{"id":"time-left"}]},{"id":"hours","examples":[{"id":"one"},{"id":"two"},{"id":"five"}]},{"id":"minutes","examples":[{"id":"quarter-past"},{"id":"half-past"},{"id":"quarter-to"}]},{"id":"plans","examples":[{"id":"start-nine"},{"id":"meet-half"},{"id":"train"}]}],"calendarGroups":[{"forms":[{"id":"day-before-1"}]},{"forms":[{"id":"yesterday-1"}]},{"forms":[{"id":"today-1"}]},{"forms":[{"id":"tomorrow-1"}]},{"forms":[{"id":"day-after-1"}]},{"forms":[{"id":"now-1"}]},{"forms":[{"id":"early-1"}]},{"forms":[{"id":"late-1"}]},{"forms":[{"id":"morning-1"},{"id":"morning-2"}]},{"forms":[{"id":"daytime-1"},{"id":"daytime-2"}]},{"forms":[{"id":"evening-1"},{"id":"evening-2"}]},{"forms":[{"id":"night-1"},{"id":"night-2"}]},{"forms":[{"id":"monday-1"},{"id":"monday-2"}]},{"forms":[{"id":"tuesday-1"},{"id":"tuesday-2"}]},{"forms":[{"id":"wednesday-1"},{"id":"wednesday-2"}]},{"forms":[{"id":"thursday-1"},{"id":"thursday-2"}]},{"forms":[{"id":"friday-1"},{"id":"friday-2"}]},{"forms":[{"id":"saturday-1"},{"id":"saturday-2"}]},{"forms":[{"id":"sunday-1"},{"id":"sunday-2"}]},{"forms":[{"id":"spring-1"},{"id":"spring-2"}]},{"forms":[{"id":"summer-1"},{"id":"summer-2"}]},{"forms":[{"id":"autumn-1"},{"id":"autumn-2"}]},{"forms":[{"id":"winter-1"},{"id":"winter-2"}]},{"forms":[{"id":"jan-1"},{"id":"jan-2"}]},{"forms":[{"id":"feb-1"},{"id":"feb-2"}]},{"forms":[{"id":"mar-1"},{"id":"mar-2"}]},{"forms":[{"id":"apr-1"},{"id":"apr-2"}]},{"forms":[{"id":"may-1"},{"id":"may-2"}]},{"forms":[{"id":"jun-1"},{"id":"jun-2"}]},{"forms":[{"id":"jul-1"},{"id":"jul-2"}]},{"forms":[{"id":"aug-1"},{"id":"aug-2"}]},{"forms":[{"id":"sep-1"},{"id":"sep-2"}]},{"forms":[{"id":"oct-1"},{"id":"oct-2"}]},{"forms":[{"id":"nov-1"},{"id":"nov-2"}]},{"forms":[{"id":"dec-1"},{"id":"dec-2"}]}],"adaptiveTasks":[{"id":"adaptive-meet-foundation","skill":"context","options":[null,null,null],"correct":1,"stage":"foundation"},{"id":"adaptive-meet-first","skill":"context","options":[null,null,null],"correct":0,"stage":"dialogue"},{"id":"adaptive-meet-follow","skill":"context","options":[null,null,null],"correct":0,"stage":"followup"},{"id":"adaptive-exam-foundation","skill":"context","options":[null,null,null],"correct":1,"stage":"foundation"},{"id":"adaptive-exam-first","skill":"context","options":[null,null,null],"correct":0,"stage":"dialogue"},{"id":"adaptive-exam-follow","skill":"context","options":[null,null,null],"correct":1,"stage":"followup"},{"id":"adaptive-routine-foundation","skill":"context","options":[null,null,null],"correct":1,"stage":"foundation"},{"id":"adaptive-routine-first","skill":"context","options":[null,null,null],"correct":0,"stage":"dialogue"},{"id":"adaptive-routine-follow","skill":"context","options":[null,null,null],"correct":2,"stage":"followup"},{"id":"adaptive-clock-foundation","skill":"context","options":[null,null,null],"correct":0,"stage":"foundation"},{"id":"adaptive-clock-first","skill":"context","options":[null,null,null],"correct":0,"stage":"dialogue"},{"id":"adaptive-clock-follow","skill":"context","options":[null,null,null],"correct":0,"stage":"followup"},{"id":"adaptive-sound-hard-soft-0","skill":"sound","options":[null,null],"correct":0,"stage":"sound"},{"id":"adaptive-sound-hard-soft-1","skill":"sound","options":[null,null],"correct":1,"stage":"sound"},{"id":"adaptive-sound-final-soft-0","skill":"sound","options":[null,null],"correct":0,"stage":"sound"},{"id":"adaptive-sound-final-soft-1","skill":"sound","options":[null,null],"correct":1,"stage":"sound"},{"id":"adaptive-sound-vowels-0","skill":"sound","options":[null,null],"correct":0,"stage":"sound"},{"id":"adaptive-sound-vowels-1","skill":"sound","options":[null,null],"correct":1,"stage":"sound"},{"id":"adaptive-sound-voicing-0","skill":"sound","options":[null,null],"correct":0,"stage":"sound"},{"id":"adaptive-sound-voicing-1","skill":"sound","options":[null,null],"correct":1,"stage":"sound"}]};
// Source schema contract, not an assertion that the learner's old runtime was at this revision.
export const LEGACY_KIND='RUSSIAN_TIME_TRAINER_HISTORY_V1';
export const LEGACY_CONTRACT='dc0389e2466db6dc37661dec814c265e92d8d2d2';
export const MAX_LEGACY_BYTES=256000;
const skills=['listening','understanding','speaking','reading','spelling'];
const targets=[...calendarGroups.flatMap(g=>g.forms.flatMap(f=>skills.map(skill=>({id:f.id,skill})))),...adaptiveTasks.map(t=>({id:t.id,skill:t.skill}))];
const keys=['en-ru','ru-en'].flatMap(dir=>timeLessons.flatMap(l=>l.examples.map(e=>dir+'/'+e.id)));
const isObject=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const only=(v,names)=>isObject(v)&&Object.keys(v).every(k=>names.includes(k));
const int=(v,min,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
function fail(){throw Error('INVALID_LEGACY_HISTORY')}
function normalizeEntry(entry,task){
 if(!only(entry,['stage','due','attempts','evidence'])||!int(entry.stage,0,5)||!int(entry.due,0)||!int(entry.attempts,1))fail();
 const result={stage:entry.stage,due:entry.due,attempts:entry.attempts};
 if(!task){if(entry.evidence!==undefined)fail();return result}
 const e=entry.evidence;
 if(!only(e,['choice','correct','wrongAttempts','lastWrongChoice','audioSource','selfRecall'])||!int(e.choice,0,task.options.length-1)||e.correct!==(e.choice===task.correct)||!int(e.wrongAttempts,0,entry.attempts))fail();
 if(e.wrongAttempts===0?e.lastWrongChoice!==undefined:!int(e.lastWrongChoice,0,task.options.length-1)||e.lastWrongChoice===task.correct)fail();
 if(task.skill==='sound'?!['recording','prepared','device'].includes(e.audioSource):e.audioSource!==undefined)fail();
 if(e.selfRecall!==undefined&&(!['dialogue','followup'].includes(task.stage)||typeof e.selfRecall!=='boolean'))fail();
 result.evidence={choice:e.choice,correct:e.correct,wrongAttempts:e.wrongAttempts,...(e.lastWrongChoice!==undefined?{lastWrongChoice:e.lastWrongChoice}:{}),...(e.audioSource!==undefined?{audioSource:e.audioSource}:{}),...(e.selfRecall!==undefined?{selfRecall:e.selfRecall}:{})};
 return result;
}
// Optional historical UI state from the old authenticated Time Trainer; never active settings.
function normalizeCalendarHistory(value){
 if(!only(value,['completedDays','formId','settings'])||!Array.isArray(value.completedDays)||value.completedDays.length>14||new Set(value.completedDays).size!==value.completedDays.length||value.completedDays.some(d=>!int(d,0,13)))fail();
 if(value.formId!==null&&!calendarGroups.some(g=>g.forms.some(f=>f.id===value.formId)))fail();
 const s=value.settings;
 if(s!==null&&(!only(s,['rate','repeats','pause'])||![0.5,0.75,1].includes(s.rate)||![1,3,5,'continuous'].includes(s.repeats)||![2,3,4,5].includes(s.pause)))fail();
 return {completedDays:[...value.completedDays].sort((a,b)=>a-b),formId:value.formId,settings:s===null?null:{rate:s.rate,repeats:s.repeats,pause:s.pause}};
}
export function normalizeLegacyTime(packet){
 if(!only(packet,['kind','sourceContract','lessonId','attempted','solved','memory','calendarHistory'])||packet.kind!==LEGACY_KIND||packet.sourceContract!==LEGACY_CONTRACT||!(packet.lessonId===null||timeLessons.some(l=>l.id===packet.lessonId)))fail();
 for(const arr of [packet.attempted,packet.solved])if(!Array.isArray(arr)||arr.length>keys.length||new Set(arr).size!==arr.length||arr.some(k=>!keys.includes(k)))fail();
 if(packet.solved.some(k=>!packet.attempted.includes(k))||!Array.isArray(packet.memory)||packet.memory.length>targets.length)fail();
 const entries=new Map();
 for(const m of packet.memory){
  if(!only(m,['id','skill','entry'])||!targets.some(t=>t.id===m.id&&t.skill===m.skill))fail();
  const key=m.id+':'+m.skill;if(entries.has(key))fail();
  entries.set(key,normalizeEntry(m.entry,adaptiveTasks.find(t=>t.id===m.id)));
 }
 const result={kind:LEGACY_KIND,sourceContract:LEGACY_CONTRACT,lessonId:packet.lessonId,attempted:keys.filter(k=>packet.attempted.includes(k)),solved:keys.filter(k=>packet.solved.includes(k)),memory:targets.filter(t=>entries.has(t.id+':'+t.skill)).map(t=>({...t,entry:entries.get(t.id+':'+t.skill)}))};
 if(packet.calendarHistory!==undefined)result.calendarHistory=normalizeCalendarHistory(packet.calendarHistory);
 if(JSON.stringify(result).length>MAX_LEGACY_BYTES)fail();
 return result;
}
// Explicit source-origin export helper. Reads only the authenticated user's known
// trainer keys, never enumerates storage, never exports account IDs or credentials.
export function createLegacyTimePacket(storage,prefix){
 if(!/^application-management:russian-time-trainer:v1:[^:]{1,512}:$/.test(prefix))fail();
 const get=k=>storage.getItem(prefix+k);
 const flag=k=>{const v=get(k);if(v!==null&&v!=='1')fail();return v==='1'};
 const lessonId=get('lesson'),attempted=[],solved=[],memory=[];
 for(const k of keys){const a=flag('attempted:'+k),s=flag('solved:'+k);if(a||s)attempted.push(k);if(s)solved.push(k)}
 for(const t of targets){const raw=get('memory:v1:'+t.id+':'+t.skill);if(raw!==null){if(typeof raw!=='string'||raw.length>4096)fail();memory.push({...t,entry:JSON.parse(raw)})}}
 const completedDays=[];for(let day=0;day<14;day++)if(flag('calendar:days:v1:'+day))completedDays.push(day);
 const formId=get('calendar:form:v1'),rawSettings=get('calendar:settings:v1');
 if(rawSettings!==null&&(typeof rawSettings!=='string'||rawSettings.length>1024))fail();
 const settings=rawSettings===null?null:JSON.parse(rawSettings);
 const calendarHistory=completedDays.length||formId!==null||rawSettings!==null?normalizeCalendarHistory({completedDays,formId,settings}):undefined;
 return normalizeLegacyTime({kind:LEGACY_KIND,sourceContract:LEGACY_CONTRACT,lessonId,attempted,solved,memory,...(calendarHistory===undefined?{}:{calendarHistory})});
}
export function validLegacyTime(packet){try{normalizeLegacyTime(packet);return true}catch{return false}}
// An immutable historical archive inside existing backup/state; no second active scheduler.
// Legacy skill stage is not comparable to generic card repetition, and lastSeenAt is absent.
export function planLegacyTimeImport(existing,packet){
 const next=normalizeLegacyTime(packet);
 if(existing!==undefined){const old=normalizeLegacyTime(existing);const {calendarHistory:oldCalendar,...oldBase}=old,{calendarHistory:newCalendar,...newBase}=next;if(JSON.stringify(oldBase)!==JSON.stringify(newBase)||oldCalendar!==undefined&&newCalendar!==undefined&&JSON.stringify(oldCalendar)!==JSON.stringify(newCalendar))throw Error('LEGACY_HISTORY_CONFLICT');if(oldCalendar===undefined&&newCalendar!==undefined)return {history:next,changed:true};return {history:old,changed:false}}
 return {history:next,changed:true};
}

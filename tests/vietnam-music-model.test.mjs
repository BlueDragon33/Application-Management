import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";

const text=readFileSync(new URL("../app/tools/vietnam-music/presentation-model.ts",import.meta.url),"utf8");
const {outputText}=ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const modelUrl="data:text/javascript;base64,"+Buffer.from(outputText).toString("base64");
const {lineAt,normalizeTiming,orderedIds,readProgram,readTimings,starterProgram,readPlayOrder}=await import(modelUrl);
const librarySource=readFileSync(new URL("../app/tools/vietnam-music/library-model.ts",import.meta.url),"utf8").replace('"./presentation-model"',JSON.stringify(modelUrl));
const libraryCode=ts.transpileModule(librarySource,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {libraryCatalog,migrateLibrary,moveTrack,readLibrary,visibleTracks}=await import("data:text/javascript;base64,"+Buffer.from(libraryCode).toString("base64"));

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


test("starter catalog lists all eight without containing any private lyrics",async()=>{
 const model=await import("data:text/javascript;base64,"+Buffer.from(outputText).toString("base64"));
 const p=model.starterProgram();
 assert.deepEqual(p.map(s=>s.id),orderedIds);
 assert.equal(p.reduce((n,x)=>n+x.lines.length,0),0);
 assert.equal(p[7].compilation,true);
});

test("D1 stores only a validated programme and reads only the authorized account partition",async()=>{
 const {DatabaseSync}=await import("node:sqlite");
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE control_accounts(email TEXT PRIMARY KEY, role TEXT, status TEXT); INSERT INTO control_accounts VALUES('owner@example.invalid','owner','active'),('viewer@example.invalid','viewer','active');");
 db.exec(readFileSync(new URL("../drizzle/0020_vietnam_music_programs.sql",import.meta.url),"utf8"));
 // Node 22.13 treats SQLite's ?NNN tokens as named. D1 bind remains positional.
 const adapter={prepare(sql){return {bind(...args){
   const stmt=db.prepare(sql);
   const bindings=Object.fromEntries(args.map((value,i)=>["?"+(i+1),value]));
   return {first:async()=>stmt.get(bindings)??null,run:async()=>stmt.run(bindings)};
 }};}};
 const modelUrl="data:text/javascript;base64,"+Buffer.from(outputText).toString("base64");
 const source=readFileSync(new URL("../app/tools/vietnam-music/program-d1.ts",import.meta.url),"utf8").replace('"./presentation-model"',JSON.stringify(modelUrl));
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const {loadCloudProgram,saveCloudProgram}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
 const data=process.env.PROGRAM?JSON.parse(readFileSync(process.env.PROGRAM,"utf8")):fixture();
 assert.equal(await loadCloudProgram(adapter,"owner@example.invalid"),undefined);
 assert.equal(await saveCloudProgram(adapter,"viewer@example.invalid",JSON.stringify(data)),false);
 assert.equal(await saveCloudProgram(adapter,"owner@example.invalid",JSON.stringify(data)),true);
 assert.equal(await saveCloudProgram(adapter,"owner@example.invalid","{}"),false);
 assert.equal(await loadCloudProgram(adapter,"viewer@example.invalid"),undefined);
 assert.deepEqual(await loadCloudProgram(adapter,"OWNER@example.invalid"),readProgram(data));
 db.exec("UPDATE control_accounts SET status='inactive' WHERE role='owner'");
 assert.equal(await loadCloudProgram(adapter,"owner@example.invalid"),undefined);
 db.close();
});

test("verified lyrics use complete cues only for the exact recording and timing",async()=>{
 const model=await import("data:text/javascript;base64,"+Buffer.from(outputText).toString("base64"));
 const data=fixture();
 const id=orderedIds[2];
 const starts=Array.from({length:40},(_,i)=>26+i*5);
 data[2].cue={videoId:id,duration:320,starts};
 const cue=model.readProgram(data)[2].cue;
 assert.equal(model.cueLineAt(undefined,320,61),-1);
 assert.equal(model.cueLineAt(cue,319.8,25.9),-1);
 assert.equal(model.cueLineAt(cue,319.8,26),0);
 assert.equal(model.cueLineAt(cue,319.8,35),1);
 assert.equal(model.cueLineAt(cue,300,35),-1);
 data[2].cue.videoId=orderedIds[3];
 assert.equal(model.readProgram(data)[2].cue,undefined);
 data[2].cue={videoId:id,duration:320,starts:[26,31]};
 assert.equal(model.readProgram(data)[2].cue,undefined);
});

test("existing 8-track packs keep their keys and route the Vietnamese entry to one exact YouTube video",()=>{
  const old=fixture().map((s,i)=>({...s,videoId:"untrusted",media:i<2?"old.mp4":undefined}));
  const songs=readProgram(old);
  assert.equal(songs[0].id,"local-ru");
  assert.equal(songs[0].media,"01-ho-chi-minh-russian.mp4");
  assert.equal(songs[1].id,"local-vi");
  assert.equal(songs[1].videoId,"ycPd3nJW1nc");
  assert.equal(songs[1].media,undefined);
  assert.equal(songs[2].id,"INQ20VdF9uQ");
  assert.equal(songs[2].videoId,"INQ20VdF9uQ");
  assert.equal(songs.flatMap(s=>s.lines).length,156);
  assert.equal(starterProgram()[1].videoId,songs[1].videoId);
});
test("playlist defaults Russian then Vietnamese and restores a complete legacy order",()=>{
 const original=[0,1,2,3,4,5,6,7];
 assert.deepEqual(readPlayOrder(null),original);
 assert.deepEqual(readPlayOrder([0,1,1,3,4,5,6,7]),original);
 const changed=[0,1,3,2,4,5,6,7];
 assert.deepEqual(readPlayOrder(JSON.parse(JSON.stringify(changed))),changed);
});

test("timed lyrics disappear in instrumental gaps and at the last cue end",async()=>{
 const model=await import("data:text/javascript;base64,"+Buffer.from(outputText).toString("base64"));
 const data=fixture(), id=orderedIds[2];
 const starts=Array.from({length:40},(_,i)=>26+i*5),ends=starts.map(x=>x+3);
 data[2].cue={videoId:id,duration:320,starts,ends};
 const cue=model.readProgram(data)[2].cue;
 assert.equal(model.cueLineAt(cue,320,26),0);
 assert.equal(model.cueLineAt(cue,320,29),-1);
 assert.equal(model.cueLineAt(cue,320,31),1);
 assert.equal(model.cueLineAt(cue,320,224),-1);
 data[2].cue.ends[0]=32;
 assert.equal(model.readProgram(data)[2].cue,undefined);
});

test("automatic lyrics prefer exact recording cues and otherwise run a labeled estimate",async()=>{
 const model=await import("data:text/javascript;base64,"+Buffer.from(outputText).toString("base64"));
 const lines=[{vi:"Câu ngắn",ru:"x",en:"x"},{vi:"Một câu thứ hai dài hơn rất nhiều",ru:"x",en:"x"}];
 const config=normalizeTiming({intro:10},2);
 assert.deepEqual(model.automaticCaption(config,lines,undefined,52,16),{index:0,source:"estimated"});
 assert.deepEqual(model.automaticCaption(config,lines,undefined,52,47),{index:1,source:"estimated"});
 assert.deepEqual(model.automaticCaption(config,lines,undefined,52,52),{index:-1,source:"estimated"});
 const cue={videoId:"INQ20VdF9uQ",duration:52,starts:[20,40],ends:[25,45]};
 assert.deepEqual(model.automaticCaption(config,lines,cue,52,22),{index:0,source:"verified"});
 assert.deepEqual(model.automaticCaption(config,lines,cue,52,29),{index:-1,source:"verified"});
 assert.deepEqual(model.automaticCaption(config,lines,cue,58,50),{index:1,source:"estimated"});
});

test("owner opening timestamps are tied to the exact recording and never follow a reordered playlist",async()=>{
 const model=await import("data:text/javascript;base64,"+Buffer.from(outputText).toString("base64"));
 const {videoOpeningSeconds,automaticCaption}=model;
 const ids=["INQ20VdF9uQ","Fak4b2xRkRc","RaoiaQ4vwk4","zVrysQeeETM","gItJ-yL0Hvs"];
 const openings=[32,23,31,86,0];
 const lines=Array.from({length:8},()=>({vi:"Lời thử",ru:"x",en:"x"}));
 const stale=normalizeTiming({intro:10,offset:-30,marks:{0:7,1:11,2:15}},8);
 for(const [i,id] of ids.entries()){
   const first=openings[i];
   assert.equal(videoOpeningSeconds(id),first);
   assert.equal(automaticCaption(stale,lines,undefined,320,first-.05,id).index,-1);
   assert.deepEqual(automaticCaption(stale,lines,undefined,320,first,id),{index:0,source:"estimated"});
   assert.ok(automaticCaption(stale,lines,undefined,320,280,id).index>0);
 }
 assert.equal(videoOpeningSeconds("ycPd3nJW1nc"),undefined);
 assert.equal(automaticCaption(normalizeTiming(null,8),lines,undefined,320,15,undefined).index,0);
});

test("four Golden Cinema groups preserve the original order and migrate legacy topics",()=>{
 const base=[7,0,6,1,5,4,3,2];
 const links=[{videoId:"abcdefghijk",title:"Culture",topic:"culture"},{videoId:"ABCDEFGHIJK",title:"Travel",topic:"travel"}];
 const library=migrateLibrary(links,base);
 const restored=readLibrary(JSON.parse(JSON.stringify(library)));
 assert.deepEqual(restored,library);
 const catalog=libraryCatalog(readProgram(fixture()),restored);
 assert.deepEqual(visibleTracks(restored,catalog,"all"),[...base.map(i=>orderedIds[i]),"saved:abcdefghijk","saved:ABCDEFGHIJK"]);
 assert.deepEqual(visibleTracks(restored,catalog,"ho-chi-minh"),[orderedIds[0],orderedIds[1]]);
 assert.deepEqual(visibleTracks(restored,catalog,"vietnam"),[orderedIds[3],orderedIds[2]]);
 assert.deepEqual(visibleTracks(restored,catalog,"peace"),[orderedIds[5],orderedIds[4]]);
 assert.deepEqual(visibleTracks(restored,catalog,"finale"),[orderedIds[7],orderedIds[6]]);
 assert.deepEqual(visibleTracks(restored,catalog,"culture"),["saved:abcdefghijk"]);
 assert.deepEqual(visibleTracks(restored,catalog,"travel"),["saved:ABCDEFGHIJK"]);
 assert.equal([...catalog.values()].flatMap(song=>song.lines).length,156);
});

test("library backup sanitizes references, keeps stable track ids, and hides without deleting media metadata",()=>{
 const library=migrateLibrary([],readPlayOrder(null));
 const builtInId=orderedIds[2];
 const topic="topic:a76c39e5-2a80-42ad-a8d2-8d75c62e47e9";
 const deviceId="device:d86c39e5-2a80-42ad-a8d2-8d75c62e47e9";
 const note={id:"f86c39e5-2a80-42ad-a8d2-8d75c62e47e9",track:builtInId,time:32,text:"Watch",vocabulary:false};
 library.topics.push({id:topic,title:"Chương trình mới"});
 library.videos.push({id:deviceId,title:"Video MP4",topic},{id:"saved:abcdefghijk",title:"Invalid",videoId:"abcdefghijk",topic:"missing"});
 library.changes[builtInId]={title:"Renamed",topic,hidden:true};
 library.notes.push(note,{...note,track:"missing"},{...note,id:"invalid"});
 library.order.push(deviceId,deviceId,"missing");
 const restored=readLibrary(library);
 const catalog=libraryCatalog(readProgram(fixture()),restored);
 assert.equal(catalog.get(builtInId).videoId,builtInId);
 assert.equal(catalog.get(builtInId).title,"Renamed");
 assert.deepEqual(visibleTracks(restored,catalog,topic),[deviceId]);
 assert.deepEqual(restored.notes,[note]);
 assert.deepEqual(restored.order,[...orderedIds,deviceId]);
 assert.equal(catalog.get(deviceId).media,"Video MP4");
 assert.deepEqual(moveTrack(restored.order,[orderedIds[0],orderedIds[1]],orderedIds[0],1).slice(0,3),[orderedIds[1],orderedIds[0],orderedIds[2]]);
 assert.throws(()=>readLibrary({...restored,version:2}),/Invalid library backup/);
});

test("saved links accept only exact YouTube hosts and valid ids; saved data is sanitized",async()=>{
 const model=await import("data:text/javascript;base64,"+Buffer.from(outputText).toString("base64"));
 for(const url of ["https://youtu.be/abcdefghijk","https://www.youtube.com/watch?v=abcdefghijk&t=3","https://m.youtube.com/shorts/abcdefghijk"])assert.equal(model.youtubeId(url),"abcdefghijk");
 for(const url of ["https://youtube.com.evil.example/watch?v=abcdefghijk","http://youtu.be/abcdefghijk","https://youtu.be/short","javascript:alert(1)","https://evil@youtu.be/abcdefghijk","https://www.youtube.com/playlist?list=abc"])assert.equal(model.youtubeId(url),undefined);
 const good={videoId:"abcdefghijk",title:"  My link  ",topic:"culture"};
 assert.deepEqual(model.readSavedVideos([good,good,{...good,topic:"bad"},{...good,videoId:orderedIds[2]},{...good,videoId:"ycPd3nJW1nc"}]),[{...good,title:"My link"}]);
 assert.deepEqual(model.readSavedVideos(null),[]);
});

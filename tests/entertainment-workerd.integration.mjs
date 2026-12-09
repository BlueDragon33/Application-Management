import {Miniflare} from "miniflare";
import ts from "typescript";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=(p)=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const out=(p)=>ts.transpileModule(read(p),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const modules=[
 {type:"ESModule",path:"worker.mjs",contents:`import {accountLibrary} from "./db.mjs";
 export default {async fetch(r){const {email,change}=await r.json();return Response.json(await accountLibrary(email,change))}};`},
 {type:"ESModule",path:"db.mjs",contents:out("app/tools/vietnam-music/entertainment-d1.ts").replace('"./entertainment-model"','"./model.mjs"')},
 {type:"ESModule",path:"model.mjs",contents:out("app/tools/vietnam-music/entertainment-model.ts")},
];
const mf=new Miniflare({modules,compatibilityDate:"2026-01-30",d1Databases:{DB:"ent-fixture"}});
try{
 const db=await mf.getD1Database("DB");
 const schema=["CREATE TABLE control_accounts(email TEXT PRIMARY KEY,role TEXT,status TEXT)",
 "INSERT INTO control_accounts VALUES('a@example.org','owner','active'),('b@example.org','owner','active'),('c@example.org','viewer','active')",
 read("drizzle/0020_vietnam_music_programs.sql").trim(),
 read("drizzle/0021_entertainment_libraries.sql").trim(),
 "INSERT INTO vietnam_music_programs(owner_email, program_json) VALUES('a@example.org','legacy')"];
 await db.batch(schema.map(sql=>db.prepare(sql)));
 const call=async (email,change)=>(await mf.dispatchFetch("http://test.invalid/",{method:"POST",body:JSON.stringify({email,change})})).json();
 const a="a@example.org",b="b@example.org",c="c@example.org";
 const one={type:"save",url:"https://youtu.be/ycPd3nJW1nc",name:"Bài A",group:"russian"};
 const two={type:"save",url:"https://example.com/film",name:"Phim B",group:"film"};
 for(const r of await Promise.all([call(a,one),call(a,two)]))assert.ok(r.data,JSON.stringify(r));
 const current=await call(a);
 assert.equal(Object.keys(current.data.entries).length,2);
 assert.equal(Object.keys((await call(b)).data.entries).length,0);
 assert.match((await call(c,one)).error,/Owner/);
 assert.equal((await db.prepare("SELECT program_json FROM vietnam_music_programs").first()).program_json,"legacy");
 await db.prepare("UPDATE control_accounts SET status='inactive' WHERE email=?").bind(a).run();
 assert.match((await call(a,one)).error,/Owner/);
 console.log("PASS Workerd local D1: concurrent saves retained, Owner isolation/revocation, old music unchanged.");
} finally {await mf.dispose();}

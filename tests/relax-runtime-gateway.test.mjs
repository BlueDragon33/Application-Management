import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import ts from "typescript";
import {forwardRelaxRuntime,isRelaxRuntimePath} from "../worker/relax-runtime.mjs";

test("actual Production identity rejects spoofed headers and old session after logout; forwards only verified identity",async()=>{
 const folder=mkdtempSync(join(tmpdir(),"relax-auth-"));const sql=new DatabaseSync(":memory:");
 try{
  for(const name of ["google-oauth","totp","production-auth"]){
   const source=readFileSync(new URL("../worker/"+name+".ts",import.meta.url),"utf8");
   const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replaceAll('"./google-oauth"','"./google-oauth.mjs"').replaceAll('"./totp"','"./totp.mjs"');
   writeFileSync(join(folder,name+".mjs"),js);
  }
  const auth=await import(pathToFileURL(join(folder,"production-auth.mjs")).href);
  for (const migration of ["0004_production_accounts", "0013_totp_step_up"]) {
   sql.exec(readFileSync(new URL("../drizzle/"+migration+".sql",import.meta.url),"utf8"));
  }
  sql.exec("INSERT INTO control_accounts(email,display_name,password_salt,password_hash,must_change_password,status) VALUES('verified@example.org','Verified','fixture-salt','fixture-hash',0,'active')");
  const token="test-session-secret-123456789012345678901234567890";const hash=createHash("sha256").update(token).digest("base64url"),now=Math.floor(Date.now()/1000);
  sql.prepare("INSERT INTO control_sessions(session_id_hash,email,expires_at,created_at,last_seen_at,auth_method,step_up_at) VALUES(?,?,?,?,?,?,?)").run(hash,"verified@example.org",now+600,now,now,"password",null);
  const db={prepare:statement=>({bind(...args){const bind=/\?\d/.test(statement)?[Object.fromEntries(args.map((v,i)=>[String(i+1),v]))]:args;return {first:async()=>sql.prepare(statement).get(...bind)??null,run:async()=>sql.prepare(statement).run(...bind)}}})};
  const env={DB:db};
  const spoof={"oai-authenticated-user-id":"forged","oai-authenticated-user-email":"attacker@example.org","x-device-id":"fake"};
  const request=(cookie)=>new Request("https://am.example/api/apps/relax/runtime/library",{headers:{...spoof,...(cookie?{cookie}:{})}});
  assert.equal(await auth.productionIdentity(request(),env),null);
  const current=request("__Host-am_prod_session="+token+"; __Host-rx_session="+"x".repeat(43));
  const identity=await auth.productionIdentity(current,env);assert.equal(identity.email,"verified@example.org");assert.equal(identity.sessionHash,hash);
  let calls=0;
  const service={request(input){calls++;assert.equal(input.user.userId,"production:verified@example.org");assert.equal(input.user.email,"verified@example.org");assert.equal(input.managementSession,hash);assert.equal(input.sessionCookie,"x".repeat(43));assert(!JSON.stringify(input).includes(token));return Response.json({ok:true})}};
  assert.equal((await forwardRelaxRuntime(current,{identity,service})).status,200);
  const logout=new Request("https://am.example/__logout",{method:"POST",headers:{origin:"https://am.example",cookie:"__Host-am_prod_session="+token}});
  await auth.handleProductionLogout(logout,env);
  assert.equal(await auth.productionIdentity(current,env),null);
  assert.equal((await forwardRelaxRuntime(current,{identity:null,service})).status,401);assert.equal(calls,1);
 }finally{sql.close();rmSync(folder,{recursive:true,force:true})}
});
test("proxy accepts only declared paths, origin and response cookie/redirect",async()=>{
 const identity={email:"account@example.org",sessionHash:"a".repeat(43)};
 let calls=0;const service={request(input){calls++;return new Response(null,{status:303,headers:{location:"/app","set-cookie":"bad=value"}})}};
 assert(isRelaxRuntimePath("/relax/runtime/app.js"));assert(!isRelaxRuntimePath("/apps/relax"));
 const app=await forwardRelaxRuntime(new Request("https://am.example/relax"),{identity,service});
 assert.equal(app.headers.get("location"),"/relax/app");assert.equal(app.headers.get("set-cookie"),null);
 assert.equal((await forwardRelaxRuntime(new Request("https://am.example/api/apps/relax/runtime/snapshot"),{identity,service})).status,404);
 assert.equal((await forwardRelaxRuntime(new Request("https://am.example/api/apps/relax/runtime/library",{method:"POST",headers:{origin:"https://foreign.example","content-type":"application/json"},body:"{}"}),{identity,service})).status,403);
 assert.equal(calls,1);
});
test("production Worker invokes Relax after verified identity, before static routing; old fallback remains",()=>{
 const source=readFileSync(new URL("../worker/index.ts",import.meta.url),"utf8");
 const gate=source.indexOf("const identity = await productionIdentity(request, env)");
 const step=source.indexOf("const stepUpResponse = await productionStepUpGate",gate);
 const proxy=source.indexOf("return forwardRelaxRuntime(request",step);
 const assets=source.indexOf("isCloudflareClientAsset(request, url)",proxy);
 assert(gate>0&&step>gate&&proxy>step&&assets>proxy);
 assert.match(source,/isRelaxRuntimePath\(url.pathname\)&&!isProduction/);
 assert(readFileSync(new URL("../app/tools/vietnam-music/page.tsx",import.meta.url),"utf8").includes("requireChatGPTUser"));
});

test("anonymous Relax path delegates only to the independent user gateway and never forwards identity claims",async()=>{
 const primaryEmail="primary@example.org";
 let calls=0;
 const service={request(input){calls++;assert.equal(input.user,null);assert.equal(input.managementSession,undefined);assert.equal(input.primaryEmail,primaryEmail);assert.equal(input.sessionCookie,"x".repeat(43));return new Response(null,{status:403})}};
 const headers={cookie:"__Host-rx_session="+"x".repeat(43),"oai-authenticated-user-email":"forged@example.org","x-device-id":"forged"};
 assert.equal((await forwardRelaxRuntime(new Request("https://am.example/api/apps/relax/runtime/library",{headers}),{identity:null,service,primaryEmail})).status,403);
 assert.equal((await forwardRelaxRuntime(new Request("https://am.example/api/apps/relax/snapshot",{headers}),{identity:null,service,primaryEmail})).status,404);
 assert.equal((await forwardRelaxRuntime(new Request("https://am.example/api/apps/relax/runtime/library",{headers}),{identity:null,service,primaryEmail:undefined})).status,401);
 assert.equal(calls,1);
});

test("Relax account-only open forwards observation, allows session cookie and rejects device challenge",async()=>{
 const identity={email:"account@example.org",sessionHash:"a".repeat(43)};
 let calls=0;
 const service={request(input){calls++;assert.equal(input.path,"/open");assert.equal(input.metadata.ua,"iPhone");assert.equal(input.metadata.ip,"192.0.2.1");assert.equal(input.user.email,identity.email);return new Response(null,{status:303,headers:{location:"/app","set-cookie":"__Host-rx_session="+"x".repeat(43)+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000"}})}};
 const r=await forwardRelaxRuntime(new Request("https://am.example/relax/open",{method:"POST",headers:{origin:"https://am.example","user-agent":"iPhone","cf-connecting-ip":"192.0.2.1","x-forwarded-for":"203.0.113.1"},body:""}),{identity,service,primaryEmail:identity.email});
 assert.equal(r.status,303);assert.equal(r.headers.get("location"),"/relax/app");assert.match(r.headers.get("set-cookie"),/Max-Age=2592000/);
 assert.equal((await forwardRelaxRuntime(new Request("https://am.example/api/apps/relax/runtime/challenge",{method:"POST",headers:{origin:"https://am.example","content-type":"application/json"},body:"{}"}),{identity,service})).status,404);assert.equal(calls,1);
});
test("Relax admin uses account role, not signed device credential",()=>{
 const route=readFileSync(new URL("../app/api/apps/relax/snapshot/route.ts",import.meta.url),"utf8");
 const auth=readFileSync(new URL("../worker/production-auth.ts",import.meta.url),"utf8");
 const client=readFileSync(new URL("../app/admin-device-client.ts",import.meta.url),"utf8").split("async function relaxAccountApi")[1];
 assert.match(route,/getChatGPTUser\(\)/);assert.match(route,/isOwnerEmail\(actor.email\)/);assert.doesNotMatch(route,/verifyControlProof/);assert.match(route,/accountVerified:true/);assert.doesNotMatch(client,/approvedSession\(/);assert.match(auth,/pathname==="\/api\/apps\/relax\/snapshot"&&text\(payload.action\)==="command"/);
});

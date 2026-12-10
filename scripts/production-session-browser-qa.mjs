import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:https";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright";
import { build } from "vite";
import { loadTs } from "../tests/helpers/load-ts.mjs";

// Real Chromium + actual Worker auth entry and React activity component.
// Only Google IdP, app content and D1 binding are local fixture ports.
// Never use a real account, production origin, remote D1, or external network.
const sha = execFileSync("git", ["rev-parse","HEAD"], {encoding:"utf8"}).trim();
assert.equal(sha, process.env.AM_SESSION_QA_SHA ?? sha);
for (const name of [".dev.vars",".env",".env.local"]) assert.ok(!existsSync(name), "isolated checkout only");
const tmp = mkdtempSync(join(tmpdir(),"am-session-qa-"));
const source = mkdtempSync(join(process.cwd(),".session-qa-"));
const db = new DatabaseSync(":memory:");
const day = 86400;
const start = Math.floor(Date.now()/1000);
let now = start;
let server, context, origin, loseResponse = false, renewCount = 0;
const pass = name => console.log("BROWSER_PASS " + name);
class FixtureDate extends Date { static now() { return now*1000; } }
const ctx = { waitUntil() {}, passThroughOnException() {} };
const email = "session-fixture@example.test";
const fixtureProfile = {provider:"google",subject:"fixture-only",email,emailVerified:true,displayName:"Session fixture",picture:null};
const sessionCookie = "__Host-am_prod_session";
function statement(sql, values) {
  const stmt = db.prepare(sql);
  const params = Object.fromEntries(values.map((value,i)=>["?"+(i+1),value]));
  return {first:async()=>stmt.get(params)??null,run:async()=>({meta:{changes:stmt.run(params).changes}})};
}
const current = () => db.prepare("SELECT * FROM control_sessions ORDER BY created_at DESC LIMIT 1").get();
async function openContext() {
  const c = await chromium.launchPersistentContext(join(tmp,"profile"), {
    channel:"chrome", headless:true, ignoreHTTPSErrors:true, serviceWorkers:"block",
  });
  await c.route("**/*",route=>new URL(route.request().url()).origin===origin ? route.continue() : route.abort());
  return c;
}
async function cookie() {
  const item = (await context.cookies(origin)).find(c=>c.name===sessionCookie);
  assert.ok(item,"real browser session cookie exists");
  assert.ok(item.httpOnly && item.secure);
  assert.equal(item.sameSite,"Lax");
  assert.equal(item.path,"/");
  return item;
}
async function ready(page) {
  await page.waitForFunction(()=>window.__fixtureReady === true);
}
async function clickRenew(page) {
  await ready(page);
  const response = page.waitForResponse(r=>r.url()===origin+"/__account/session-renew" && r.request().method()==="POST");
  await page.locator("#activity").click();
  assert.equal((await response).status(),204);
}
async function reload(page) {
  assert.equal((await page.reload()).status(),200);
  await ready(page);
}
try {
  for (const p of ["0004_production_accounts","0012_google_auth_identities","0013_totp_step_up"]) {
    db.exec(readFileSync("drizzle/"+p+".sql","utf8"));
  }
  writeFileSync(join(source,"entry.mjs"), `import {createElement,useEffect} from "react";
import {createRoot} from "react-dom/client";
import SessionActivity from "../app/session-activity.tsx";
function Fixture(){useEffect(()=>{window.__fixtureReady=true},[]);return createElement(SessionActivity);}
createRoot(document.getElementById("root")).render(createElement(Fixture));`);
  const result = await build({configFile:false,root:source,logLevel:"error",define:{"process.env.NODE_ENV":JSON.stringify("production")},
    build:{write:false,minify:false,lib:{entry:join(source,"entry.mjs"),name:"SessionFixture",formats:["iife"]}}});
  const outputs = Array.isArray(result)?result:[result];
  const bundle = outputs.flatMap(x=>x.output).find(x=>x.type==="chunk"&&x.isEntry)?.code;
  assert.ok(bundle,"actual React activity component bundled");
  const oauth = loadTs("worker/google-oauth.ts");
  const unused = () => { throw Error("unrelated fixture port must not run"); };
  const worker = loadTs("worker/index.ts", {
    "./google-oauth":{...oauth,resolveGoogleOAuthCallback:async()=>fixtureProfile},
    "./visa-intake-public":{publicVisaIntakePage:unused},
    "./blueprint-sso":{authorizeBlueprintSso:unused,exchangeBlueprintSso:unused},
    "./sso-gateway":{authorizeManagedSso:unused,exchangeManagedSso:unused},
    "vinext/server/app-router-entry":{__esModule:true,default:{fetch:async()=>new Response(
      '<!doctype html><html><body><button id="activity">Activity</button><form method="post" action="/__logout"><button id="logout">Logout</button></form><div id="root"></div><script src="/fixture.js"></script></body></html>',
      {headers:{"content-type":"text/html"}})}},
  },{Date:FixtureDate}).default;
  const env = {
    APPLICATION_MANAGEMENT_DEPLOYMENT_CHANNEL:"cloudflare-production",
    CONTROL_OWNER_EMAILS:email,
    DB:{prepare(sql){return {bind:(...values)=>statement(sql,values),...statement(sql,[])}}},
    ASSETS:{fetch:async req=>new URL(req.url).pathname==="/fixture.js" ? new Response(bundle,{headers:{"content-type":"text/javascript"}}):new Response("Not Found",{status:404})},
  };
  execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=127.0.0.1","-keyout",join(tmp,"key.pem"),"-out",join(tmp,"cert.pem")],{stdio:"ignore"});
  server=createServer({key:readFileSync(join(tmp,"key.pem")),cert:readFileSync(join(tmp,"cert.pem"))},async(req,res)=>{
    try{
      const body=[]; for await(const part of req) body.push(part);
      const url=origin+req.url;
      const response=await worker.fetch(new Request(url,{method:req.method,headers:req.headers,
        ...(body.length?{body:Buffer.concat(body)}:{})}),env,ctx);
      if(req.url==="/__account/session-renew"){
        renewCount++;
        if(loseResponse){loseResponse=false;res.writeHead(503,{"cache-control":"no-store"});res.end("Fixture response unavailable");return;}
      }
      const headers=Object.fromEntries(response.headers);
      const cookies=response.headers.getSetCookie();
      if(cookies.length) headers["set-cookie"]=cookies;
      res.writeHead(response.status,headers);res.end(Buffer.from(await response.arrayBuffer()));
    }catch{res.writeHead(500);res.end("Fixture request failed");}
  });
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve)});
  origin="https://127.0.0.1:"+server.address().port;
  context=await openContext();
  console.log("QA_SCOPE=LOCAL_HTTPS_CHROMIUM_FIXTURE HEAD="+sha+" BROWSER="+context.browser()?.version());
  let page=context.pages()[0]??await context.newPage();
  const login=async()=>{assert.equal((await page.goto(origin+"/__auth/google/callback")).status(),200);await ready(page);};
  await login();
  const initialCookie=await cookie();
  assert.equal(current().expires_at,start+30*day);
  assert.ok(Math.abs(initialCookie.expires-Date.now()/1000-30*day)<15);
  assert.equal(await page.evaluate(()=>document.cookie.includes("__Host-am_prod_session")),false);
  pass("callback issues persistent 30-day HttpOnly Secure cookie and D1 row (fixture Google profile)");
  db.prepare("UPDATE control_sessions SET step_up_at=?").run(start);
  now=start+day;
  const count=renewCount;
  await page.evaluate(()=>window.dispatchEvent(new PointerEvent("pointerdown")));
  await page.waitForTimeout(200);
  assert.equal(renewCount,count);
  await clickRenew(page);
  assert.equal(current().expires_at,start+31*day);
  assert.equal(current().step_up_at,start);
  assert.equal((await cookie()).value,initialCookie.value);
  pass("trusted input renews same session, untrusted event does not, MFA unchanged");
  now=start+2*day;
  await reload(page);
  const oldCookie=await cookie();
  const endpoint=origin+"/__account/session-renew";
  await page.route(endpoint,route=>route.abort("internetdisconnected"),{times:1});
  const failed=page.waitForEvent("requestfailed",r=>r.url()===endpoint);
  await page.locator("#activity").click();await failed;
  assert.equal(current().expires_at,start+31*day);
  assert.equal(new URL(page.url()).pathname,"/");
  assert.equal((await cookie()).expires,oldCookie.expires);
  pass("actual browser network failure before renewal preserves current session");
  await reload(page);
  loseResponse=true;
  const unavailable=page.waitForResponse(r=>r.url()===endpoint && r.request().method()==="POST");
  await page.locator("#activity").click();assert.equal((await unavailable).status(),503);
  assert.equal(current().expires_at,start+32*day);
  assert.equal(new URL(page.url()).pathname,"/");
  assert.equal((await cookie()).expires,oldCookie.expires);
  await reload(page);
  await clickRenew(page);
  assert.equal(current().expires_at,start+32*day);
  assert.equal((await cookie()).value,initialCookie.value);
  pass("post-commit 503 withholds cookie; retry recovers cookie without new row");
  await context.close();context=await openContext();page=context.pages()[0]??await context.newPage();
  assert.equal((await page.goto(origin+"/")).status(),200);await ready(page);
  assert.equal((await cookie()).value,initialCookie.value);
  pass("close browser, reopen same isolated profile, F5 retains session");
  const cookieHeader=sessionCookie+"="+(await cookie()).value;
  const denied=await worker.fetch(new Request(origin+"/__account/session-renew",{method:"POST",
    headers:{cookie:cookieHeader,origin:"https://other.invalid","x-am-session-activity":"1"}}),env,ctx);
  assert.equal(denied.status,405);assert.equal(current().expires_at,start+32*day);
  pass("cross-origin renewal rejected by actual Worker");
  for(const [offset,expected] of [[29,59],[58,88],[87,90]]){
    now=start+offset*day;await reload(page);await clickRenew(page);
    assert.equal(current().expires_at,start+expected*day);
  }
  assert.ok(Math.abs((await cookie()).expires-Date.now()/1000-3*day)<15);
  assert.equal(current().step_up_at,start);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM control_sessions").get().n,1);
  now=start+90*day;
  await page.goto(origin+"/");assert.equal(new URL(page.url()).pathname,"/__login");
  assert.equal(current(),undefined);
  pass("absolute day-90 expiry enforced in Worker and bounded browser cookie");
  await login();
  await page.locator("form").evaluate(form=>form.requestSubmit());
  await page.waitForURL(origin+"/__login");
  assert.equal(current(),undefined);
  assert.equal((await context.cookies(origin)).some(c=>c.name===sessionCookie),false);
  pass("logout removes D1 row and clears browser cookie");
  await login();
  db.exec("DELETE FROM control_sessions");
  await page.goto(origin+"/");
  assert.equal(new URL(page.url()).pathname,"/__login");
  pass("revoked session cannot access Worker or renew");
  console.log("SESSION_BROWSER_RESULT=PASS_SCOPED_FIXTURE_ONLY");
}finally{
  await context?.close();
  if(server) await new Promise(resolve=>server.close(resolve));
  db.close();rmSync(source,{recursive:true,force:true});rmSync(tmp,{recursive:true,force:true});
}

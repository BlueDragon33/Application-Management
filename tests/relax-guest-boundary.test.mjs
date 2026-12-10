import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {relaxGuestReturn} from "../worker/relax-guest-boundary.mjs";
const source=readFileSync(new URL("../worker/google-oauth.ts",import.meta.url),"utf8");
const mod=await import("data:text/javascript;base64,"+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString("base64"));
const base="https://am.example",env={GOOGLE_OAUTH_CLIENT_ID:"fixture",GOOGLE_OAUTH_CLIENT_SECRET:"fixture"};
test("Google guest uses the registered callback and identity only; AM login keeps separate cookies",async()=>{
 const login=mod.handleGoogleOAuthStart(new Request(base+"/relax/google"),env,"relax");
 const normal=mod.handleGoogleOAuthStart(new Request(base+"/__auth/google"),env);
 const u=new URL(login.headers.get("location"));
 const state=u.searchParams.get("state");
 assert.match(state,/^rx\./);
 assert.equal(u.searchParams.get("redirect_uri"),base+"/__auth/google/callback");
 assert.equal(u.searchParams.get("scope"),"openid email");
 assert.match(login.headers.get("set-cookie"),/__Host-rx_google_state/);
 assert.doesNotMatch(login.headers.get("set-cookie"),/__Host-am_google_state/);
 assert.match(normal.headers.get("set-cookie"),/__Host-am_google_state/);
 const cookie=login.headers.getSetCookie().map(x=>x.split(";")[0]).join("; ");
 const req=new Request(base+"/__auth/google/callback?code=mock&state="+state,{headers:{cookie}});
 await assert.rejects(mod.resolveGoogleOAuthCallback(req,env),/google_oauth_purpose/);
 const fakeReq=new Request(base+"/__auth/google/callback?code=mock&state=rx.wrong",{headers:{cookie}});
 await assert.rejects(mod.resolveGoogleOAuthCallback(fakeReq,env,"relax"),/google_oauth_state/);
});
test("guest response redirects only inside Relax and can never set an AM session",()=>{
 const response=new Response(null,{status:303,headers:{location:"/relax/app","set-cookie":"__Host-am_prod_session=wrong"}});
 const safe=relaxGuestReturn(response,[]);
 assert.equal(safe.headers.get("location"),"/relax?status=unavailable");
 assert.equal(safe.headers.get("set-cookie"),null);
 assert.equal(relaxGuestReturn(new Response(null,{status:303,headers:{location:"https://another.example"}}),[]).headers.get("location"),"/relax?status=unavailable");
});

test("checked Google callback sends a verified identity only to private Relax and leaves AM cookie untouched",async()=>{
 const boundary=readFileSync(new URL("../worker/relax-guest-boundary.mjs",import.meta.url),"utf8");
 const guestSource=readFileSync(new URL("../worker/relax-guest-google.ts",import.meta.url),"utf8");
 const encoded=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
 const module=await import(encoded(ts.transpileModule(guestSource.replace('"./google-oauth"',JSON.stringify(encoded(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText))).replace('"./relax-guest-boundary.mjs"',JSON.stringify(encoded(boundary))),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText));
 const pair=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
 const jwk={...await crypto.subtle.exportKey("jwk",pair.publicKey),kid:"fixture-key"};
 const b64=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
 const realFetch=globalThis.fetch;
 let profileCount=0;
 const web={...env,RELAX_GOOGLE_GUEST_ENABLED:"true",CONTROL_OWNER_EMAILS:"owner@example.test",RELAX_RUNTIME_GATEWAY:{async googleLogin({profile,reservedEmails}){
  profileCount++;assert.equal(profile.subject,"fixture-sub");assert.equal(profile.email,"visitor@example.test");assert.deepEqual(reservedEmails,["owner@example.test"]);
  return new Response(null,{status:303,headers:{location:"/relax?status=pending"}});
 }}};
 const page=module.relaxGuestEntry(new Request(base+"/relax"),web);
 assert.match(await page.text(),/Tiếp tục với Google/);
 assert.equal(module.relaxGuestEntry(new Request(base+"/relax"),{...web,RELAX_GOOGLE_GUEST_ENABLED:"false"}),null);
 const start=module.startRelaxGoogle(new Request(base+"/relax/google"),web);
 const location=new URL(start.headers.get("location"));
 const cookies=start.headers.getSetCookie().map(x=>x.split(";")[0]).join("; ");
 const now=Math.floor(Date.now()/1000);
 const signed=async (nonce)=>{const data=b64({alg:"RS256",kid:jwk.kid})+"."+b64({iss:"https://accounts.google.com",aud:"fixture",sub:"fixture-sub",email:"visitor@example.test",email_verified:true,iat:now,exp:now+300,nonce});return data+"."+Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",pair.privateKey,new TextEncoder().encode(data))).toString("base64url");};
 let token=await signed("wrong-nonce");
 globalThis.fetch=async (url,options)=>{
  if(String(url)==="https://oauth2.googleapis.com/token"){assert.equal(options.body.get("redirect_uri"),base+"/__auth/google/callback");return Response.json({id_token:token})}
  if(String(url)==="https://www.googleapis.com/oauth2/v3/certs")return Response.json({keys:[jwk]});
  throw Error("Unexpected external request in fixture");
 };
 try{
  const req=new Request(base+"/__auth/google/callback?code=fixture&state="+location.searchParams.get("state"),{headers:{cookie:cookies}});
  assert.equal((await module.finishRelaxGoogle(req,web)).headers.get("location"),"/relax?status=unavailable");
  assert.equal(profileCount,0);
  token=await signed(location.searchParams.get("nonce"));
  const response=await module.finishRelaxGoogle(req,web);
  assert.equal(profileCount,1);assert.equal(response.headers.get("location"),"/relax?status=pending");
  assert.doesNotMatch(response.headers.get("set-cookie"),/__Host-am_/);
 }finally{globalThis.fetch=realFetch;}
});

// Derived from the supplied forward-relax-runtime.mjs; caller is the production Worker
// AM supplies verified identity and server-side primary account policy. Outside AM,
// the private Relax gateway validates its own account session; no admin route here.
const fail=(error,status)=>Response.json({error},{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const actions=new Map([["account",["/api/account",["GET","POST"]]],["session",["/api/session",["GET"]]],["logout",["/api/session/logout",["POST"]]],["youtube-search",["/api/youtube-search",["POST"]]],["library",["/api/library",["GET","POST"]]],["program",["/api/program",["GET","POST"]]]]);
const pages=new Map([["/relax",["/",["GET"]]],["/relax/",["/",["GET"]]],["/relax/register",["/register",["POST"]]],["/relax/open",["/open",["POST"]]],["/relax/app",["/app",["GET"]]],["/relax/runtime/app.js",["/runtime/app.js",["GET"]]],["/relax/runtime/app.css",["/runtime/app.css",["GET"]]],["/relax/tools/vietnam-music/landscape.webp",["/tools/vietnam-music/landscape.webp",["GET"]]],...["golden","cinema","jade","wine","ivory"].map(id=>["/relax/tools/vietnam-music/themes/"+id+".svg",["/tools/vietnam-music/themes/"+id+".svg",["GET"]]])]);
const prefix="/api/apps/relax/runtime/";
export const isRelaxRuntimePath=path=>path==="/relax"||path.startsWith("/relax/")||path.startsWith(prefix)||path==="/api/apps/relax/runtime";
async function limitedBody(req){
 const reader=req.body?.getReader();if(!reader)return "";
 const decoder=new TextDecoder("utf-8",{fatal:true});let bytes=0,text="";
 try{for(;;){const {done,value}=await reader.read();if(done)return text+decoder.decode();bytes+=value.length;if(bytes>120000){await reader.cancel();return null}text+=decoder.decode(value,{stream:true})}}
 finally{reader.releaseLock()}
}
export async function forwardRelaxRuntime(request,{identity,service,primaryEmail,legacyDb=/** @type {D1Database|null} */ (null)}){
 const url=new URL(request.url),api=url.pathname.startsWith(prefix),action=api?url.pathname.slice(prefix.length):null;
 const route=api?actions.get(action):pages.get(url.pathname);
 if(!route||!route[1].includes(request.method))return fail("ROUTE_NOT_ALLOWED",404);
 const [path]=route;
 if(request.method==="POST"&&(request.headers.get("origin")!==url.origin||(api&&request.headers.get("content-type")?.split(";",1)[0].trim().toLowerCase()!=="application/json")))return fail("ORIGIN_OR_TYPE_REQUIRED",403);
 try{
  const primary=typeof primaryEmail==="string"&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(primaryEmail.trim())?primaryEmail.trim().toLowerCase():undefined;
  if(identity&&(!identity.email||typeof identity.sessionHash!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(identity.sessionHash)))return fail("APP_MANAGEMENT_SIGN_IN_REQUIRED",401);
  if(!identity&&!primary)return fail("APP_MANAGEMENT_SIGN_IN_REQUIRED",401);
  if(!service)return fail("RELAX_NOT_CONNECTED",503);
  const values=(request.headers.get("cookie")??"").split(";").map(v=>v.trim()).filter(v=>v.startsWith("__Host-rx_session="));
  if(values.length>1)return fail("INVALID_DEVICE_SESSION",403);
  const sessionCookie=values[0]?.slice("__Host-rx_session=".length);
  const body=request.method==="POST"?(api?await limitedBody(request):"{}"):undefined;
  if(body===null)return fail("BODY_TOO_LARGE",413);
  let legacyProgram;
  if(path==="/open"&&identity&&legacyDb){
   const row=await legacyDb.prepare("SELECT program_json FROM vietnam_music_programs WHERE owner_email=?1").bind(identity.email).first();
   if(row)legacyProgram={email:identity.email,json:row.program_json};
  }
  const hint=path==="/api/session"&&request.method==="GET"?request.headers.get("x-relax-device-hint"):null;
  const response=await service.request({...(legacyProgram?{legacyProgram}:{}),path,method:request.method,user:identity?{userId:"production:"+identity.email,email:identity.email}:null,managementSession:identity?.sessionHash,primaryEmail:primary,sessionCookie,body,metadata:{...(hint==="phone"||hint==="tablet"?{deviceHint:hint}:{}),ua:(request.headers.get("user-agent")??"").slice(0,512),ip:request.headers.get("cf-connecting-ip")??null}});
  const headers=new Headers({"cache-control":"private, no-store","x-content-type-options":"nosniff"});
  for(const name of ["content-type","content-security-policy","referrer-policy"]){const value=response.headers.get(name);if(value)headers.set(name,value)}
  const cookie=response.headers.get("set-cookie");
  if(cookie&&(path==="/open"||action==="logout")&&/^__Host-rx_session=(?:[A-Za-z0-9_-]{43})?; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=\d{1,7}$/.test(cookie))headers.set("set-cookie",cookie);
  if(response.status===303){const to=response.headers.get("location");if(to!=="/"&&to!=="/app")return fail("INVALID_REDIRECT",502);headers.set("location",to==="/" ? "/relax" : "/relax/app")}
  else if(response.status>=300&&response.status<400)return fail("INVALID_REDIRECT",502);
  return new Response(response.body,{status:response.status,headers});
 }catch{return fail("RELAX_NOT_CONNECTED",503)}
}

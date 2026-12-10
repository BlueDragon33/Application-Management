import {handleGoogleOAuthStart, resolveGoogleOAuthCallback, clearGoogleOAuthCookies, googleOAuthConfigured, type GoogleOAuthEnv, type GoogleOAuthProfile} from "./google-oauth";
import {relaxGuestReturn, relaxGuestNotice} from "./relax-guest-boundary.mjs";
type GuestEnv=GoogleOAuthEnv&{RELAX_GOOGLE_GUEST_ENABLED?:string;CONTROL_OWNER_EMAILS?:string;RELAX_RUNTIME_GATEWAY?:{googleLogin?(input:{profile:GoogleOAuthProfile;reservedEmails:string[];metadata:{ua:string;ip:string|null}}):Promise<Response>}};
export const guestGoogleStartPath="/relax/google";
export function isRelaxGoogleCallback(request:Request){
 const state=new URL(request.url).searchParams.get("state");
 return typeof state==="string"&&state.startsWith("rx.");
}
function guestEnabled(env:GuestEnv){
 return env.RELAX_GOOGLE_GUEST_ENABLED==="true"&&googleOAuthConfigured(env)&&Boolean(env.RELAX_RUNTIME_GATEWAY?.googleLogin);
}
export function relaxGuestEntry(request:Request,env:GuestEnv){
 if(!guestEnabled(env)||request.method!=="GET")return null;
 const url=new URL(request.url);
 if(url.pathname!=="/relax"&&url.pathname!=="/relax/")return null;
 const msg=relaxGuestNotice(url.searchParams.get("status"));
 return new Response('<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Relax · Đăng nhập và đăng ký</title><style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:radial-gradient(ellipse at top,#2b2554,#10182b 75%);color:#f4f0ff;font:16px system-ui}.card{width:min(440px,calc(100% - 48px));box-sizing:border-box;padding:28px;border:1px solid #6d6098;border-radius:20px;background:#1a2037}h1{font-size:2rem;margin:10px 0}p{line-height:1.55}.button{display:block;text-align:center;padding:13px;border-radius:10px;background:#f4edff;color:#2c1e49;text-decoration:none;font-weight:700;margin:16px 0}.note{font-size:.87rem;color:#cfc8e3}.status{border-left:3px solid #bf9df5;padding-left:12px}</style><main class="card"><small>PHIM · NHẠC · THƯ VIỆN CÁ NHÂN</small><h1>Relax</h1><p>Đăng nhập hoặc đăng ký tài khoản Relax.</p>'+(msg?'<p role="status" class="status">'+msg+'</p>':'')+'<a class="button" href="/relax/google">Tiếp tục với Google</a><p class="note">Lần đầu dùng Google sẽ tạo yêu cầu chờ duyệt. Bạn không cần tài khoản App-Management. Relax không đọc hộp thư Gmail.</p></main></html>',{headers:{"content-type":"text/html; charset=utf-8","cache-control":"private, no-store","content-security-policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'","referrer-policy":"no-referrer","x-content-type-options":"nosniff"}});
}
export function startRelaxGoogle(request:Request,env:GuestEnv){
 if(!guestEnabled(env))return new Response("Not Found",{status:404,headers:{"cache-control":"no-store"}});
 return handleGoogleOAuthStart(request,env,"relax");
}
export async function finishRelaxGoogle(request:Request,env:GuestEnv){
 const clear=clearGoogleOAuthCookies("relax");
 try{
  if(!guestEnabled(env))return relaxGuestReturn(null,clear);
  const profile=await resolveGoogleOAuthCallback(request,env,"relax");
  const reservedEmails=env.CONTROL_OWNER_EMAILS?.split(",").map(x=>x.trim().toLowerCase()).filter(Boolean)??[];
  if(!reservedEmails.length)return relaxGuestReturn(null,clear);
  const response=await env.RELAX_RUNTIME_GATEWAY!.googleLogin!({profile,reservedEmails,metadata:{ua:(request.headers.get("user-agent")??"").slice(0,512),ip:request.headers.get("cf-connecting-ip")}});
  return relaxGuestReturn(response,clear);
 }catch{return relaxGuestReturn(null,clear)}
}

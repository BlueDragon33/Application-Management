import {controlErrorResponse,isOwnerEmail} from "../../../../control-device.server";
import {applicationAuthMode,getChatGPTUser} from "../../../../chatgpt-auth";

export const dynamic="force-dynamic";
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export async function POST(request:Request){
 try{
  if(request.headers.get("origin")!==new URL(request.url).origin)return reply({error:"Yêu cầu khác nguồn."},403);
  const payload=await request.json() as Record<string,unknown>;
  if(await applicationAuthMode()!=="cloudflare-production")return reply({error:"Cần phiên tài khoản Production."},403);
  const actor=await getChatGPTUser();
  if(!actor||!await isOwnerEmail(actor.email))return reply({error:"Cần tài khoản Owner."},403);
  if(payload.action!=="snapshot"&&payload.action!=="command")return reply({error:"Thao tác chưa được hỗ trợ."},400);
  const {env}=await import("cloudflare:workers");
  const service=(env as unknown as {RELAX_CONTROL?:{snapshot():Promise<unknown>;command(actor:unknown,input:unknown):Promise<unknown>}}).RELAX_CONTROL;
  if(!service)return reply({error:"Chưa cấu hình kết nối Relax.",code:"RELAX_NOT_CONNECTED"},503);
  if(payload.action==="command"){
   const input=payload.command;
   if(!input||typeof input!=="object"||Array.isArray(input))return reply({error:"Lệnh không hợp lệ."},400);
   const v=input as Record<string,unknown>;
   if(!["account-grant","account-block"].includes(String(v.action)))return reply({error:"Chỉ quản lý tài khoản. Thiết bị chỉ quan sát."},400);
   const result=await service.command({email:actor.email,owner:true,accountVerified:true},{action:v.action,target:v.target,expectedRevision:v.expectedRevision,expiresAt:v.expiresAt});
   if(!result||typeof result!=="object"||!("ok" in result))return reply({error:"Chưa xác nhận được kết quả. Hãy làm mới dữ liệu."},502);
   if(result.ok!==true)return reply({error:"Lệnh chưa được xác nhận hoặc dữ liệu đã thay đổi. Hãy làm mới trước khi thử lại.",code:"code" in result?result.code:"COMMAND_FAILED"},409);
   return reply(result);
  }
  const data=await service.snapshot();
  if(!data||typeof data!=="object"||!("contract" in data)||data.contract!=="relax-control.v1")return reply({error:"Contract Relax chưa được xác minh."},502);
  return reply(data);
 }catch(error){return controlErrorResponse(error)}
}

import {controlErrorResponse,verifyControlProof} from "../../../../control-device.server";

export const dynamic="force-dynamic";
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export async function POST(request:Request){
 try{
  if(request.headers.get("origin")!==new URL(request.url).origin)return reply({error:"Yêu cầu khác nguồn."},403);
  const payload=await request.json() as Record<string,unknown>;
  const actor=await verifyControlProof(payload);
  if(!actor.owner||actor.status!=="approved")return reply({error:"Cần Owner và thiết bị quản trị được cấp quyền."},403);
  if(payload.action!=="snapshot")return reply({error:"Thao tác chưa được hỗ trợ."},400);
  const {env}=await import("cloudflare:workers");
  const service=(env as unknown as {RELAX_CONTROL?:{snapshot():Promise<unknown>}}).RELAX_CONTROL;
  if(!service)return reply({error:"Chưa cấu hình kết nối Relax.",code:"RELAX_NOT_CONNECTED"},503);
  const data=await service.snapshot();
  if(!data||typeof data!=="object"||!("contract" in data)||data.contract!=="relax-control.v1")return reply({error:"Contract Relax chưa được xác minh."},502);
  return reply(data);
 }catch(error){return controlErrorResponse(error)}
}

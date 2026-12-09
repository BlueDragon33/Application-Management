import { changeLibrary, emptyLibrary, type Change, type Library } from "./entertainment-model";

type Statement = {bind(...values:(string|number)[]):{first<T>():Promise<T|null>;run():Promise<{meta?:{changes?:number};changes?:number|bigint}>}};
type Db = {prepare(sql:string):Statement};
type Row = {revision:number;library_json:string};
const active="EXISTS (SELECT 1 FROM control_accounts WHERE email=?1 AND role='owner' AND status='active')";
async function database(){
  const {env}=await import("cloudflare:workers");
  return (env as unknown as {DB?:Db}).DB;
}
const bytes=(text:string)=>new TextEncoder().encode(text).length;
const parse=(row:Row|null):Library=>{
  if(!row)return emptyLibrary();
  if(bytes(row.library_json)>160000)throw Error("Không đọc được thư viện.");
  const data=JSON.parse(row.library_json) as Library;
  if(!data.entries||Array.isArray(data.entries)||!Array.isArray(data.custom)||!Array.isArray(data.favorites))throw Error("Không đọc được thư viện.");
  return data;
};
class OwnerRequired extends Error {}
async function read(db:Db,key:string){
  const authorized=await db.prepare("SELECT "+active+" AS allowed").bind(key).first<{allowed:number}>();
  if(!authorized?.allowed)throw new OwnerRequired("Thư viện chỉ dành cho tài khoản Owner đang hoạt động.");
  return db.prepare("SELECT revision,library_json FROM entertainment_libraries WHERE owner_email=?1 AND "+active).bind(key).first<Row>();
}
export type LibraryReply={data:Library}|{error:string};
export async function accountLibrary(email:string,input?:Change):Promise<LibraryReply>{
 try {
  const db=await database();
  if(!db) return {error:"Chưa có kho thư viện trên tài khoản."};
  const key=email.trim().toLowerCase();
  if(!key)return {error:"Cần đăng nhập App-Management."};
  for(let i=0;i<4;i++){
   const row=await read(db,key), previous=parse(row);
   if(!input)return {data:previous};
   let data:Library;
   try{data=changeLibrary(previous,input);}catch(e){return {error:e instanceof Error?e.message:"Không hợp lệ."};}
   const value=JSON.stringify(data);
   if(bytes(value)>160000)return {error:"Thư viện đã chạm giới hạn lưu trữ."};
   const run=row
    ? await db.prepare("UPDATE entertainment_libraries SET library_json=?2,revision=revision+1 WHERE owner_email=?1 AND revision=?3 AND "+active).bind(key,value,row.revision).run()
    : await db.prepare("INSERT OR IGNORE INTO entertainment_libraries(owner_email, library_json) SELECT ?1,?2 WHERE "+active).bind(key,value).run();
   if(Number(run.meta?.changes??run.changes??0)===1)return {data};
  }
  return {error:"Thiết bị khác vừa cập nhật. Bấm lưu lại."};
 } catch (error) {return {error:error instanceof OwnerRequired?error.message:"Chưa đọc hoặc lưu được thư viện trên tài khoản. Dữ liệu cũ không bị thay đổi."};}
}

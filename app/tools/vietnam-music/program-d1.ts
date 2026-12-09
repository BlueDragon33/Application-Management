import { readProgram, type Song } from "./presentation-model";

type Statement = {
  bind(...values:string[]): {first<T>():Promise<T|null>;run():Promise<{meta?:{changes?:number};changes?:number|bigint}>};
};

export type ProgramDb = {prepare(sql:string):Statement};

export async function cloudProgramDb():Promise<ProgramDb|undefined> {
  const env = await import("cloudflare:workers").then(
    ({env})=>env as unknown as {DB?:ProgramDb},
    ()=>({DB:undefined}),
  );
  return env.DB;
}

const owner=(email:string)=>email.trim().toLowerCase();
const validSize=(json:string)=>new TextEncoder().encode(json).length<=100_000;
const ownerActive="EXISTS (SELECT 1 FROM control_accounts WHERE email=?1 AND role='owner' AND status='active')";

export async function loadCloudProgram(db:ProgramDb|undefined,email:string):Promise<Song[]|undefined> {
  if(!db||!email)return;
  try {
    const row=await db.prepare("SELECT program_json FROM vietnam_music_programs WHERE owner_email=?1 AND "+ownerActive).bind(owner(email)).first<{program_json:string}>();
    if(row&&validSize(row.program_json))return readProgram(JSON.parse(row.program_json));
  } catch { /* Missing migration or invalid data leaves the starter catalog usable. */ }
}

export async function saveCloudProgram(db:ProgramDb|undefined,email:string,json:string):Promise<boolean> {
  if(!db||!email||typeof json!=="string"||!validSize(json))return false;
  try {
    const sanitized=JSON.stringify(readProgram(JSON.parse(json)));
    const write=await db.prepare("INSERT INTO vietnam_music_programs (owner_email,program_json) SELECT ?1,?2 WHERE "+ownerActive+" ON CONFLICT(owner_email) DO UPDATE SET program_json=excluded.program_json,updated_at=CURRENT_TIMESTAMP").bind(owner(email),sanitized).run();
    return Number(write.meta?.changes??write.changes??0)===1;
  } catch { return false; }
}

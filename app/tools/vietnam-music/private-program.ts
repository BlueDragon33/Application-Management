import { readProgram, type Song } from "./presentation-model";

export async function readPrivateProgram(email: string, env: Record<string, unknown>): Promise<Song[] | undefined> {
  const owner = typeof env.VNM_PROGRAM_OWNER === "string" ? env.VNM_PROGRAM_OWNER.trim().toLowerCase() : "";
  if (!owner || email.trim().toLowerCase() !== owner) return;
  const parts = [1,2,3,4].map(i=>env["VNM_PROGRAM_"+i]);
  const encoded = parts.map(p=>typeof p==="string"?p:"").join("");
  if (!encoded || encoded.length > 16000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return;
  try {
    const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
    const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
    const decoder=new TextDecoder("utf-8",{fatal:true});
    let size=0, json="";
    try {
      for (;;) {
        const {value,done}=await reader.read();
        if (done) break;
        size+=value.byteLength;
        if(size>256_000){await reader.cancel();return;}
        json+=decoder.decode(value,{stream:true});
      }
    } finally {reader.releaseLock();}
    return readProgram(JSON.parse(json+decoder.decode()));
  } catch { return; }
}

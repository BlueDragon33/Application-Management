import type { Metadata } from "next";
import { requireChatGPTUser } from "../../chatgpt-auth";
import Presentation from "./presentation";
import { readPrivateProgram } from "./private-program";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Giai điệu Việt Nam · Мелодии Вьетнама",
  description: "Trình phát nhạc Việt – Nga – Anh với lời chạy theo nhạc.",
};

export default async function MusicPresentationPage() {
  const user = await requireChatGPTUser("/tools/vietnam-music");
  const runtime = await import("cloudflare:workers").then(
    ({env})=>env as unknown as Record<string,unknown>,
    ()=>process.env as Record<string,unknown>,
  );
  const initialProgram=await readPrivateProgram(user.email,runtime);
  return <Presentation key={user.userId} storageScope={user.userId} initialProgram={initialProgram} />;
}

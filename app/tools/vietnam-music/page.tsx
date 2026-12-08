import type { Metadata } from "next";
import { requireChatGPTUser } from "../../chatgpt-auth";
import Presentation from "./presentation";
import { cloudProgramDb, loadCloudProgram } from "./program-d1";
import { storeVietnamMusicProgram } from "./program-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Giai điệu Việt Nam · Мелодии Вьетнама",
  description: "Trình phát nhạc Việt – Nga – Anh với lời chạy theo nhạc.",
};

export default async function MusicPresentationPage() {
  const user = await requireChatGPTUser("/tools/vietnam-music");
  const initialProgram=await loadCloudProgram(await cloudProgramDb(),user.email);
  return <Presentation key={user.userId} storageScope={user.userId} initialProgram={initialProgram} saveProgram={storeVietnamMusicProgram} />;
}

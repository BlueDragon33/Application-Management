import type { Metadata } from "next";
import { requireChatGPTUser } from "../../chatgpt-auth";
import Presentation from "./presentation";
import {updateEntertainment} from "./entertainment-action";
import { cloudProgramDb, loadCloudProgram } from "./program-d1";
import { storeVietnamMusicProgram } from "./program-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Giải trí",
  description: "Thư viện riêng cho phim, ca nhạc, học tập và khoảnh khắc đã lưu.",
};

export default async function MusicPresentationPage() {
  const user = await requireChatGPTUser("/tools/vietnam-music");
  const initialProgram=await loadCloudProgram(await cloudProgramDb(),user.email);
  return <Presentation key={user.userId} storageScope={user.userId} initialProgram={initialProgram} saveProgram={storeVietnamMusicProgram} entertainmentAccess={updateEntertainment} />;
}

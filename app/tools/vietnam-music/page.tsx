import type { Metadata } from "next";
import { requireChatGPTUser } from "../../chatgpt-auth";
import Presentation from "./presentation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Giai điệu Việt Nam · Мелодии Вьетнама",
  description: "Trình chiếu âm nhạc Việt – Nga – Anh từ gói chương trình lưu trên thiết bị.",
};

export default async function MusicPresentationPage() {
  const user = await requireChatGPTUser("/tools/vietnam-music");
  return <Presentation key={user.userId} storageScope={user.userId} />;
}

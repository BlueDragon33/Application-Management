import { requireChatGPTUser } from "../../chatgpt-auth";
import RdmAccountPanel from "./rdm-account-panel";

export const dynamic = "force-dynamic";
export default async function RdmAdminPage() {
  await requireChatGPTUser("/apps/rdm");
  return <RdmAccountPanel />;
}

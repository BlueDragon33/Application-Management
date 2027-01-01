import Link from 'next/link';
import { applicationAuthMode, requireChatGPTUser } from '../../chatgpt-auth';
import { genuineRdmOwnerIdentity, readRdmConfig } from '../../rdm-account-control.server';
import RdmAdmin from './rdm-admin';
export const dynamic='force-dynamic';
export default async function RdmAdminPage(){
  const user=await requireChatGPTUser('/apps/rdm');
  const mode=await applicationAuthMode();
  let env:Record<string,unknown>;try{env=(await import('cloudflare:workers')).env as unknown as Record<string,unknown>;}catch{env=process.env;}
  const enabled=Boolean(readRdmConfig(env));
  return <main style={{maxWidth:1000,margin:'auto',padding:24}}><Link href="/">← Trung tâm</Link><h1>Quản trị tài khoản RDM</h1>{enabled&&genuineRdmOwnerIdentity(user,mode)?<RdmAdmin/>:<p role="status">Chưa có cấu hình quản trị RDM đã được xác nhận hoặc phiên xác thực Production phù hợp. Chức năng quản trị đang khóa. Tài khoản học tập vẫn sử dụng đường dẫn RDM hiện tại.</p>}</main>;
}

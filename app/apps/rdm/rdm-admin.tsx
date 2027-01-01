'use client';
import { useRef, useState } from 'react';
import { AdminApiError, rdmAccountAction } from '../../admin-device-client';
import AuthenticatorStepUp from '../../authenticator-step-up';

type Row=Record<string,unknown>;
const values=(v:unknown):Row[]=>Array.isArray(v)?v:[];
const label=(v:unknown)=>typeof v==='string'||typeof v==='number'?String(v):'—';
const roles:Record<number,string>={1:'Quản trị viên · toàn quyền',2:'Biên tập / sửa chữa',3:'Báo lỗi / kiểm thử',4:'Người học · module được cấp'};
const moduleLabels:Record<string,string>={a1:'A1',a2:'A2',classroom:'Học trên trường',skills:'Bốn kỹ năng',memory:'Ghi nhớ',exam:'Thi thử',life:'Đời sống'};
const css={display:'grid',gap:12};
type GrantDraft={package:string;module:string;days:number};
const accountGrantDefault:GrantDraft={package:'manual',module:'a1',days:30};
const classGrantDefault:GrantDraft={package:'class',module:'a1',days:30};
const packageLabels:Record<string,string>={manual:'Thủ công',trial:'Dùng thử A1 (tối đa 7 ngày)',class:'Theo lớp',standard:'Standard A1 · 4 module',pro:'Pro'};
export default function RdmAdmin(){
 const [accounts,setAccounts]=useState<Row|null>(null),[sharing,setSharing]=useState<Row|null>(null);
 const [status,setStatus]=useState('Chưa đối chiếu máy chủ RDM. Chức năng cấp quyền đang khóa.');
 const [busy,setBusy]=useState(false),[invite,setInvite]=useState(''),[review,setReview]=useState<Row|null>(null),[rights,setRights]=useState(false),[audit,setAudit]=useState<Row[]>([]);
 const [account,setAccount]=useState(''),[cls,setCls]=useState(''),[tier,setTier]=useState(4),[scope,setScope]=useState('rdm.shared.a1'),[days,setDays]=useState(30),[className,setClassName]=useState(''),[inviteDays,setInviteDays]=useState(7),[targetType,setTargetType]=useState('account');
 const [accountGrant,setAccountGrant]=useState<GrantDraft>(accountGrantDefault),[classGrant,setClassGrant]=useState<GrantDraft>(classGrantDefault);
 const locked=useRef(false);
 const [mfa,setMfa]=useState<{setupRequired:boolean}|null>(null);
 const candidate=accounts?.initialOwnerCase as Row|undefined;
 const ownerCase=candidate&&typeof candidate.issuanceId==='string'&&/^[a-f0-9]{32}$/.test(candidate.issuanceId)&&typeof candidate.account_id==='string'&&/^acc_[a-f0-9]{32}$/.test(candidate.account_id)&&typeof candidate.login==='string'&&/^[a-z0-9][a-z0-9._-]{2,31}$/.test(candidate.login)&&candidate.expectedRevision===1&&typeof candidate.expiresAt==='number'&&Number.isSafeInteger(candidate.expiresAt)&&candidate.expiresAt>Date.now()?candidate:null;
 const selected=values(accounts?.accounts).find(x=>x.account_id===account),selectedClass=values(sharing?.classes).find(x=>x.class_id===cls);
 const selectedTier=values(sharing?.tiers).find(x=>x.account_id===account);
 const canAccount=!!selected&&selected.role!=='owner';
 const grant=targetType==='account'?accountGrant:classGrant;
 const setGrant=targetType==='account'?setAccountGrant:setClassGrant;
 const grantPackages=targetType==='account'?['manual','trial','standard','pro']:['class','standard','pro'];
 const grantMax=grant.package==='trial'?7:365;
 const grantValid=grantPackages.includes(grant.package)&&Number.isSafeInteger(grant.days)&&grant.days>=1&&grant.days<=grantMax&&Array.isArray(sharing?.modules)&&(grant.package==='standard'?['a1','classroom','skills','exam'].every(m=>(sharing!.modules as string[]).includes(m)):sharing.modules.includes(grant.module)&&(grant.package!=='trial'||grant.module==='a1'));
 function syncAccountEditor(a:Row,s:Row,id:string){
  const current=values(a.accounts).find(x=>x.account_id===id);
  const t=values(s.tiers).find(x=>x.account_id===id);
  setAccount(current?id:'');setTier(Number(t?.tier??4));setScope(current?.scope==='rdm.shared.a1a2'?'rdm.shared.a1a2':'rdm.shared.a1');
  if(!current||current.role==='owner')setAccountGrant(accountGrantDefault);
 }
 function receiveSnapshots(a:Row,s:Row){
  setAccounts(a);setSharing(s);syncAccountEditor(a,s,account);
  if(!values(s.classes).some(x=>x.class_id===cls)){setCls('');setClassGrant(classGrantDefault);}
 }
 async function run(task:()=>Promise<void>){
  if(locked.current||mfa)return;locked.current=true;setBusy(true);
  try {await task();}catch(error) {if(error instanceof AdminApiError&&error.data.code==='STEP_UP_REQUIRED'&&error.data.applied===false){setMfa({setupRequired:error.data.authenticatorSetupRequired===true});setStatus('Thao tác chưa được thực hiện. Xác minh phiên trước, sau đó chọn lại thao tác.');return;}setAccounts(null);setSharing(null);setReview(null);setRights(false);setInvite('');setAudit([]);setStatus('Không xác nhận được thao tác hoặc phiên đã hết hạn. Không thử lại lệnh ghi; tải lại trạng thái từ RDM.');}
  finally{locked.current=false;setBusy(false);}
 }
 async function read(){
  await run(async()=>{setReview(null);setRights(false);setInvite('');setAudit([]);const a=await rdmAccountAction({action:'list'});const s=await rdmAccountAction({action:'sharing-list'});if(a.ok!==true||s.ok!==true)throw Error();receiveSnapshots(a,s);setStatus('Đã đọc quyền từ máy chủ RDM đúng phiên bản.');});
 }
 async function mutate(command:Row){
  if(locked.current||!accounts||!sharing||!window.confirm('Xác nhận thao tác quản trị RDM đã chọn?'))return;
  await run(async()=>{setInvite('');setReview(null);setRights(false);setAudit([]);const r=await rdmAccountAction(command);if(r.ok!==true||r.verified!==true||!r.readback)throw Error();const v=r.readback as Row;if(Array.isArray(v.accounts))receiveSnapshots(v,sharing);else if(Array.isArray(v.classes))receiveSnapshots(accounts,v);else throw Error();if(typeof r.inviteUrl==='string')setInvite(r.inviteUrl);setStatus('Đã xác nhận trạng thái sau thao tác từ receiver.');});
 }
 async function finalizeInitialOwner(){
  if(!ownerCase||!sharing||locked.current||!window.confirm('Cấp quyền Owner lần đầu cho đúng tài khoản '+String(ownerCase.login)+' đã được xác nhận? Đây là thao tác một lần.'))return;
  await run(async()=>{
   if(Number(ownerCase.expiresAt)<=Date.now())throw Error();
   const fields={issuanceId:ownerCase.issuanceId,account_id:ownerCase.account_id,login:ownerCase.login,expectedRevision:ownerCase.expectedRevision};
   const binding=await rdmAccountAction({action:'initial-owner-proof-binding',...fields});
   if(binding.ok!==true||binding.issuanceId!==ownerCase.issuanceId||typeof binding.possessionProofDigest!=='string'||!/^[a-f0-9]{64}$/.test(binding.possessionProofDigest)||typeof binding.expiresAt!=='number'||binding.expiresAt<=Date.now()||binding.expiresAt>Number(ownerCase.expiresAt))throw Error();
   const r=await rdmAccountAction({action:'initial-owner',...fields,possessionProofDigest:binding.possessionProofDigest});
   if(r.ok!==true||r.verified!==true||!r.readback||!Array.isArray((r.readback as Row).accounts))throw Error();
   receiveSnapshots(r.readback as Row,sharing);setStatus('Đã xác nhận quyền Owner đầu tiên từ máy chủ RDM. Thao tác thiết lập chỉ thực hiện một lần.');
  });
 }
 async function reviewDocument(documentId:unknown){await run(async()=>{setReview(null);setRights(false);setInvite('');const r=await rdmAccountAction({action:'sharing-document-review',document_id:documentId});if(r.ok!==true||r.document_id!==documentId)throw Error();setReview(r);setStatus('Đã đọc đúng học liệu đề xuất. Chỉ duyệt sau khi kiểm tra nguồn và quyền sử dụng.');});}
 const accountCommand=(action:string)=>({action,account_id:account,expectedRevision:selected?.entitlement_revision});
 const accountName=(i:unknown)=>label(values(accounts?.accounts).find(a=>a.account_id===i)?.display_name??i);
 return <div style={css}>
  <p role="status">{status}</p><div><button disabled={busy||!!mfa} onClick={read}>Đọc / đối chiếu quyền RDM</button></div>
  {accounts&&sharing&&<fieldset disabled={busy||!!mfa} style={css}>
   <legend>Quyền tài khoản RDM</legend>
   <ul>{Object.entries(roles).map(([k,v])=><li key={k}>{k}. {v}</li>)}</ul>
   <p>Admin toàn quyền là Owner hiện hữu, không cấp cấp 1 qua thao tác phân tầng. Không chuyển quyền AM sang quyền RDM bằng nhãn giao diện.</p>
   {ownerCase&&<section style={css} aria-label="Thiết lập Owner lần đầu"><h2>Thiết lập Owner lần đầu</h2><p>Chỉ áp dụng cho tài khoản đã được xác nhận: <strong>{label(ownerCase.login)}</strong>. Hãy xác minh mật khẩu trực tiếp trên RDM, sau đó quay về đây. AM không nhận mật khẩu hay mã bí mật.</p><div><a href="https://rdm-study-v40.boiech-ai.workers.dev/owner-claim" target="_blank" rel="noopener noreferrer">Mở xác minh tài khoản trên RDM</a> <button type="button" disabled={busy} onClick={finalizeInitialOwner}>Hoàn tất cấp Owner một lần</button></div></section>}

   <section style={css}><h2>Tài khoản</h2>
    <label>Tài khoản <select value={account} onChange={e=>{syncAccountEditor(accounts,sharing,e.target.value);setAccountGrant(accountGrantDefault);}}><option value="">Chọn tài khoản</option>{values(accounts.accounts).map(a=><option key={label(a.account_id)} value={label(a.account_id)}>{label(a.display_name)} · {label(a.login)} · {label(a.state)}</option>)}</select></label>
    {selected&&<p>Quyền hiện tại: {roles[selected.role==='owner'?1:Number(selectedTier?.tier??4)]??'Chưa xác nhận'} · {label(selected.scope)} · {label(selected.state)} · {label(selected.expires_at)}</p>}
    {canAccount&&<><label>Cấp quyền học dự kiến <select value={tier} onChange={e=>setTier(Number(e.target.value))}>{[2,3,4].map(t=><option key={t} value={t}>{roles[t]}</option>)}</select></label><button onClick={()=>mutate({action:'sharing-tier',account_id:account,tier,expectedRevision:selectedTier?.revision??0})}>Lưu cấp quyền</button>
    <label>Phạm vi dự kiến <select value={scope} onChange={e=>setScope(e.target.value)}><option value="rdm.shared.a1">A1</option><option value="rdm.shared.a1a2">A1 + A2</option></select></label><label>Thời hạn (ngày) <input type="number" min="1" max="365" value={days} onChange={e=>setDays(Number(e.target.value))}/></label>
    <div><button onClick={()=>mutate({...accountCommand('approve'),scope,durationDays:days})}>Duyệt / gia hạn</button> <button onClick={()=>mutate({...accountCommand('scope'),scope})}>Đổi phạm vi</button> <button onClick={()=>mutate(accountCommand('lock'))}>Khóa</button> <button onClick={()=>mutate(accountCommand('revoke'))}>Thu hồi</button></div></>}
    <div>Đăng ký: {label((accounts.sharePolicy as Row)?.registration_mode)} <button onClick={()=>mutate({action:'share-policy-set',registration_mode:(accounts.sharePolicy as Row)?.registration_mode==='closed'?'approval_required':'closed',expectedRevision:(accounts.sharePolicy as Row)?.revision})}>Đổi trạng thái tiếp nhận đăng ký</button></div>
   </section>
   <section style={css}><h2>Lớp học & lời mời</h2><label>Tên lớp <input value={className} maxLength={100} onChange={e=>setClassName(e.target.value)}/></label><button disabled={!className.trim()} onClick={()=>mutate({action:'sharing-class-create',name:className.trim()})}>Tạo lớp riêng</button>
    <label>Lớp <select value={cls} onChange={e=>{setCls(e.target.value);setClassGrant(classGrantDefault);setInvite('');setReview(null);setRights(false);}}><option value="">Chọn lớp</option>{values(sharing.classes).map(c=><option key={label(c.class_id)} value={label(c.class_id)}>{label(c.name)} ({c.active===1?'mở':'đóng'})</option>)}</select></label>
    {selectedClass?.active===1&&<><label>Hạn link (ngày) <input type="number" min="1" max="30" value={inviteDays} onChange={e=>setInviteDays(Number(e.target.value))}/></label><div><button onClick={()=>mutate({action:'sharing-invite-create',class_id:cls,days:inviteDays})}>Tạo link mời lớp</button> <button onClick={()=>mutate({action:'sharing-class-close',class_id:cls})}>Đóng lớp</button></div></>}
    {invite&&<p>Link mời vừa xác nhận — chỉ gửi riêng cho học viên hợp lệ: <input readOnly aria-label="Link mời lớp" value={invite}/></p>}
    {values(sharing.invites).filter(i=>i.class_id===cls).map(i=><div key={label(i.invite_id)}>Mời {label(i.invite_id)} · {i.active===1?'đang mở':'đã tắt'} {i.active===1&&<button onClick={()=>mutate({action:'sharing-invite-disable',invite_id:i.invite_id,class_id:cls})}>Tắt link</button>}</div>)}
    {values(sharing.members).filter(m=>m.class_id===cls).map(m=><div key={label(m.account_id)}>{accountName(m.account_id)} · {label(m.state)} {selectedClass?.active===1&&m.state==='pending'&&<button onClick={()=>mutate({action:'sharing-class-approve',class_id:cls,account_id:m.account_id,expectedRevision:m.revision})}>Duyệt vào lớp</button>} {selectedClass?.active===1&&m.state==='active'&&<button onClick={()=>mutate({action:'sharing-class-revoke',class_id:cls,account_id:m.account_id,expectedRevision:m.revision})}>Thu hồi thành viên</button>}</div>)}
   </section>
   <section style={css}><h2>Module được cấp</h2><label>Đối tượng <select value={targetType} onChange={e=>setTargetType(e.target.value)}><option value="account">Tài khoản đã chọn</option><option value="class">Lớp đã chọn</option></select></label><label>Gói <select value={grant.package} onChange={e=>{const p=e.target.value;setGrant(p==='trial'?{package:p,module:'a1',days:Math.min(Math.max(1,grant.days||1),7)}:{...grant,package:p});}}>{grantPackages.map(p=><option key={p} value={p}>{packageLabels[p]}</option>)}</select></label>{grant.package==='standard'?<p>Gói A1: A1 · Học trên trường · Bốn kỹ năng · Thi thử</p>:<label>Module <select value={grant.module} onChange={e=>setGrant({...grant,module:e.target.value})} disabled={grant.package==='trial'}>{(sharing.modules as string[]).filter(m=>grant.package!=='trial'||m==='a1').map(m=><option key={m} value={m}>{moduleLabels[m]??m}</option>)}</select></label>}<label>Thời hạn cấp module (ngày) <input type="number" min="1" max={grantMax} value={grant.days} onChange={e=>setGrant({...grant,days:Number(e.target.value)})}/></label><button disabled={!grantValid||(targetType==='account'?!canAccount:selectedClass?.active!==1)} onClick={()=>mutate(grant.package==='standard'?{action:'sharing-grant-a1-bundle',target_type:targetType,target_id:targetType==='account'?account:cls,module_ids:['a1','classroom','skills','exam'],package:'standard',days:grant.days}:{action:'sharing-grant',target_type:targetType,target_id:targetType==='account'?account:cls,module_id:grant.module,package:grant.package,days:grant.days})}>{grant.package==='standard'?'Cấp nguyên gói A1':'Cấp module'}</button>
    {values(sharing.grants).filter(g=>g.target_type===targetType&&g.target_id===(targetType==='account'?account:cls)).map(g=><div key={label(g.grant_id)}>{moduleLabels[label(g.module_id)]??label(g.module_id)} · {packageLabels[label(g.package)]??label(g.package)} · {g.active===1?'đã cấp':'đã thu hồi'} · {typeof g.expires_at==='number'?new Date(g.expires_at).toLocaleDateString('vi-VN'):'—'} {g.active===1&&<button onClick={()=>mutate({action:'sharing-grant-revoke',grant_id:g.grant_id})}>Thu hồi module</button>}</div>)}
   </section>
   <section style={css}><h2>Học liệu đề xuất & kiểm thử</h2><p>Chỉ đọc nội dung đề xuất chia sẻ; không truy cập kho cá nhân, ghi âm hoặc tiến độ của người học.</p>
    {values(sharing.documents).filter(d=>d.class_id===cls).map(d=><div key={label(d.document_id)}>{label(d.title)} · {label(d.module_id)} · {label(d.state)} <button onClick={()=>reviewDocument(d.document_id)}>Xem đề xuất</button>{d.state==='approved'&&<button onClick={()=>mutate({action:'sharing-document-revoke',document_id:d.document_id,expectedRevision:d.revision})}>Thu hồi</button>}</div>)}
    {review&&<article style={{border:'1px solid currentColor',padding:12,overflowWrap:'anywhere'}}><h3>{label(review.title)}</h3><p>Nguồn: {label(review.source)}</p><p>Quyền: {label(review.rights)}</p><p>Digest: {label(review.content_sha256)} · revision {label(review.revision)}</p><pre style={{whiteSpace:'pre-wrap'}}>{label(review.text)}</pre>{review.state==='pending'&&<><label><input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)}/>Đã kiểm tra quyền sử dụng và đúng học liệu được phép chia sẻ vào lớp.</label><button disabled={!rights} onClick={()=>mutate({action:'sharing-document-approve',document_id:review.document_id,expectedRevision:review.revision,rightsVerified:true})}>Duyệt chia sẻ vào lớp</button></>}</article>}
    {values(sharing.reports).map(r=><p key={label(r.report_id)}>{accountName(r.account_id)} · {label(r.module_id)} · {label(r.kind)}: {label(r.summary)}</p>)}
   </section>
   <section><h2>Nhật ký</h2><button onClick={()=>run(async()=>{const r=await rdmAccountAction({action:'audit'});if(r.ok!==true||!Array.isArray(r.audit))throw Error();setAudit(values(r.audit));})}>Đọc nhật ký</button>{audit.map(a=><p key={label(a.id)}>{label(a.created_at)} · {label(a.action)} · {label(a.target)}</p>)}</section>
  </fieldset>}
  {mfa&&<AuthenticatorStepUp verificationOnly setupRequired={mfa.setupRequired} finish={verified=>{setMfa(null);setStatus(verified?'Đã xác minh phiên. Chưa thực hiện thao tác; hãy chọn lại thao tác cần thực hiện.':'Đã hủy xác minh. Thao tác chưa được thực hiện.');}}/>}
 </div>;
}

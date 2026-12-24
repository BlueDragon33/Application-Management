"use client";
import { useState, useRef } from "react";
import { rdmAccountAction } from "../../admin-device-client";
import styles from "./rdm-account-panel.module.css";

type Row = Record<string, unknown>;
type Section = "accounts" | "classes" | "grants" | "documents" | "reports" | "audit";
type Snapshot = { accounts:Row[]; policy:Row; classes:Row[]; members:Row[]; invites:Row[]; grants:Row[]; tiers:Row[]; documents:Row[]; reports:Row[]; modules:string[] };
const sections:Record<Section,string>={accounts:"Tài khoản",classes:"Lớp riêng",grants:"Module & thời hạn",documents:"Duyệt học liệu",reports:"Báo lỗi",audit:"Nhật ký"};
const moduleLabels:Record<string,string>={a1:"A1",a2:"A2",classroom:"Học trên trường",skills:"Bốn kỹ năng",memory:"Ghi nhớ sâu",exam:"Ôn thi",life:"Đời sống & 2D"};
const str=(v:unknown)=>typeof v==="string"?v:"";
const num=(v:unknown)=>typeof v==="number"?v:-1;
const records=(v:unknown):Row[]=>{if(!Array.isArray(v)||v.some(x=>!x||typeof x!=="object"||Array.isArray(x)))throw Error("Dữ liệu quản trị chưa xác minh.");return v as Row[]};
const record=(v:unknown):Row=>{if(!v||typeof v!=="object"||Array.isArray(v))throw Error("Dữ liệu quản trị chưa xác minh.");return v as Row};
const time=(v:unknown)=>num(v)>0?new Date(num(v)).toLocaleString("vi-VN",{timeZone:"Europe/Moscow"}):str(v)||"—";
export default function RdmAccountPanel(){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[section,setSection]=useState<Section>("accounts");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [invite,setInvite]=useState(""),[review,setReview]=useState<Row|null>(null),[rights,setRights]=useState(false);
 const [audit,setAudit]=useState<Row[]>([]),[query,setQuery]=useState(""),[className,setClassName]=useState("");
 const [targetType,setTargetType]=useState("account"),[target,setTarget]=useState(""),[moduleId,setModuleId]=useState("a1"),[days,setDays]=useState(7),[pack,setPack]=useState("manual");
 const [confirm,setConfirm]=useState<{command:Row;label:string}|null>(null);
 const lock=useRef(false);
 async function read(){
   const a=await rdmAccountAction({action:"list"});const b=await rdmAccountAction({action:"sharing-list"});
   if(a.ok!==true||b.ok!==true)throw Error("RDM chưa xác minh được quyền quản trị.");
   const modules=b.modules;if(!Array.isArray(modules)||modules.some(m=>typeof m!=="string"||!Object.hasOwn(moduleLabels,m)))throw Error("Danh mục module chưa xác minh.");
   setSnapshot({accounts:records(a.accounts),policy:record(a.sharePolicy),classes:records(b.classes),members:records(b.members),invites:records(b.invites),grants:records(b.grants),tiers:records(b.tiers),documents:records(b.documents),reports:records(b.reports),modules:modules as string[]});
 }
 async function run(operation:()=>Promise<void>){
   if(lock.current)return;lock.current=true;setBusy(true);setError("");setNotice("");
   try{await operation()}catch(e){setSnapshot(null);setReview(null);setInvite("");setConfirm(null);setAudit([]);setError(e instanceof Error?e.message:"Chưa xác minh được kết quả. Tải lại trước khi thao tác.");}
   finally{lock.current=false;setBusy(false)}
 }
 async function mutate(command:Row){
   setConfirm(null);setInvite("");setReview(null);setRights(false);
   await run(async()=>{const r=await rdmAccountAction(command);if(r.ok!==true)throw Error("Chưa xác nhận kết quả ghi.");
     const path=str(r.invitePath);if(path){if(!/^\/class-invite#[a-f0-9]{64}$/.test(path))throw Error("Link mời không hợp lệ.");
      setInvite("https://rdm-account-share-r12-preview.boiech-ai.workers.dev"+path);}
     await read();setNotice("Đã ghi nhận và tải lại trạng thái từ RDM.");
   });
 }
 function propose(command:Row,label:string){if(!snapshot||busy)return;setConfirm({command,label})}
 function select(s:Section){setSection(s);setQuery("");setReview(null);setRights(false);setInvite("");setAudit([]);setConfirm(null)}
 const visible=(rows:Row[])=>rows.filter(r=>!query||Object.values(r).some(v=>typeof v==="string"&&v.toLowerCase().includes(query.toLowerCase())));
 const accountName=(id:unknown)=>{const a=snapshot?.accounts.find(x=>x.account_id===id);return str(a?.display_name)||str(a?.login)||str(id)};
 const classLabel=(id:unknown)=>str(snapshot?.classes.find(x=>x.class_id===id)?.name)||str(id);
 const btn=(label:string,command:Row,disabled=false)=><button disabled={busy||disabled} onClick={()=>propose(command,label)}>{label}</button>;
 return <main className={styles.root}>
   <header className={styles.head}><div><a href="/">← Trung tâm quản lý</a><h1>RDM · Quản trị chia sẻ</h1><p>Quyền theo module, lớp riêng, học liệu có kiểm duyệt.</p></div><button disabled={busy} onClick={()=>run(read)}>{busy?"Đang xác minh…":"Kết nối / tải lại"}</button></header>
   {error&&<p role="alert" className={styles.error}>{error} · Không thao tác lại cho đến khi tải trạng thái mới.</p>}
   {notice&&<p role="status">{notice}</p>}
   {!snapshot?<p>Chỉ Owner đã xác thực và runtime chia sẻ v2 khớp bản phát hành mới mở được bảng quản trị.</p>:<>
   <nav className={styles.tabs}>{(Object.keys(sections) as Section[]).map(s=><button key={s} disabled={busy} aria-pressed={section===s} onClick={()=>select(s)}>{sections[s]}</button>)}</nav>
   <div className={styles.toolbar}><input aria-label="Tìm trong mục" placeholder="Tìm kiếm…" value={query} onChange={e=>setQuery(e.target.value)}/><small>{snapshot.accounts.length} tài khoản · {snapshot.classes.filter(c=>c.active===1).length} lớp · {snapshot.documents.filter(d=>d.state==="pending").length} tài liệu chờ</small></div>
   <section className={styles.content}>
   {section==="accounts"&&<>
     <div className={styles.row}><strong>Đăng ký: {str(snapshot.policy.registration_mode)}</strong>{btn(snapshot.policy.registration_mode==="closed"?"Mở đăng ký chờ duyệt":"Đóng đăng ký",{action:"share-policy-set",registration_mode:snapshot.policy.registration_mode==="closed"?"approval_required":"closed",expectedRevision:snapshot.policy.revision})}</div>
     {visible(snapshot.accounts).map(a=>{const tier=snapshot.tiers.find(t=>t.account_id===a.account_id);return <article key={str(a.account_id)} className={styles.card}><strong>{accountName(a.account_id)}</strong><small>{str(a.login)} · {str(a.state)} · {time(a.expires_at)}</small><div className={styles.row}>{a.role==="owner"?<b>Cấp 1 · Owner</b>:<>
       <label>Cấp {num(tier?.tier)>0?num(tier?.tier):4}<select aria-label="Chọn cấp mới" value="" disabled={busy} onChange={e=>propose({action:"sharing-tier",account_id:a.account_id,tier:Number(e.target.value),expectedRevision:tier?.revision??0},"Đổi cấp tài khoản")}><option value="" disabled>Đổi cấp</option><option value="2">2 · Chỉnh sửa</option><option value="3">3 · Kiểm thử</option><option value="4">4 · Học viên</option></select></label>
       {btn("Duyệt / mở lại",{action:"approve",account_id:a.account_id,expectedRevision:a.entitlement_revision},a.state==="active")}
       {btn("Khóa",{action:"lock",account_id:a.account_id,expectedRevision:a.entitlement_revision},a.state!=="active")}
       {btn("Thu hồi",{action:"revoke",account_id:a.account_id,expectedRevision:a.entitlement_revision},a.state==="revoked")}
     </>}</div></article>})}
   </>}
   {section==="classes"&&<>
     <div className={styles.row}><input aria-label="Tên lớp" value={className} onChange={e=>setClassName(e.target.value)} placeholder="Tên lớp mới"/>{btn("Tạo lớp",{action:"sharing-class-create",name:className},!className.trim())}</div>
     {visible(snapshot.classes).map(c=><article key={str(c.class_id)} className={styles.card}><strong>{str(c.name)} · {c.active===1?"Mở":"Đã đóng"}</strong><div className={styles.row}>{btn("Tạo link mời 7 ngày",{action:"sharing-invite-create",class_id:c.class_id,days:7},c.active!==1)}{btn("Đóng lớp",{action:"sharing-class-close",class_id:c.class_id},c.active!==1)}</div>
       {snapshot.invites.filter(i=>i.class_id===c.class_id).map(i=><div className={styles.row} key={str(i.invite_id)}><small>Link {i.active===1?"đang mở":"đã đóng"} · {time(i.expires_at)}</small>{btn("Vô hiệu hóa",{action:"sharing-invite-disable",class_id:c.class_id,invite_id:i.invite_id},i.active!==1)}</div>)}
       {snapshot.members.filter(m=>m.class_id===c.class_id).map(m=><div className={styles.row} key={str(m.account_id)}><span>{accountName(m.account_id)} · {str(m.state)}</span>{btn("Duyệt vào lớp",{action:"sharing-class-approve",class_id:c.class_id,account_id:m.account_id,expectedRevision:m.revision},m.state!=="pending"||c.active!==1)}{btn("Thu hồi thành viên",{action:"sharing-class-revoke",class_id:c.class_id,account_id:m.account_id,expectedRevision:m.revision},m.state==="revoked"||c.active!==1)}</div>)}
     </article>)}
   </>}
   {section==="grants"&&<>
     <div className={styles.row}><select aria-label="Loại đối tượng" value={targetType} onChange={e=>{setTargetType(e.target.value);setTarget("")}}><option value="account">Cá nhân</option><option value="class">Cả lớp</option></select>
     <select aria-label="Đối tượng" value={target} onChange={e=>setTarget(e.target.value)}><option value="">Chọn đối tượng</option>{(targetType==="account"?snapshot.accounts.filter(a=>a.role!=="owner"):snapshot.classes.filter(c=>c.active===1)).map(r=>{const id=str(targetType==="account"?r.account_id:r.class_id);return <option key={id} value={id}>{targetType==="account"?accountName(id):classLabel(id)}</option>})}</select>
     <select aria-label="Module" value={moduleId} onChange={e=>setModuleId(e.target.value)}>{snapshot.modules.map(m=><option key={m} value={m}>{moduleLabels[m]}</option>)}</select>
     <select aria-label="Gói quyền" value={pack} onChange={e=>setPack(e.target.value)}><option value="manual">Cấp tay / miễn phí</option><option value="trial">Dùng thử A1</option><option value="class">Lớp riêng</option><option value="standard">Standard</option><option value="pro">Pro</option></select>
     <label>Ngày <input type="number" min={1} max={pack==="trial"?7:365} value={days} onChange={e=>setDays(Number(e.target.value))}/></label>
     {btn("Cấp quyền",{action:"sharing-grant",target_type:targetType,target_id:target,module_id:moduleId,package:pack,days},!target||!Number.isInteger(days)||days<1||days>365||(pack==="trial"&&(days>7||moduleId!=="a1"||targetType!=="account")))}</div>
     <small>Gói quyền là nhãn quản trị; chưa áp dụng thanh toán.</small>
     {visible(snapshot.grants).map(g=><article key={str(g.grant_id)} className={styles.card}><strong>{g.target_type==="class"?classLabel(g.target_id):accountName(g.target_id)} · {moduleLabels[str(g.module_id)]}</strong><div className={styles.row}><small>{str(g.package)} · {time(g.expires_at)} · {g.active===1?"Đang cấp":"Đã thu hồi"}</small>{btn("Thu hồi module",{action:"sharing-grant-revoke",grant_id:g.grant_id},g.active!==1)}</div></article>)}
   </>}
   {section==="documents"&&visible(snapshot.documents).map(d=><article key={str(d.document_id)} className={styles.card}><strong>{str(d.title)}</strong><small>{classLabel(d.class_id)} · {moduleLabels[str(d.module_id)]} · {str(d.state)}</small><div className={styles.row}><button disabled={busy} onClick={()=>run(async()=>{const r=await rdmAccountAction({action:"sharing-document-review",document_id:d.document_id});if(r.ok!==true)throw Error("Chưa xác minh tài liệu.");setRights(false);setReview(r)})}>Xem nội dung & nguồn</button>{btn("Thu hồi học liệu",{action:"sharing-document-revoke",document_id:d.document_id,expectedRevision:d.revision},d.state!=="approved")}</div></article>)}
   {section==="reports"&&visible(snapshot.reports).map(r=><article key={str(r.report_id)} className={styles.card}><strong>{str(r.kind)} · {moduleLabels[str(r.module_id)]}</strong><small>{accountName(r.account_id)} · {str(r.created_at)}</small><p>{str(r.summary)}</p></article>)}
   {section==="audit"&&<><button disabled={busy} onClick={()=>run(async()=>{const a=await rdmAccountAction({action:"audit"});if(a.ok!==true)throw Error("Chưa xác minh nhật ký.");setAudit(records(a.audit))})}>Đọc 100 sự kiện gần nhất</button>{visible(audit).map(r=><article key={String(r.id)} className={styles.card}><strong>{str(r.action)}</strong><small>{str(r.created_at)} · {str(r.actor)} · {str(r.target)}</small><p>{str(r.purpose)}</p></article>)}</>}
   </section>
   </>}
   {invite&&<div className={styles.overlay}><section role="dialog" aria-modal="true" aria-label="Link mời mới" className={styles.modal}><h2>Link mời lớp riêng</h2><p>Chỉ hiện một lần. Thành viên vẫn phải được duyệt.</p><input readOnly value={invite} aria-label="Link mời"/><button onClick={()=>{void navigator.clipboard.writeText(invite).then(()=>setNotice("Đã sao chép link")).catch(()=>setNotice("Hãy chọn và sao chép link thủ công"))}}>Sao chép</button><button onClick={()=>setInvite("")}>Đóng</button></section></div>}
   {review&&<div className={styles.overlay}><section role="dialog" aria-modal="true" aria-label="Duyệt học liệu" className={styles.modal}><h2>{str(review.title)}</h2><p>Nguồn: {str(review.source)} · Quyền: {str(review.rights)}</p><small>SHA-256: {str(review.content_sha256)}</small><pre className={styles.text}>{str(review.text)}</pre>{review.state==="pending"&&<><label><input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)}/>Tôi đã kiểm tra quyền sử dụng, nguồn và nội dung.</label><button disabled={!rights||busy} onClick={()=>{setReview(null);propose({action:"sharing-document-approve",document_id:review.document_id,expectedRevision:review.revision,rightsVerified:true},"Duyệt học liệu cho lớp")}}>Duyệt</button></>}<button onClick={()=>{setReview(null);setRights(false)}}>Đóng</button></section></div>}
   {confirm&&<div className={styles.overlay}><section role="dialog" aria-modal="true" aria-label="Xác nhận thao tác" className={styles.modal}><h2>{confirm.label}</h2><p>Thay đổi sẽ được ghi nhật ký và xác nhận lại từ RDM. Chỉ thực hiện một lần.</p><button disabled={busy} onClick={()=>mutate(confirm.command)}>Xác nhận</button><button onClick={()=>setConfirm(null)}>Hủy</button></section></div>}
 </main>
}


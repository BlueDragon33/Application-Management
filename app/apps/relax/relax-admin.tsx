"use client";
import Link from "next/link";
import AuthenticatorStepUp from "../../authenticator-step-up";
import {useEffect,useRef,useState} from "react";
import {readRelaxSnapshot,changeRelaxRegistry} from "../../admin-device-client";
import styles from "./relax-admin.module.css";
import {accountStatuses, reviewRows, presetExpiry, recentPending, deviceKindLabel, auditActionLabel, runRelaxCommand} from "./review-ui.mjs";

type View="overview"|"accounts"|"devices"|"audit";
type Row=Record<string,unknown>;
type Command={action:"account-grant"|"account-block";target:string;label:string;expectedRevision:number;status:unknown;currentExpiry:unknown};
type Snapshot={capabilities?:Row;contract:"relax-control.v1";generatedAt:number;counts:{accounts:Row;devices:Row;sessions:Row;audit:number};accounts:Row[];devices:Row[];sessions:Row[];audit:Row[]};
const object=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const rows=(v:unknown):v is Row[]=>Array.isArray(v)&&v.every(object);
function parse(value:unknown):Snapshot{
 if(!object(value)||value.contract!=="relax-control.v1"||typeof value.generatedAt!=="number"||!Number.isFinite(value.generatedAt)||!object(value.counts)||!object(value.counts.accounts)||!object(value.counts.devices)||!object(value.counts.sessions)||typeof value.counts.audit!=="number"||!rows(value.accounts)||!rows(value.devices)||!rows(value.sessions)||!rows(value.audit))throw Error("Phản hồi Relax chưa đúng contract.");
 return value as unknown as Snapshot;
}
const txt=(v:unknown)=>typeof v==="string"?v:"—";
const count=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0?String(v):"—";
const date=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>0?new Date(v).toLocaleString("vi-VN"):"—";
const statuses:Record<string,string>={...accountStatuses,approved:"Đã cấp quyền",revoked:"Đã thu hồi"};
const accountFilters=[{id:"",label:"Tất cả"},...Object.entries(accountStatuses).map(([id,label])=>({id,label}))];
const tabs = [
 {id:"overview",name:"Tổng quan",title:"Quản trị Relax",description:"Theo dõi tài khoản, thiết bị và hoạt động quản trị."},
 {id:"accounts",name:"Tài khoản & Cấp quyền",title:"Tài khoản & Cấp quyền",description:"Duyệt theo tài khoản App-Management, không theo thiết bị."},
 {id:"devices",name:"Thiết bị & Phiên",title:"Thiết bị & Phiên",description:"Xem loại thiết bị, IP kết nối và thời điểm ghi nhận. Chỉ đọc."},
 {id:"audit",name:"Nhật ký quản trị",title:"Nhật ký quản trị",description:"Tra lại các thao tác cấp quyền, gia hạn và khóa tài khoản."}
] as const;
type IconName=View|"back"|"film"|"sync";
const shortNav:Record<View,string>={overview:"Tổng quan",accounts:"Tài khoản",devices:"Thiết bị",audit:"Nhật ký"};
const iconPaths:Record<IconName,string>={overview:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",accounts:"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M17 12l2 2 3-4",devices:"M3 4h18v13H3z M8 21h8 M12 17v4",audit:"M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h6",back:"M19 12H5m7-7-7 7 7 7",film:"M3 4h18v16H3z M7 4v16 M17 4v16 M3 9h4m-4 6h4m10-6h4m-4 6h4",sync:"M20 7v5h-5 M4 17v-5h5 M6 7a7 7 0 0 1 12-1l2 4 M4 14l2 4a7 7 0 0 0 12-1"};
function Icon({name}:{name:IconName}){return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name]}/></svg>}
function Status({value}:{value:unknown}){const key=txt(value);return <span className={styles.status} data-status={key}>{statuses[key]??key}</span>}
export default function RelaxAdmin(){
 const [view,setView]=useState<View>("overview");
 const [data,setData]=useState<Snapshot|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[query,setQuery]=useState(""),[filter,setFilter]=useState("");
 const [draft,setDraft]=useState<Command|null>(null),[expiry,setExpiry]=useState(""),[notice,setNotice]=useState("");
 const submitting=useRef(false);
 const [term,setTerm]=useState("");
 const dialog=useRef<HTMLDialogElement>(null);
 const [mfa,setMfa]=useState<{setupRequired:boolean}|null>(null);
 const resolveMfa=useRef<((verified:boolean)=>void)|null>(null);
 useEffect(()=>{const el=dialog.current;if(draft&&!mfa&&el&&!el.open)el.showModal()},[draft,mfa]);
 useEffect(()=>()=>{resolveMfa.current?.(false);resolveMfa.current=null},[]);
 function requestMfa(setupRequired:boolean){
  dialog.current?.close();
  return new Promise<boolean>(resolve=>{resolveMfa.current=resolve;setMfa({setupRequired})});
 }
 function finishMfa(ok:boolean){
  const resolve=resolveMfa.current;resolveMfa.current=null;
  setMfa(null);resolve?.(ok);
 }
 const request=useRef(0);
 async function reload(){
  const token=++request.current;setBusy(true);setError("");setData(null);
  try{const result=parse(await readRelaxSnapshot());if(token===request.current){setData(result);return result}}
  catch(e){if(token===request.current)setError(e instanceof Error?e.message:"Chưa kết nối được Relax.")}
  finally{if(token===request.current)setBusy(false)}
 }
 useEffect(()=>{const timer=window.setTimeout(()=>void reload(),0);return()=>{window.clearTimeout(timer);request.current++}},[]);
 function choose(action:Command["action"],row:Row){
  if(busy||submitting.current)return;
  const target=row.subject;
  if(typeof target!=="string"||!Number.isSafeInteger(row.revision)||Number(row.revision)<0)return;
  setDraft({action,target,label:txt(row.email??target),expectedRevision:Number(row.revision),status:row.status,currentExpiry:row.expiresAt});
  setTerm("");
  setExpiry("");setNotice("");setError("");
 }
 async function submitCommand(e:React.FormEvent){
  e.preventDefault();if(!draft||submitting.current||busy)return;
  const expiresAt=draft.action==="account-grant"?new Date(expiry).getTime():undefined;
  if(draft.action==="account-grant"&&(!Number.isFinite(expiresAt)||Number(expiresAt)<=Date.now())){setError("Chọn thời hạn trong tương lai.");return}
  submitting.current=true;setBusy(true);setError("");setNotice("");
  try{
   const command={action:draft.action,target:draft.target,expectedRevision:draft.expectedRevision,expiresAt};
   const outcome=await runRelaxCommand(()=>changeRelaxRegistry(command),requestMfa);
   if(outcome.kind==="cancelled"){setError("Đã hủy xác minh. Thời hạn đã chọn vẫn được giữ; chưa thay đổi quyền.");return}
   const result=outcome.value;
   if(!object(result)||result.ok!==true||result.target!==draft.target||result.action!==draft.action||!object(result.row)||typeof result.auditId!=="string")throw Error("Chưa xác nhận được lệnh.");
   setDraft(null);
   const refreshed=await reload();
   const updated=refreshed?.accounts.find(row=>row.subject===draft.target);
   const expectedStatus=draft.action==="account-grant"?"active":"blocked";
   if(updated?.status===expectedStatus&&Number(updated.revision)>draft.expectedRevision){
    setNotice((draft.action==="account-grant"?"Đã cấp quyền cho ":"Đã khóa ")+draft.label+". Đã đọc lại trạng thái từ Relax.");
   }else setError("Relax đã xác nhận lệnh nhưng chưa đọc lại được trạng thái tài khoản. Làm mới trước khi thử lại.");
  }catch(e){setDraft(null);await reload();setError((e instanceof Error?e.message:"Chưa xác nhận được lệnh.")+" Kiểm tra dữ liệu mới trước khi thử lại.")}
  finally{submitting.current=false;setBusy(false)}
 }
 const actions=(row:Row)=>{
  if(data?.capabilities?.manageAccounts===true)return <div className={styles.actions}><button type="button" className={styles.primary} disabled={busy} onClick={()=>choose("account-grant",row)}>{row.status==="active"?"Gia hạn":row.status==="blocked"?"Cấp lại quyền":"Cấp quyền"}</button>{row.status!=="blocked"&&<button type="button" disabled={busy} onClick={()=>choose("account-block",row)}>Khóa tài khoản</button>}</div>;
  return <small>Chỉ xem hồ sơ</small>;
 };
 const filtered=(items:Row[],fields:string[])=>items.filter(row=>fields.some(key=>txt(row[key]).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
 const accounts=data?reviewRows(data.accounts,query,filter):[];
 const emails=new Map(data?.accounts.map(a=>[a.subject,a.email])??[]);
 const devices=data?filtered(data.devices.map(d=>({...d,email:emails.get(d.subject),type:deviceKindLabel(d.kind)})),["id","email","subject","type","ip"]):[];
 const audit=data?filtered(data.audit.map(a=>({...a,actionLabel:auditActionLabel(a.action),account:emails.get(a.target)??a.target})),["actor","target","action","actionLabel","account"]):[];

 const pending=recentPending(data?.accounts??[]);
 const current=tabs.find(t=>t.id===view)??tabs[0];
 function navigate(next:View,status=""){setView(next);setQuery("");setFilter(status);setDraft(null);}
 const metrics:{label:string;value:unknown;icon:View;target:View;filter?:string;hint:string}[]=[
  {label:"Đang chờ duyệt",value:data?.counts.accounts.pending,icon:"accounts",target:"accounts",filter:"pending",hint:"Yêu cầu cần Owner xử lý"},
  {label:"Tài khoản hiệu lực",value:data?.counts.accounts.active,icon:"accounts",target:"accounts",filter:"active",hint:"Quyền Relax đang hiệu lực"},
  {label:"Thiết bị ghi nhận",value:data?.counts.devices.total,icon:"devices",target:"devices",hint:"Quan sát, không cấp quyền"},
  {label:"Phiên hiệu lực",value:data?.counts.sessions.active,icon:"overview",target:"devices",hint:"Số phiên, không phải số máy"}
 ];

 return <><div className={styles.shell}>
  <aside className={styles.sidebar}>
   <Link href="/" className={styles.brand}><i><Icon name="back"/></i><span><small>APP-MANAGEMENT</small><strong>Trung tâm quản trị</strong></span></Link>
   <div className={styles.client}><span className={styles.seal}><Icon name="film"/></span><div><small>ỨNG DỤNG GIẢI TRÍ</small><strong>Relax</strong></div></div>
   <nav aria-label="Điều hướng quản trị">{tabs.map(t=><button type="button" key={t.id} title={t.name} aria-label={t.name} aria-current={view===t.id?"page":undefined} onClick={()=>navigate(t.id)}><i><Icon name={t.id}/></i><strong className={styles.wideLabel}>{t.name}</strong><strong className={styles.compactLabel}>{shortNav[t.id]}</strong></button>)}</nav>
   <div className={styles.source}><strong>Nguồn dữ liệu & quyền</strong><span>App-Management xác thực tài khoản</span><small>Relax kiểm tra quyền. Thiết bị chỉ quan sát.</small></div>
  </aside>
  <main className={styles.main}>
   <header className={styles.header}>
    <div><small>ỨNG DỤNG <span aria-hidden="true">›</span> RELAX</small><h1>{current.title}</h1><p>{current.description}</p></div>
    <div className={styles.topActions}><span className={styles.connection} data-connected={!!data} role="status">{busy?"Đang đồng bộ":data?"Đã kết nối Relax":"Chưa xác minh kết nối"}</span><button type="button" disabled={busy} onClick={()=>void reload()}><Icon name="sync"/> Đồng bộ</button><Link className={styles.openLink} href="/relax">Mở Relax <span aria-hidden="true">↗</span></Link></div>
   </header>
   {error&&!draft&&<p role="alert" className={styles.notice}>{error}</p>}
   {notice&&<p role="status" className={styles.feedback}>{notice}</p>}
   {draft&&<dialog ref={dialog} className={styles.dialog} aria-labelledby="relax-command-title" onCancel={e=>{e.preventDefault();if(!busy)setDraft(null)}}>
    <form onSubmit={submitCommand}>
      <header><div><small>OWNER · XÁC NHẬN QUYỀN TÀI KHOẢN</small><h2 id="relax-command-title">{draft.action==="account-block"?"Khóa tài khoản":draft.status==="active"?"Gia hạn Relax":"Cấp quyền Relax"}</h2></div>
      <button type="button" disabled={busy} aria-label="Đóng" onClick={()=>setDraft(null)}>×</button></header>
      <div className={styles.dialogIdentity}><strong>{draft.label}</strong><Status value={draft.status}/><small>Hạn hiện tại: {date(draft.currentExpiry)}</small></div>
      {draft.action==="account-grant"?<><div className={styles.presets} role="group" aria-label="Chọn nhanh thời hạn">
        {[["7","7 ngày"],["30","30 ngày"]].map(([days,label])=><button type="button" key={days} aria-pressed={term===days} disabled={busy} onClick={()=>{setTerm(days);setExpiry(presetExpiry(days));setError("")}}>{label}</button>)}
      </div>
      <label>Ngày giờ hết hạn (giờ địa phương)<input type="datetime-local" value={expiry} required disabled={busy} onChange={e=>{setTerm("");setExpiry(e.target.value);setError("")}}/></label>
      <p>Thời hạn mới thay hạn cũ. Các phiên cũ sẽ phải xác thực lại.</p></>:<p>Khóa tài khoản sẽ thu hồi các phiên Relax của tài khoản này.</p>}
      {error&&<p role="alert" className={styles.notice}>{error}</p>}
      <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>setDraft(null)}>Hủy</button><button type="submit" className={draft.action==="account-block"?styles.danger:styles.primary} disabled={busy||draft.action==="account-grant"&&!expiry}>{busy?"Đang xác minh…":draft.action==="account-block"?"Xác nhận khóa":"Xác nhận cấp quyền"}</button></div>
    </form>
   </dialog>}
   {busy&&<p role="status">Đang kiểm tra quyền và đọc dữ liệu…</p>}
   {view==="overview"&&<>
    <div className={styles.metrics} aria-label="Tình trạng Relax">{metrics.map((item,idx)=><button className={styles.metric} type="button" key={item.label} data-tone={idx} onClick={()=>navigate(item.target,item.filter)}><i><Icon name={item.icon}/></i><div><small>{item.label}</small><strong>{count(item.value)}</strong><span>{item.hint}</span></div></button>)}</div>
    <div className={styles.overviewGrid}>
     <section className={styles.panel}><div className={styles.sectionHead}><div><small>TÀI KHOẢN</small><h2>Yêu cầu chờ duyệt</h2></div><button type="button" onClick={()=>navigate("accounts","pending")}>Mở hàng chờ <span aria-hidden="true">→</span></button></div>
       {data?(pending.length?<ul className={styles.queue}>{pending.map(row=><li key={txt(row.subject)}><strong>{txt(row.email)}</strong><Status value={row.status}/></li>)}</ul>:<p className={styles.empty}>{Number(data.counts.accounts.pending)>0?"Hồ sơ chờ không có trong danh sách mới nhất.":"Không có yêu cầu chờ duyệt."}</p>):<p className={styles.empty}>Chưa xác minh được hàng chờ.</p>}
     </section>
     <section className={styles.panel}><div className={styles.sectionHead}><div><small>VẬN HÀNH</small><h2>Hoạt động gần đây</h2></div><button type="button" onClick={()=>navigate("audit")}>Mở nhật ký <span aria-hidden="true">→</span></button></div>
      {data?(data.audit.length?<ul className={styles.queue}>{data.audit.slice(0,3).map(row=><li key={txt(row.id)}><strong>{auditActionLabel(row.action)}</strong><small>{date(row.at)}</small></li>)}</ul>:<p className={styles.empty}>Chưa có hoạt động quản trị.</p>):<p className={styles.empty}>Chưa xác minh được nhật ký.</p>}
      {data&&<p className={styles.updated}>Đồng bộ lúc {date(data.generatedAt)}</p>}
     </section>
    </div>
   </>}
   {view==="accounts"&&<section className={styles.review} aria-labelledby="relax-review-heading">
    <div className={styles.reviewIntro}><small>OWNER · QUẢN LÝ TÀI KHOẢN</small><h2 id="relax-review-heading">Danh sách hồ sơ</h2></div>
    {data?<><div className={styles.summary} role="group" aria-label="Lọc hồ sơ theo trạng thái">
      {accountFilters.map(tab=><button type="button" className={styles.summaryCard} key={tab.id} aria-pressed={filter===tab.id} onClick={()=>setFilter(tab.id)}><small>{tab.label}</small><strong>{count(data.counts.accounts[tab.id||"total"])}</strong></button>)}
    </div>
    <div className={styles.reviewBar}><label>Tra cứu hồ sơ<input aria-label="Tìm tài khoản" type="search" placeholder="Email hoặc mã tài khoản" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <small>{accounts.length} mục trong tối đa 200 hồ sơ mới nhất</small></div>
    {accounts.length===0?<p className={styles.empty}>{query.trim()||filter?"Không có hồ sơ khớp bộ lọc.":"Chưa có tài khoản đăng ký."}</p>:<div className={styles.roster}>
      {accounts.map(a=><article className={styles.caseCard} key={txt(a.subject)} data-account-status={txt(a.status)}>
        <header><div><small>APP-MANAGEMENT · HỒ SƠ RELAX</small><h3>{txt(a.email)}</h3></div><Status value={a.status}/></header>
        <dl><div><dt>Thời hạn tài khoản</dt><dd>{date(a.expiresAt)}</dd></div></dl>
        <footer>{actions(a)}</footer>
      </article>)}
    </div>}</>:<p className={styles.empty}>{busy?"Đang đồng bộ hàng chờ…":"Chưa tải được hồ sơ tài khoản."}</p>}
   </section>}
   {view==="devices"&&<section className={styles.panel} aria-labelledby="relax-devices-heading">
    <div className={styles.sectionHead}><div><small>GIÁM SÁT · CHỈ ĐỌC</small><h2 id="relax-devices-heading">Thiết bị ghi nhận</h2></div><span className={styles.readOnly}>Không cấp quyền tại đây</span></div>
    {data?<><div className={styles.summary} role="group" aria-label="Số lượng theo loại thiết bị">
      {[["desktop","Máy tính"],["phone","Điện thoại"],["tablet","Máy tính bảng"],["unknown","Không xác định"]].map(([key,label])=><div key={key} className={styles.summaryCard}><small>{label}</small><strong>{count(data.counts.devices[key])}</strong></div>)}
    </div><div className={styles.reviewBar}><label>Tra cứu thiết bị<input aria-label="Tìm thiết bị" type="search" placeholder="Email, loại thiết bị, IP" value={query} onChange={e=>setQuery(e.target.value)}/></label><small>{devices.length} mục trong tối đa 200 bản ghi gần nhất</small></div>
    {devices.length?<div className={styles.roster}>{devices.map(d=><article className={styles.caseCard} key={txt(d.id)}><header><div><small>{txt(d.type)}</small><h3>{txt(d.email??d.subject)}</h3></div><i className={styles.deviceIcon}><Icon name="devices"/></i></header><dl className={styles.facts}><div><dt>IP kết nối</dt><dd>{txt(d.ip)}</dd></div><div><dt>Ghi nhận lần đầu</dt><dd>{date(d.firstSeen)}</dd></div><div><dt>Lần thấy gần nhất</dt><dd>{date(d.lastSeen)}</dd></div></dl></article>)}</div>:<p className={styles.empty}>{query.trim()?"Không có thiết bị khớp tìm kiếm.":"Chưa ghi nhận thiết bị."}</p>}</>:<p className={styles.empty}>Chưa tải được thông tin quan sát.</p>}
    <p className={styles.note}>IP và loại thiết bị lấy từ kết nối, không phải danh tính thiết bị hay vị trí GPS.</p>
   </section>}
   {view==="audit"&&<section className={styles.panel} aria-labelledby="relax-audit-heading">
    <div className={styles.sectionHead}><div><small>ĐỐI CHIẾU THAO TÁC</small><h2 id="relax-audit-heading">Lịch sử cấp quyền</h2></div>{data&&<span className={styles.readOnly}>{data.audit.length} mục đã tải</span>}</div>
    {data?<><div className={styles.reviewBar}><label>Tra cứu nhật ký<input aria-label="Tìm nhật ký" type="search" placeholder="Người thực hiện, email hoặc thao tác" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
    {audit.length?<ol className={styles.timeline}>{audit.map(a=><li key={txt(a.id)}><i><Icon name="audit"/></i><div><strong>{txt(a.actionLabel)}</strong><dl><div><dt>Người thực hiện</dt><dd>{txt(a.actor)}</dd></div><div><dt>Tài khoản</dt><dd>{txt(a.account)}</dd></div></dl></div><time>{date(a.at)}</time></li>)}</ol>:<p className={styles.empty}>{query.trim()?"Không có thao tác khớp tìm kiếm.":"Chưa có thao tác quản trị."}</p>}</>:<p className={styles.empty}>Chưa tải được nhật ký.</p>}
   </section>}
  </main>
 </div>{mfa&&<AuthenticatorStepUp finish={finishMfa} setupRequired={mfa.setupRequired}/>}</>;
}

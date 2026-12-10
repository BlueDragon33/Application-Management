"use client";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {readRelaxSnapshot,changeRelaxRegistry} from "../../admin-device-client";
import styles from "./relax-admin.module.css";
import {accountStatuses, reviewRows, presetExpiry} from "./review-ui.mjs";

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
const tabs:readonly {id:View;name:string;icon:string}[]=[{id:"overview",name:"Tổng quan",icon:"▦"},{id:"accounts",name:"Tài khoản",icon:"◎"},{id:"devices",name:"Thiết bị",icon:"▣"},{id:"audit",name:"Nhật ký",icon:"≡"}];
function Status({value}:{value:unknown}){const key=txt(value);return <span className={styles.status} data-status={key}>{statuses[key]??key}</span>}
export default function RelaxAdmin(){
 const [view,setView]=useState<View>("overview");
 const [data,setData]=useState<Snapshot|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[query,setQuery]=useState(""),[filter,setFilter]=useState("");
 const [draft,setDraft]=useState<Command|null>(null),[expiry,setExpiry]=useState(""),[notice,setNotice]=useState("");
 const submitting=useRef(false);
 const [term,setTerm]=useState("");
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=dialog.current;if(draft&&el&&!el.open)el.showModal()},[draft]);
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
   const result=await changeRelaxRegistry({action:draft.action,target:draft.target,expectedRevision:draft.expectedRevision,expiresAt});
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
 const kindLabel:Record<string,string>={desktop:"Máy tính",phone:"Điện thoại",tablet:"Máy tính bảng",unknown:"Không xác định"};
 const emails=new Map(data?.accounts.map(a=>[a.subject,a.email])??[]);
 const devices=data?filtered(data.devices.map(d=>({...d,email:emails.get(d.subject),type:kindLabel[txt(d.kind)]})),["id","email","subject","type","ip"]):[];

 return <div className={styles.shell}>
  <aside className={styles.sidebar}>
   <Link href="/" className={styles.brand}>◈ <span>App-Management<small>SERVER / CONTROL PLANE</small></span></Link>
   <div className={styles.client}><span className={styles.seal}>RX</span><div><strong>Relax</strong><small>Quản trị ứng dụng Giải trí</small></div></div>
   <nav aria-label="Điều hướng quản trị">{tabs.map(t=><button type="button" key={t.id} aria-current={view===t.id?"page":undefined} onClick={()=>{setView(t.id);setQuery("");setFilter("");setDraft(null)}}><span aria-hidden="true">{t.icon}</span>{t.name}</button>)}</nav>
   <p className={styles.note}>Quản lý quyền tài khoản. Thiết bị chỉ quan sát loại máy, địa chỉ IP và lần truy cập. Không đọc thư viện hoặc lịch sử xem.</p>
  </aside>
  <main className={styles.main}>
   <header className={styles.header}><Link href="/relax">Mở Relax</Link><div><small>Server / Client / Relax</small><h1>{tabs.find(t=>t.id===view)?.name}</h1></div><button type="button" disabled={busy} onClick={()=>void reload()}>{busy?"Đang tải…":"↻ Làm mới"}</button></header>
   <section className={styles.banner}><span className={styles.seal}>RX</span><div><h2>Relax · Giải trí</h2><p>{data?"Đã nhận dữ liệu registry từ dịch vụ Relax":"Kết nối quản trị chưa được xác minh"}</p><small>{data?"Dữ liệu lúc "+date(data.generatedAt):"Chưa có số liệu thật"}</small></div><span className={styles.status} data-status={data?"approved":"pending"}>{data?"Đọc registry":"Chưa kết nối"}</span></section>
   {error&&!draft&&<p role="alert" className={styles.notice}>{error}</p>}
   {notice&&<p role="status">{notice}</p>}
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
   {view==="overview"&&<><div className={styles.metrics}>{[{title:"Tài khoản",value:data?.counts.accounts.total,tab:"accounts"},{title:"Thiết bị",value:data?.counts.devices.total,tab:"devices"},{title:"Phiên chưa hết hạn",value:data?.counts.sessions.active,tab:"devices"},{title:"Chờ duyệt",value:data?Number(data.counts.accounts.pending):undefined,tab:"accounts"}].map(item=><button className={styles.metric} type="button" key={item.title} onClick={()=>{setView(item.tab as View);setQuery("");setFilter(item.title==="Chờ duyệt"?"pending":"")}}><small>{item.title}</small><strong>{count(item.value)}</strong></button>)}</div>
    <section className={styles.panel}><h2>Tài khoản gần đây</h2>{data?<div className={styles.tableWrap}><table><thead><tr><th>Email</th><th>Trạng thái</th><th>Hết hạn</th></tr></thead><tbody>{data.accounts.slice(0,8).map(a=><tr key={txt(a.subject)}><td>{txt(a.email)}</td><td><Status value={a.status}/></td><td>{date(a.expiresAt)}</td></tr>)}</tbody></table>{!data.accounts.length&&<p>Chưa có tài khoản đăng ký.</p>}</div>:<p>Chưa có dữ liệu từ Relax.</p>}</section></>}
   {view==="accounts"&&<section className={styles.review} aria-labelledby="relax-review-heading">
    <div className={styles.reviewIntro}><small>OWNER · QUẢN LÝ TÀI KHOẢN</small><h2 id="relax-review-heading">Cấp quyền Relax</h2><p>Xét duyệt tài khoản đã đăng nhập App-Management. Thiết bị chỉ dùng để quan sát.</p></div>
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
   {view==="devices"&&<section className={styles.panel}><h2>Giám sát thiết bị (chỉ đọc)</h2><p>Loại máy và IP được ghi nhận từ kết nối, có thể không chính xác; không phải dấu vân tay hay vị trí GPS. Không dùng để cấp quyền.</p><input aria-label="Tìm thiết bị" type="search" placeholder="Email, loại thiết bị, IP" value={query} onChange={e=>setQuery(e.target.value)}/>{data?<div className={styles.tableWrap}><table><thead><tr><th>Tài khoản</th><th>Loại thiết bị</th><th>IP kết nối</th><th>Ghi nhận lần đầu</th><th>Lần thấy gần nhất</th></tr></thead><tbody>{devices.map(d=><tr key={txt(d.id)}><td>{txt(d.email??d.subject)}</td><td>{txt(d.type)}</td><td>{txt(d.ip)}</td><td>{date(d.firstSeen)}</td><td>{date(d.lastSeen)}</td></tr>)}</tbody></table><p>{devices.length} mục trong tối đa 200 bản ghi gần nhất.</p></div>:<p>Chưa tải được thông tin quan sát.</p>}</section>}
   {view==="audit"&&<section className={styles.panel}><h2>Nhật ký quản trị</h2>{data?<div className={styles.tableWrap}><table><thead><tr><th>Thời điểm</th><th>Người thực hiện</th><th>Thao tác</th><th>Đối tượng</th></tr></thead><tbody>{data.audit.map(a=><tr key={txt(a.id)}><td>{date(a.at)}</td><td>{txt(a.actor)}</td><td>{txt(a.action)}</td><td>{txt(a.target)}</td></tr>)}</tbody></table>{!data.audit.length&&<p>Chưa có bản ghi.</p>}</div>:<p>Chưa tải được nhật ký.</p>}</section>}
   <p className={styles.note}>Thao tác chỉ áp dụng cho tài khoản. Giới hạn 3 phiên trình duyệt của tài khoản ngoài được Relax tự quản lý.</p>
  </main>
 </div>;
}

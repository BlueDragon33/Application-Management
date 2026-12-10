"use client";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {readRelaxSnapshot,changeRelaxRegistry} from "../../admin-device-client";
import styles from "./relax-admin.module.css";

type View="overview"|"accounts"|"devices"|"audit";
type Row=Record<string,unknown>;
type Command={action:"account-grant"|"account-block";target:string;label:string;expectedRevision?:number};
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
const statuses:Record<string,string>={pending:"Chờ duyệt",active:"Đang hiệu lực",approved:"Đã cấp quyền",blocked:"Đã khóa",expired:"Hết hạn",revoked:"Đã thu hồi"};
const tabs:readonly {id:View;name:string;icon:string}[]=[{id:"overview",name:"Tổng quan",icon:"▦"},{id:"accounts",name:"Tài khoản",icon:"◎"},{id:"devices",name:"Thiết bị",icon:"▣"},{id:"audit",name:"Nhật ký",icon:"≡"}];
function Status({value}:{value:unknown}){const key=txt(value);return <span className={styles.status} data-status={key}>{statuses[key]??key}</span>}
export default function RelaxAdmin(){
 const [view,setView]=useState<View>("overview");
 const [data,setData]=useState<Snapshot|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[query,setQuery]=useState(""),[filter,setFilter]=useState("");
 const [draft,setDraft]=useState<Command|null>(null),[expiry,setExpiry]=useState(""),[notice,setNotice]=useState("");
 const submitting=useRef(false);
 const request=useRef(0);
 async function reload(){
  const token=++request.current;setBusy(true);setError("");setData(null);
  try{const result=parse(await readRelaxSnapshot());if(token===request.current)setData(result)}
  catch(e){if(token===request.current)setError(e instanceof Error?e.message:"Chưa kết nối được Relax.")}
  finally{if(token===request.current)setBusy(false)}
 }
 useEffect(()=>{const timer=window.setTimeout(()=>void reload(),0);return()=>{window.clearTimeout(timer);request.current++}},[]);
 function choose(action:Command["action"],row:Row){
  if(busy||submitting.current)return;
  const target=row.subject;
  if(typeof target!=="string"||!Number.isSafeInteger(row.revision)||Number(row.revision)<0)return;
  setDraft({action,target,label:txt(row.email??target),expectedRevision:Number(row.revision)});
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
   await reload();
   setNotice("Dịch vụ Relax đã xác nhận lệnh và biên nhận "+result.auditId+". Kiểm tra bảng dữ liệu vừa tải lại.");
  }catch(e){setDraft(null);await reload();setError((e instanceof Error?e.message:"Chưa xác nhận được lệnh.")+" Kiểm tra dữ liệu mới trước khi thử lại.")}
  finally{submitting.current=false;setBusy(false)}
 }
 const actions=(row:Row,kind:"account"|"device"|"session")=>{
  if(kind==="account"&&data?.capabilities?.manageAccounts===true)return <div className={styles.actions}><button disabled={busy} onClick={()=>choose("account-grant",row)}>{row.status==="active"?"Gia hạn":"Cấp quyền"}</button>{row.status!=="blocked"&&<button disabled={busy} onClick={()=>choose("account-block",row)}>Khóa</button>}</div>;
  return <small>—</small>;
 };
 const filtered=(items:Row[],fields:string[])=>items.filter(row=>fields.some(key=>txt(row[key]).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
 const accounts=data?filtered(data.accounts,["email","subject","status"]).filter(a=>!filter||a.status===filter):[];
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
   {error&&<p role="alert" className={styles.notice}>{error}</p>}
   {notice&&<p role="status">{notice}</p>}
   {draft&&<form className={styles.panel} onSubmit={submitCommand}><h2>Xác nhận thao tác</h2><p>{({ "account-grant":"Cấp quyền / gia hạn (các phiên cũ sẽ phải xác thực lại)", "account-block":"Khóa tài khoản và thu hồi phiên" })[draft.action]}: {draft.label}</p>{draft.action==="account-grant"&&<label>Thời hạn (giờ địa phương)<input type="datetime-local" value={expiry} required onChange={e=>setExpiry(e.target.value)}/></label>}<div className={styles.actions}><button type="submit" disabled={busy}>Xác nhận</button><button type="button" disabled={busy} onClick={()=>setDraft(null)}>Hủy</button></div></form>}
   {busy&&<p role="status">Đang kiểm tra quyền và đọc dữ liệu…</p>}
   {view==="overview"&&<><div className={styles.metrics}>{[{title:"Tài khoản",value:data?.counts.accounts.total,tab:"accounts"},{title:"Thiết bị",value:data?.counts.devices.total,tab:"devices"},{title:"Phiên chưa hết hạn",value:data?.counts.sessions.active,tab:"devices"},{title:"Chờ duyệt",value:data?Number(data.counts.accounts.pending):undefined,tab:"accounts"}].map(item=><button className={styles.metric} type="button" key={item.title} onClick={()=>setView(item.tab as View)}><small>{item.title}</small><strong>{count(item.value)}</strong></button>)}</div>
    <section className={styles.panel}><h2>Tài khoản gần đây</h2>{data?<div className={styles.tableWrap}><table><thead><tr><th>Email</th><th>Trạng thái</th><th>Hết hạn</th></tr></thead><tbody>{data.accounts.slice(0,8).map(a=><tr key={txt(a.subject)}><td>{txt(a.email)}</td><td><Status value={a.status}/></td><td>{date(a.expiresAt)}</td></tr>)}</tbody></table>{!data.accounts.length&&<p>Chưa có tài khoản đăng ký.</p>}</div>:<p>Chưa có dữ liệu từ Relax.</p>}</section></>}
   {view==="accounts"&&<section className={styles.panel}><h2>Hồ sơ tài khoản & chờ duyệt</h2><p>Duyệt một lần theo tài khoản, cấp thời hạn, gia hạn hoặc khóa. Không duyệt thiết bị.</p><label>Trạng thái <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Tất cả</option><option value="pending">Chờ duyệt</option><option value="active">Đang hiệu lực</option><option value="expired">Hết hạn</option><option value="blocked">Đã khóa</option></select></label><input aria-label="Tìm tài khoản" type="search" placeholder="Tìm email, mã hoặc trạng thái" value={query} onChange={e=>setQuery(e.target.value)}/>{data?<><div className={styles.tableWrap}><table><thead><tr><th>Email đã xác minh</th><th>Trạng thái</th><th>Thời hạn</th><th>Thao tác</th></tr></thead><tbody>{accounts.map(a=><tr key={txt(a.subject)}><td>{txt(a.email)}</td><td><Status value={a.status}/></td><td>{date(a.expiresAt)}</td><td>{actions(a,"account")}</td></tr>)}</tbody></table></div><p>{accounts.length} mục trong tối đa 200 tài khoản mới nhất.</p></>:<p>Chưa tải được registry tài khoản.</p>}</section>}
   {view==="devices"&&<section className={styles.panel}><h2>Giám sát thiết bị (chỉ đọc)</h2><p>Loại máy và IP được ghi nhận từ kết nối, có thể không chính xác; không phải dấu vân tay hay vị trí GPS. Không dùng để cấp quyền.</p><input aria-label="Tìm thiết bị" type="search" placeholder="Email, loại thiết bị, IP" value={query} onChange={e=>setQuery(e.target.value)}/>{data?<div className={styles.tableWrap}><table><thead><tr><th>Tài khoản</th><th>Loại thiết bị</th><th>IP kết nối</th><th>Ghi nhận lần đầu</th><th>Lần thấy gần nhất</th></tr></thead><tbody>{devices.map(d=><tr key={txt(d.id)}><td>{txt(d.email??d.subject)}</td><td>{txt(d.type)}</td><td>{txt(d.ip)}</td><td>{date(d.firstSeen)}</td><td>{date(d.lastSeen)}</td></tr>)}</tbody></table><p>{devices.length} mục trong tối đa 200 bản ghi gần nhất.</p></div>:<p>Chưa tải được thông tin quan sát.</p>}</section>}
   {view==="audit"&&<section className={styles.panel}><h2>Nhật ký quản trị</h2>{data?<div className={styles.tableWrap}><table><thead><tr><th>Thời điểm</th><th>Người thực hiện</th><th>Thao tác</th><th>Đối tượng</th></tr></thead><tbody>{data.audit.map(a=><tr key={txt(a.id)}><td>{date(a.at)}</td><td>{txt(a.actor)}</td><td>{txt(a.action)}</td><td>{txt(a.target)}</td></tr>)}</tbody></table>{!data.audit.length&&<p>Chưa có bản ghi.</p>}</div>:<p>Chưa tải được nhật ký.</p>}</section>}
   <p className={styles.note}>Thao tác chỉ áp dụng cho tài khoản. Giới hạn 3 phiên trình duyệt của tài khoản ngoài được Relax tự quản lý.</p>
  </main>
 </div>;
}

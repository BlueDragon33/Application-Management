"use client";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {readRelaxSnapshot} from "../../admin-device-client";
import styles from "./relax-admin.module.css";

type View="overview"|"accounts"|"devices"|"audit";
type Row=Record<string,unknown>;
type Snapshot={contract:"relax-control.v1";generatedAt:number;counts:{accounts:Row;devices:Row;sessions:Row;audit:number};accounts:Row[];devices:Row[];sessions:Row[];audit:Row[]};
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
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[query,setQuery]=useState("");
 const request=useRef(0);
 async function reload(){
  const token=++request.current;setBusy(true);setError("");setData(null);
  try{const result=parse(await readRelaxSnapshot());if(token===request.current)setData(result)}
  catch(e){if(token===request.current)setError(e instanceof Error?e.message:"Chưa kết nối được Relax.")}
  finally{if(token===request.current)setBusy(false)}
 }
 useEffect(()=>{void reload();return()=>{request.current++}},[]);
 const filtered=(items:Row[],fields:string[])=>items.filter(row=>fields.some(key=>txt(row[key]).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
 const accounts=data?filtered(data.accounts,["email","subject","status"]):[];
 const devices=data?filtered(data.devices,["id","label","subject","status"]):[];
 const sessions=data?filtered(data.sessions,["id","deviceId","subject","status"]):[];
 return <div className={styles.shell}>
  <aside className={styles.sidebar}>
   <Link href="/" className={styles.brand}>◈ <span>App-Management<small>SERVER / CONTROL PLANE</small></span></Link>
   <div className={styles.client}><span className={styles.seal}>RX</span><div><strong>Relax</strong><small>Quản trị ứng dụng Giải trí</small></div></div>
   <nav aria-label="Điều hướng quản trị">{tabs.map(t=><button type="button" key={t.id} aria-current={view===t.id?"page":undefined} onClick={()=>{setView(t.id);setQuery("")}}><span aria-hidden="true">{t.icon}</span>{t.name}</button>)}</nav>
   <p className={styles.note}>Chỉ quản lý metadata tài khoản, thiết bị và phiên. Không đọc thư viện hoặc lịch sử xem.</p>
  </aside>
  <main className={styles.main}>
   <header className={styles.header}><div><small>Server / Client / Relax</small><h1>{tabs.find(t=>t.id===view)?.name}</h1></div><button type="button" disabled={busy} onClick={()=>void reload()}>{busy?"Đang tải…":"↻ Làm mới"}</button></header>
   <section className={styles.banner}><span className={styles.seal}>RX</span><div><h2>Relax · Giải trí</h2><p>{data?"Đã nhận dữ liệu registry từ dịch vụ Relax":"Kết nối quản trị chưa được xác minh"}</p><small>{data?"Dữ liệu lúc "+date(data.generatedAt):"Chưa có số liệu thật"}</small></div><span className={styles.status} data-status={data?"approved":"pending"}>{data?"Đọc registry":"Chưa kết nối"}</span></section>
   {error&&<p role="alert" className={styles.notice}>{error}</p>}
   {busy&&<p role="status">Đang kiểm tra quyền và đọc dữ liệu…</p>}
   {view==="overview"&&<><div className={styles.metrics}>{[{title:"Tài khoản",value:data?.counts.accounts.total,tab:"accounts"},{title:"Thiết bị",value:data?.counts.devices.total,tab:"devices"},{title:"Phiên chưa hết hạn",value:data?.counts.sessions.active,tab:"devices"},{title:"Chờ duyệt",value:data?Number(data.counts.accounts.pending)+Number(data.counts.devices.pending):undefined,tab:"accounts"}].map(item=><button className={styles.metric} type="button" key={item.title} onClick={()=>setView(item.tab as View)}><small>{item.title}</small><strong>{count(item.value)}</strong></button>)}</div>
    <section className={styles.panel}><h2>Tài khoản gần đây</h2>{data?<div className={styles.tableWrap}><table><thead><tr><th>Email</th><th>Trạng thái</th><th>Hết hạn</th></tr></thead><tbody>{data.accounts.slice(0,8).map(a=><tr key={txt(a.subject)}><td>{txt(a.email)}</td><td><Status value={a.status}/></td><td>{date(a.expiresAt)}</td></tr>)}</tbody></table>{!data.accounts.length&&<p>Chưa có tài khoản đăng ký.</p>}</div>:<p>Chưa có dữ liệu từ Relax.</p>}</section></>}
   {view==="accounts"&&<section className={styles.panel}><h2>Tài khoản & chờ duyệt</h2><input aria-label="Tìm tài khoản" type="search" placeholder="Tìm email, mã hoặc trạng thái" value={query} onChange={e=>setQuery(e.target.value)}/>{data?<><div className={styles.tableWrap}><table><thead><tr><th>Email đã xác minh</th><th>Trạng thái</th><th>Thời hạn</th></tr></thead><tbody>{accounts.map(a=><tr key={txt(a.subject)}><td>{txt(a.email)}</td><td><Status value={a.status}/></td><td>{date(a.expiresAt)}</td></tr>)}</tbody></table></div><p>{accounts.length} mục trong tối đa 200 tài khoản mới nhất.</p></>:<p>Chưa tải được registry tài khoản.</p>}</section>}
   {view==="devices"&&<><section className={styles.panel}><h2>Thiết bị Relax (RX-)</h2><input aria-label="Tìm thiết bị" type="search" placeholder="Tìm mã, nhãn hoặc trạng thái" value={query} onChange={e=>setQuery(e.target.value)}/>{data?<><div className={styles.tableWrap}><table><thead><tr><th>Mã thiết bị</th><th>Nhãn</th><th>Trạng thái</th></tr></thead><tbody>{devices.map(d=><tr key={txt(d.id)}><td>{txt(d.id)}</td><td>{txt(d.label)}</td><td><Status value={d.status}/></td></tr>)}</tbody></table></div><p>{devices.length} mục trong tối đa 200 thiết bị mới nhất.</p></>:<p>Chưa tải được registry thiết bị.</p>}</section><section className={styles.panel}><h2>Phiên truy cập</h2>{data?<div className={styles.tableWrap}><table><thead><tr><th>Thiết bị</th><th>Trạng thái</th><th>Hết hạn</th></tr></thead><tbody>{sessions.map(s=><tr key={txt(s.id)}><td>{txt(s.deviceId)}</td><td><Status value={s.status}/></td><td>{date(s.expiresAt)}</td></tr>)}</tbody></table>{!sessions.length&&<p>Không có phiên phù hợp.</p>}</div>:<p>Chưa có dữ liệu phiên.</p>}</section></>}
   {view==="audit"&&<section className={styles.panel}><h2>Nhật ký quản trị</h2>{data?<div className={styles.tableWrap}><table><thead><tr><th>Thời điểm</th><th>Người thực hiện</th><th>Thao tác</th><th>Đối tượng</th></tr></thead><tbody>{data.audit.map(a=><tr key={txt(a.id)}><td>{date(a.at)}</td><td>{txt(a.actor)}</td><td>{txt(a.action)}</td><td>{txt(a.target)}</td></tr>)}</tbody></table>{!data.audit.length&&<p>Chưa có bản ghi.</p>}</div>:<p>Chưa tải được nhật ký.</p>}</section>}
   <p className={styles.note}>Ứng viên chỉ đọc. Cấp quyền, khóa, gia hạn và thu hồi phiên chưa bật vì Device Gate chưa hoàn chỉnh.</p>
  </main>
 </div>;
}

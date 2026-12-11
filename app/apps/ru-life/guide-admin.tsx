'use client';
import {useEffect,useState} from 'react';
import {upstreamJson,type ApplicationBridge} from '../../admin-device-client';
import styles from './ru-life-admin.module.css';
type GuideDevice={deviceId:string;deviceCode:string;deviceClass:string;state:'pending'|'approved'|'blocked';revision:number;lastSeenAt:number;active:0|1};
type Snapshot={ok:true;link:{id:string;enabled:0|1;expires_at:number;revision:number};devices:GuideDevice[];result?:{revision:number;operation:string;replayed:boolean}};
const labels={pending:'Chờ duyệt',approved:'Đã duyệt',blocked:'Đã khóa'};
const readClock=()=>Date.now();
const fmt=(n:number)=>n?new Date(n).toLocaleString('vi-VN'):'—';
export default function GuideAdmin({freshBridge,role}:{freshBridge:()=>Promise<ApplicationBridge>;role:string}){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[origin,setOrigin]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[filter,setFilter]=useState('all'),[query,setQuery]=useState(''),[expiry,setExpiry]=useState('');
 const [checkedAt,setCheckedAt]=useState(0);
 const linkExpiry=snapshot?.link.enabled===1?snapshot.link.expires_at:0;
 useEffect(()=>{
  if(!linkExpiry)return;
  let timer:number;
  const syncClock=()=>{
   window.clearTimeout(timer);
   const now=readClock();
   setCheckedAt(now);
   if(linkExpiry>now)timer=window.setTimeout(syncClock,Math.min(linkExpiry-now,2147483647));
  };
  timer=window.setTimeout(syncClock,Math.max(0,Math.min(linkExpiry-readClock(),2147483647)));
  document.addEventListener('visibilitychange',syncClock);
  return ()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',syncClock);};
 },[linkExpiry]);
 const canManage=role==='owner'||role==='publisher';
 async function request(body?:Record<string,unknown>){setBusy(true);setError('');try{const bridge=await freshBridge();const response=await upstreamJson<Snapshot>(bridge,'/api/control/guide',body?{method:'POST',body}:undefined);if(response.ok!==true||response.link?.id!=='prepare'||!Array.isArray(response.devices))throw new Error('Dữ liệu quyền cẩm nang không hợp lệ');if(body){const expected=Number(body.expectedRevision)+1;const found=body.operation==='set-link'?response.link:response.devices.find(d=>d.deviceId===body.deviceId);if(response.result?.revision!==expected||found?.revision!==expected)throw new Error('Trạng thái đã thay đổi, cần đồng bộ lại.');}setCheckedAt(readClock());setSnapshot(response);setOrigin(new URL(bridge.baseUrl).origin);return true;}catch(e){setSnapshot(null);setOrigin('');setError(e instanceof Error?e.message:'Không kết nối được RU_LIFE');return false}finally{setBusy(false)}}
 async function mutate(d:GuideDevice,operation:string){if(!canManage||busy||!window.confirm(`${operation==='approve'?'Duyệt':operation==='block'?'Khóa':operation==='reset'?'Mở lại để duyệt':'Thu hồi phiên'} quyền cẩm nang của ${d.deviceCode}?`))return;await request({commandId:crypto.randomUUID(),expectedRevision:d.revision,operation,deviceId:d.deviceId});}
 async function setLink(enabled:boolean){if(role!=='owner'||busy||!snapshot)return;const expiresAt=enabled?new Date(expiry).getTime():0;if(enabled&&(!Number.isSafeInteger(expiresAt)||expiresAt<=readClock())){setError('Chọn ngày giờ hết hạn trong tương lai.');return}if(!window.confirm(enabled?'Mở link cẩm nang với thời hạn đã chọn?':'Tắt link và vô hiệu hóa mọi phiên cẩm nang?'))return;await request({commandId:crypto.randomUUID(),expectedRevision:snapshot.link.revision,operation:'set-link',enabled,expiresAt});}
 const devices=snapshot?.devices??[],linkActive=!!snapshot&&snapshot.link.enabled===1&&snapshot.link.expires_at>checkedAt,shareUrl=linkActive&&origin?`${origin}/guide`:'';
 return <section className={styles.sessionPanel} aria-label="Quản lý cẩm nang chuẩn bị sang Nga"><header><div><span>GUIDE.READ · DEVICE ONLY</span><h2>Cán bộ quản lý cẩm nang</h2><p>Chỉ quản lý thiết bị và link. Không yêu cầu họ tên, mã người dùng hoặc dữ liệu chi tiêu.</p></div><button disabled={busy} onClick={()=>void request()}>{busy?'Đang đồng bộ…':'Đồng bộ cẩm nang'}</button></header>
 {error&&<p role="alert" className={styles.error}>{error}</p>}{!snapshot?<p>Chưa có dữ liệu Control API được xác minh. Thao tác và thống kê đang khóa.</p>:<>
 <section className={styles.metrics} aria-label="Thống kê cẩm nang">{[['Tổng thiết bị',devices.length],['Chờ duyệt',devices.filter(d=>d.state==='pending').length],['Hoạt động',devices.filter(d=>d.active===1).length],['Đã khóa',devices.filter(d=>d.state==='blocked').length]].map(([label,n])=><div key={label}><span>{label}</span><strong> {n}</strong></div>)}</section>
 <p>Link: {linkActive?'Đang mở':'Đã đóng / hết hạn'} · Hết hạn: {fmt(snapshot.link.expires_at)}</p>
 {shareUrl&&<p><a href={shareUrl} target="_blank" rel="noreferrer">{shareUrl}</a> <button onClick={()=>void navigator.clipboard.writeText(shareUrl).catch(()=>setError('Không sao chép được link.'))}>Sao chép</button></p>}
 {role==='owner'&&<div><label>Hết hạn link (giờ địa phương của thiết bị quản trị) <input type="datetime-local" value={expiry} onChange={e=>setExpiry(e.target.value)}/></label><button disabled={busy} onClick={()=>void setLink(true)}>Mở / gia hạn link</button><button disabled={busy||snapshot.link.enabled===0} onClick={()=>void setLink(false)}>Đóng link</button></div>}
 <div><label>Tìm mã HN <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="HN-..."/></label> <label>Trạng thái <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Tất cả</option><option value="pending">Chờ duyệt</option><option value="approved">Đã duyệt</option><option value="blocked">Đã khóa</option><option value="online">Hoạt động</option></select></label></div>
 <div className={styles.sessionList}>{devices.filter(d=>d.deviceCode.toLowerCase().includes(query.toLowerCase().trim())&&(filter==='all'||(filter==='online'?d.active===1:d.state===filter))).map(d=><article key={d.deviceId}><div><strong>{d.deviceCode}</strong><small>{d.deviceClass}</small></div><div><span data-active={d.active===1}>{labels[d.state]}</span><small>{d.active===1?'Hoạt động':'Không hoạt động'}</small></div><div><small>Lần ghi nhận cuối</small><small>{fmt(d.lastSeenAt)}</small></div><div>{canManage&&d.state==='pending'&&<button disabled={busy} onClick={()=>void mutate(d,'approve')}>Duyệt</button>}{canManage&&d.state!=='blocked'&&<button disabled={busy} onClick={()=>void mutate(d,'block')}>Khóa</button>}{canManage&&d.state==='blocked'&&<button disabled={busy} onClick={()=>void mutate(d,'reset')}>Mở lại</button>}{canManage&&d.state==='approved'&&<button disabled={busy} onClick={()=>void mutate(d,'revoke')}>Thu hồi phiên</button>}</div></article>)}</div>
 </>}</section>
}

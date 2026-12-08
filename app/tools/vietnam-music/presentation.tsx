"use client";

import { useEffect, useRef, useState } from "react";
import "./presentation.css";

type Line = { vi: string; ru: string; en: string };
type Song = { id: string; title: string; ru: string; lines: Line[]; media?: string; compilation?: boolean };
type Player = { destroy(): void; playVideo(): void; pauseVideo(): void; seekTo(t: number, allow: boolean): void; getCurrentTime(): number; getDuration(): number };
type YoutubeAPI = { Player: new (target: HTMLElement, options: { videoId: string; playerVars: Record<string, string | number>; events: { onError: (event: { data: number }) => void; onStateChange: (event: { data: number }) => void } }) => Player };
type YoutubeWindow = Window & { YT?: YoutubeAPI; onYouTubeIframeAPIReady?: () => void };
type Timing = { intro: number; offset: number; start: number; marks: Record<string, number> };
const storageBase = "am:vn-music:v1:";
const defaults = (): Timing => ({ intro: 10, offset: 0, start: 0, marks: {} });
const localNames = ["01-ho-chi-minh-russian.mp4", "02-ho-chi-minh-vietnamese.mp4"];
const orderedIds = ["local-ru", "local-vi", "INQ20VdF9uQ", "Fak4b2xRkRc", "RaoiaQ4vwk4", "zVrysQeeETM", "gItJ-yL0Hvs", "neqz6czdqCM"];
const counts = [0, 0, 40, 35, 29, 13, 39, 0];
function readProgram(value: unknown): Song[] {
  if (!Array.isArray(value) || value.length !== 8) throw new Error("Gói phải có đúng 8 tiết mục.");
  return value.map((s, i) => {
    if (!s || s.id !== orderedIds[i] || typeof s.title !== "string" || typeof s.ru !== "string" || !Array.isArray(s.lines) || s.lines.length !== counts[i]) throw new Error("Sai thứ tự hoặc số dòng ở mục " + (i + 1));
    const lines: Line[] = s.lines.map((l: unknown) => {
      if (!l || typeof l !== "object") throw new Error("Dòng lời không hợp lệ");
      const x = l as Record<string, unknown>;
      if (typeof x.vi !== "string" || typeof x.ru !== "string" || typeof x.en !== "string") throw new Error("Thiếu lời tam ngữ");
      return { vi: x.vi, ru: x.ru, en: x.en };
    });
    return { id: s.id, title: s.title, ru: s.ru, lines, ...(i < 2 ? { media: localNames[i] } : {}), ...(i === 7 ? { compilation: true } : {}) };
  });
}
function times(c: Timing, n: number, duration: number) {
  if (!n) return [];
  const end = Math.max(1, duration || 240), start = Math.min(Math.max(0, c.intro), end * .8);
  const a: [number, number][] = [[0, start], [n, Math.max(start + 1, end - 5)]];
  for (const [k,v] of Object.entries(c.marks)) {
    const i = Number(k);
    if (!Number.isInteger(i) || i < 0 || i >= n || !Number.isFinite(v) || v < 0) continue;
    const old = a.findIndex(p => p[0] === i); if (old >= 0) a.splice(old,1);
    a.push([i,v]);
  }
  a.sort((x,y) => x[0]-y[0]);
  const out: number[] = [];
  for (let j=0;j<a.length-1;j++) {
    const [i,x] = a[j], [k,y] = a[j+1];
    for(let m=i;m<k;m++) out[m]=Math.max(0,x+(Math.max(x,y)-x)*(m-i)/(k-i)+c.offset);
  }
  return out;
}
const fmt = (n: number) => Math.floor(Math.max(0,n)/60) + ":" + String(Math.floor(Math.max(0,n)%60)).padStart(2,"0");

export default function Presentation({storageScope}: {storageScope:string}) {
  const key=storageBase+storageScope+":timing", programKey=storageBase+storageScope+":program";
  const [songs,setSongs]=useState<Song[]>([]), [index,setIndex]=useState(0), [line,setLine]=useState(-1);
  const [media,setMedia]=useState<Record<string,string>>({}), [timings,setTimings]=useState<Record<string,Timing>>({});
  const [ready,setReady]=useState(false), [time,setTime]=useState(0), [duration,setDuration]=useState(0), [playing,setPlaying]=useState(false);
  const [follow,setFollow]=useState(false), [present,setPresent]=useState(false), [autoNext,setAutoNext]=useState(false);
  const [langs,setLangs]=useState({vi:true,ru:true,en:true}), [message,setMessage]=useState("Nạp program.json và hai MP4 từ gói trình chiếu riêng.");
  const root=useRef<HTMLDivElement>(null), mount=useRef<HTMLDivElement>(null), video=useRef<HTMLVideoElement>(null), player=useRef<Player|null>(null);
  const mediaUrls=useRef<Record<string,string>>({}), auto=useRef(false);
  const song=songs[index], cfg=timings[song?.id]??defaults(), src=song?media[song.id]:undefined;
  useEffect(()=>{try{const v=JSON.parse(localStorage.getItem(key)||"{}"); if(v&&typeof v==="object")setTimings(v)}catch{};try{const raw=localStorage.getItem(programKey);if(raw){setSongs(readProgram(JSON.parse(raw)));setMessage("Đã khôi phục chương trình; chọn lại MP4 nếu cần.")}}catch{}},[key,programKey]);
  useEffect(()=>{auto.current=autoNext},[autoNext]);
  useEffect(()=>()=>{Object.values(mediaUrls.current).forEach(url=>URL.revokeObjectURL(url));mediaUrls.current={}},[]);
  useEffect(()=>{const w=window as YoutubeWindow; if(w.YT?.Player){setReady(true);return} const old=w.onYouTubeIframeAPIReady; w.onYouTubeIframeAPIReady=()=>{old?.();setReady(true)};let script=document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]');if(!script){script=document.createElement("script");script.src="https://www.youtube.com/iframe_api";script.onerror=()=>setMessage("Không tải được YouTube. Mở link riêng hoặc chọn video hợp lệ trên máy.");document.querySelector<HTMLHeadElement>("head")?.appendChild(script)} return()=>{w.onYouTubeIframeAPIReady=old}},[]);
  useEffect(()=>{setLine(-1);setFollow(false);setTime(0);setDuration(0);setPlaying(false)},[song?.id]);
  useEffect(()=>{
    const w=window as YoutubeWindow; if(!song||song.media||src||!ready||!mount.current||!w.YT)return;
    const container=mount.current, target=document.createElement("div");container.replaceChildren(target);let live=true;
    const p=new w.YT.Player(target,{videoId:song.id,playerVars:{origin:location.origin,playsinline:1,rel:0,start:song.compilation?Math.floor(cfg.start):0},events:{
      onError:e=>{if(live)setMessage("YouTube lỗi "+e.data+" — mở link riêng hoặc nạp video trên máy.")},
      onStateChange:e=>{if(!live)return;setPlaying(e.data===1);if(e.data===0&&auto.current)setIndex(i=>Math.min(songs.length-1,i+1))}
    }});player.current=p;
    return()=>{live=false;player.current=null;try{p.destroy()}catch{}container.replaceChildren()};
  // The start point is applied separately via the seek button.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[song?.id,src,ready,songs.length]);
  useEffect(()=>{const t=window.setInterval(()=>{try{const v=video.current,p=player.current;if(v){setTime(v.currentTime||0);setDuration(Number.isFinite(v.duration)?v.duration:0);setPlaying(!v.paused)}else if(p){setTime(p.getCurrentTime()||0);setDuration(p.getDuration()||0)}}catch{}},180);return()=>clearInterval(t)},[]);
  useEffect(()=>{if(!follow||!song||!duration)return;const ts=times(cfg,song.lines.length,duration);let i=-1;for(let j=0;j<ts.length;j++)if(ts[j]<=time)i=j;setLine(i)},[follow,song,duration,time,timings]);
  useEffect(()=>{const change=()=>{if(!document.fullscreenElement)setPresent(false)};document.addEventListener("fullscreenchange",change);return()=>document.removeEventListener("fullscreenchange",change)},[]);
  function save(next:Timing){if(!song)return;setTimings(prev=>{const obj={...prev,[song.id]:next};try{localStorage.setItem(key,JSON.stringify(obj))}catch{}return obj})}
  function move(delta:number){setFollow(false);setLine(i=>Math.max(-1,Math.min((song?.lines.length??0)-1,i+delta)))}
  function mark(){if(!song||line<0||(!video.current&&!player.current))return;for(const [k,v] of Object.entries(cfg.marks)){if((+k<line&&v>=time)||(+k>line&&v<=time)){setMessage("Mốc phải tăng dần theo câu.");return}}save({...cfg,marks:{...cfg.marks,[line]:Math.round(time*100)/100}});move(1)}
  useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.repeat||/INPUT|TEXTAREA|SELECT|BUTTON/.test((e.target as HTMLElement)?.tagName??""))return;if(e.key==="ArrowRight"||e.key==="ArrowLeft"){if(song?.lines.length){e.preventDefault();move(e.key==="ArrowRight"?1:-1)}}if(e.key.toLowerCase()==="m")mark()};document.addEventListener("keydown",onKey);return()=>document.removeEventListener("keydown",onKey)});
  async function importProgram(file:File){try{if(file.size>2_000_000)throw new Error("Gói quá lớn");const data=readProgram(JSON.parse(await file.text()));setSongs(data);setIndex(0);try{localStorage.setItem(programKey,JSON.stringify(data))}catch{};setMessage("Đã nạp đủ 8 tiết mục và 156 dòng. Chọn hai MP4 mở đầu.")}catch(e){setMessage(e instanceof Error?e.message:"Không đọc được gói")}}
  function addMedia(id:string,file:File){if(!file.type.startsWith("video/")&&!file.type.startsWith("audio/")&&!/\.(mp4|webm|mp3|m4a)$/i.test(file.name)){setMessage("Chọn video hoặc audio hợp lệ.");return}if(mediaUrls.current[id])URL.revokeObjectURL(mediaUrls.current[id]);const url=URL.createObjectURL(file);mediaUrls.current[id]=url;setMedia({...mediaUrls.current});setMessage("Đã nạp nguồn trên máy; kiểm tra lại mốc lời nếu đổi bản nhạc.")}
  function play(){try{const v=video.current,p=player.current;if(v){if(v.paused)void v.play().catch(()=>setMessage("Bấm phát trên video."));else v.pause()}else if(p){playing?p.pauseVideo():p.playVideo()}}catch{setMessage("Bộ phát chưa sẵn sàng.")}}
  async function fullscreen(){if(present){setPresent(false);if(document.fullscreenElement&&typeof document.exitFullscreen==="function")await document.exitFullscreen().catch(()=>{});return}setPresent(true);if(typeof root.current?.requestFullscreen==="function")await root.current.requestFullscreen().catch(()=>{})}
  const current=song?.lines[line];
  return <div ref={root} className={"vnm-root"+(present?" vnm-present":"")}>
    <header><div><small>VIỆT NAM · РОССИЯ</small><h1>Giai điệu Việt Nam · Мелодии Вьетнама</h1></div><div className="vnm-bar"><a href="/">App-Management</a><button type="button" onClick={()=>void fullscreen()}>{present?"Thoát trình chiếu":"Trình chiếu"}</button></div></header>
    <div className="vnm-setup"><label>Gói chương trình <input type="file" accept=".json,application/json" onChange={e=>{const f=e.target.files?.[0];if(f)void importProgram(f)}} /></label>{localNames.map((name,i)=><label key={name}>{i===0?"Bác Hồ – người Nga hát":"Bác Hồ – người Việt hát"} <input type="file" accept="video/*,.mp4" onChange={e=>{const f=e.target.files?.[0];if(f)addMedia(orderedIds[i],f)}}/>{media[orderedIds[i]]?" ✓":""}</label>)}</div>
    <div className="vnm-grid"><aside>{songs.map((s,i)=><button type="button" key={s.id} aria-current={index===i} onClick={()=>setIndex(i)}><strong>{i+1}. {s.title}</strong><small>{s.ru}</small></button>)}</aside>
      <section><div className="vnm-bar"><button type="button" disabled={index<=0} onClick={()=>setIndex(i=>i-1)}>‹ Bài trước</button><button type="button" disabled={index>=songs.length-1} onClick={()=>setIndex(i=>i+1)}>Bài sau ›</button><strong>{songs.length?index+1+" / 8 · ":""}{song?.title}</strong></div>
      {song&&<><div className={"vnm-media"+(!song.lines.length?" vnm-no-lyrics":"")}>{src?<video key={src} ref={video} src={src} controls playsInline onEnded={()=>{if(auto.current)setIndex(i=>Math.min(songs.length-1,i+1))}}/>:song.media?<span>Chọn MP4 mở đầu trong phần chuẩn bị.</span>:<div ref={mount}/>}</div>
      <div className="vnm-bar"><button type="button" onClick={play}>Phát / Dừng</button><span>{fmt(time)} / {fmt(duration)}</span><label><input type="checkbox" checked={autoNext} onChange={e=>setAutoNext(e.target.checked)}/> Chuyển mục khi hết video</label>{!song.media&&<a target="_blank" rel="noopener noreferrer" href={"https://www.youtube.com/watch?v="+song.id}>YouTube ↗</a>}</div>
      {song.lines.length>0&&<><div className="vnm-caption">{current?<>{langs.vi&&<div className="vnm-vi">{current.vi}</div>}{langs.ru&&<div className="vnm-ru">{current.ru}</div>}{langs.en&&<div className="vnm-en">{current.en}</div>}</>:<small>♫ Nhạc dạo / Вступление</small>}</div><div className="vnm-bar"><button type="button" onClick={()=>move(-1)}>← Câu trước</button><button type="button" onClick={()=>move(1)}>Câu sau →</button><label><input type="checkbox" checked={follow} onChange={e=>setFollow(e.target.checked)}/> Tự chạy (ước tính)</label>{(["vi","ru","en"] as const).map(k=><label key={k}><input type="checkbox" checked={langs[k]} onChange={e=>setLangs(x=>({...x,[k]:e.target.checked}))}/>{k.toUpperCase()}</label>)}</div><div className="vnm-lines">{song.lines.map((l,i)=><button type="button" key={i} aria-current={i===line} onClick={()=>{setFollow(false);setLine(i)}}>{i+1}. {l.vi}<small>{l.ru}</small></button>)}</div></>}
      <details><summary>Chuẩn bị & căn lời</summary><label>Video trên máy <input type="file" accept="video/*,audio/*" onChange={e=>{const f=e.target.files?.[0];if(f)addMedia(song.id,f)}}/></label>
      {!!song.lines.length&&<div className="vnm-bar"><label>Intro (s) <input type="number" min="0" value={cfg.intro} onChange={e=>save({...cfg,intro:Math.max(0,Number(e.target.value)||0)})}/></label><label>Trễ lời (s) <input type="number" step=".25" value={cfg.offset} onChange={e=>save({...cfg,offset:Number(e.target.value)||0})}/></label><button type="button" onClick={mark}>Ghi mốc M ({Object.keys(cfg.marks).length}/{song.lines.length})</button><button type="button" onClick={()=>save({...cfg,marks:{}})}>Xóa mốc</button></div>}
      {song.compilation&&<p>Bài số 12 trong tuyển tập. Chưa xác minh mốc: <input aria-label="Mốc bắt đầu giây" type="number" min="0" value={cfg.start} onChange={e=>save({...cfg,start:Math.max(0,Number(e.target.value)||0)})}/><button type="button" onClick={()=>{if(video.current)video.current.currentTime=cfg.start;else player.current?.seekTo(cfg.start,true)}}>Đến mốc</button></p>}</details></>}
      <p role="status">{message}</p></section></div></div>;
}

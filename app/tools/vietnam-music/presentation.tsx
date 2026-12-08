"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { defaults, lineAt, localNames, normalizeTiming, orderedIds, readProgram, readTimings } from "./presentation-model";
import type { Song, Timing } from "./presentation-model";
import "./presentation.css";

type Player = { destroy(): void; playVideo(): void; pauseVideo(): void; seekTo(t: number, allow: boolean): void; getCurrentTime(): number; getDuration(): number };
type YoutubeAPI = { Player: new (target: HTMLElement, options: { videoId: string; playerVars: Record<string, string | number>; events: { onError: (event: { data: number }) => void; onStateChange: (event: { data: number }) => void } }) => Player };
type YoutubeWindow = Window & { YT?: YoutubeAPI; onYouTubeIframeAPIReady?: () => void };
const storageBase = "am:vn-music:v1:";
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
  const song=songs[index], songId=song?.id, src=song?media[song.id]:undefined;
  const cfg=(songId?timings[songId]:undefined)??defaults();
  const [onlineId,setOnlineId]=useState<string|null>(null);
  const [loaded,setLoaded]=useState(false);
  const online=!!songId && !song?.media && !src && onlineId===songId;
  const count=songs.length;
  const selectSong=useCallback((next:number)=>{
    setIndex(next);setLine(-1);setFollow(false);setTime(0);setDuration(0);setPlaying(false);
    setOnlineId(null);setReady(false);
  },[]);
  const activeLine=follow?lineAt(cfg,song?.lines.length??0,duration,time):line;
  useEffect(()=>{
    const timer=window.setTimeout(()=>{
      try{setTimings(readTimings(JSON.parse(localStorage.getItem(key)??"{}")))}catch{setMessage("Không đọc được mốc lời đã lưu. Có thể nạp lại gói.")}
      try{const raw=localStorage.getItem(programKey);if(raw){setSongs(readProgram(JSON.parse(raw)));setMessage("Đã khôi phục chương trình; chọn lại MP4 nếu cần.")}}catch{setMessage("Gói đã lưu không hợp lệ. Hãy nạp lại program.json.")}
      setLoaded(true);
    },0);
    return()=>window.clearTimeout(timer);
  },[key,programKey]);
  useEffect(()=>{auto.current=autoNext},[autoNext]);
  useEffect(()=>()=>{Object.values(mediaUrls.current).forEach(url=>URL.revokeObjectURL(url));mediaUrls.current={}},[]);
  useEffect(()=>{
    if(!online)return;
    const w=window as YoutubeWindow;
    const scriptUrl="https://www.youtube.com/iframe_api";
    let script=document.querySelector<HTMLScriptElement>('script[src="'+scriptUrl+'"]');
    const onError=()=>{script?.remove();setMessage("Không tải được YouTube. Mở link riêng hoặc chọn video trên máy.");setOnlineId(null);};
    if(!script){script=document.createElement("script");script.src=scriptUrl;document.head.appendChild(script);}
    script.addEventListener("error",onError);
    const check=()=>{if(w.YT?.Player){setReady(true);window.clearInterval(timer);window.clearTimeout(deadline);}};
    const timer=window.setInterval(check,100);
    const deadline=window.setTimeout(onError,8000);
    return()=>{window.clearInterval(timer);window.clearTimeout(deadline);script?.removeEventListener("error",onError);};
  },[online]);
  useEffect(()=>{
    const w=window as YoutubeWindow; if(!songId||!online||!ready||!mount.current||!w.YT?.Player)return;
    const container=mount.current, target=document.createElement("div");container.replaceChildren(target);let live=true;
    const p=new w.YT.Player(target,{videoId:songId,playerVars:{origin:location.origin,playsinline:1,rel:0},events:{
      onError:e=>{if(live)setMessage("YouTube lỗi "+e.data+" — mở link riêng hoặc nạp video trên máy.")},
      onStateChange:e=>{if(!live)return;setPlaying(e.data===1);if(e.data===0&&auto.current&&index+1<count)selectSong(index+1)}
    }});player.current=p;
    return()=>{live=false;player.current=null;try{p.destroy()}catch{}container.replaceChildren()};
  },[songId,online,ready,index,count,selectSong]);
  useEffect(()=>{const t=window.setInterval(()=>{try{const v=video.current,p=player.current;if(v){setTime(v.currentTime||0);setDuration(Number.isFinite(v.duration)?v.duration:0);setPlaying(!v.paused)}else if(p){setTime(p.getCurrentTime()||0);setDuration(p.getDuration()||0)}}catch{}},180);return()=>clearInterval(t)},[]);
  useEffect(()=>{const change=()=>{if(!document.fullscreenElement)setPresent(false)};document.addEventListener("fullscreenchange",change);return()=>document.removeEventListener("fullscreenchange",change)},[]);
  function save(next:Timing){if(!song)return;const data={...timings,[song.id]:normalizeTiming(next,song.lines.length)};setTimings(data);try{localStorage.setItem(key,JSON.stringify(data))}catch{setMessage("Không lưu được mốc lời trên thiết bị này.")}}
  function move(delta:number){setFollow(false);setLine(Math.max(-1,Math.min((song?.lines.length??0)-1,activeLine+delta)))}
  function mark(){if(!song||activeLine<0||(!video.current&&!player.current))return;for(const [k,v] of Object.entries(cfg.marks)){if((+k<activeLine&&v>=time)||(+k>activeLine&&v<=time)){setMessage("Mốc phải tăng dần theo câu.");return}}save({...cfg,marks:{...cfg.marks,[activeLine]:Math.round(time*100)/100}});move(1)}
  useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape"&&present){void fullscreen();return;}if(e.repeat||/INPUT|TEXTAREA|SELECT|BUTTON/.test((e.target as HTMLElement)?.tagName??""))return;if(e.key==="ArrowRight"||e.key==="ArrowLeft"){if(song?.lines.length){e.preventDefault();move(e.key==="ArrowRight"?1:-1)}}if(e.key.toLowerCase()==="m")mark()};document.addEventListener("keydown",onKey);return()=>document.removeEventListener("keydown",onKey)});
  async function importProgram(file:File){try{if(file.size>2_000_000)throw new Error("Gói quá lớn");const data=readProgram(JSON.parse(await file.text()));setSongs(data);selectSong(0);try{localStorage.setItem(programKey,JSON.stringify(data));setMessage("Đã nạp đủ 8 tiết mục và 156 dòng. Chọn hai MP4 mở đầu.")}catch{setMessage("Đã nạp chương trình cho phiên này nhưng thiết bị không cho lưu.")}}catch(e){setMessage(e instanceof Error?e.message:"Không đọc được gói")}}
  function addMedia(id:string,file:File){if(!file.type.startsWith("video/")&&!file.type.startsWith("audio/")&&!/\.(mp4|webm|mp3|m4a)$/i.test(file.name)){setMessage("Chọn video hoặc audio hợp lệ.");return}if(mediaUrls.current[id])URL.revokeObjectURL(mediaUrls.current[id]);const url=URL.createObjectURL(file);mediaUrls.current[id]=url;setMedia({...mediaUrls.current});setMessage("Đã nạp nguồn trên máy; kiểm tra lại mốc lời nếu đổi bản nhạc.")}
  function play(){try{const v=video.current,p=player.current;if(v){if(v.paused){void v.play().catch(()=>setMessage("Bấm phát trên video."));}else v.pause()}else if(p){if(playing)p.pauseVideo();else p.playVideo()}}catch{setMessage("Bộ phát chưa sẵn sàng.")}}
  async function fullscreen(){if(present){setPresent(false);if(document.fullscreenElement&&typeof document.exitFullscreen==="function")await document.exitFullscreen().catch(()=>{});return}setPresent(true);if(typeof root.current?.requestFullscreen==="function")await root.current.requestFullscreen().catch(()=>{})}
  const current=song?.lines[activeLine];
  return <div ref={root} className={"vnm-root"+(present?" vnm-present":"")}>
    <header><div><small>VIỆT NAM · РОССИЯ</small><h1>Giai điệu Việt Nam · Мелодии Вьетнама</h1></div><div className="vnm-bar"><Link href="/">App-Management</Link><button type="button" onClick={()=>void fullscreen()}>{present?"Thoát trình chiếu":"Trình chiếu"}</button></div></header>
    <div className="vnm-setup"><label>Gói chương trình <input type="file" disabled={!loaded} accept=".json,application/json" onChange={e=>{const f=e.target.files?.[0];if(f)void importProgram(f)}} /></label>{localNames.map((name,i)=><label key={name}>{i===0?"Bác Hồ – người Nga hát":"Bác Hồ – người Việt hát"} <input type="file" accept="video/*,.mp4" onChange={e=>{const f=e.target.files?.[0];if(f)addMedia(orderedIds[i],f)}}/>{media[orderedIds[i]]?" ✓":""}</label>)}</div>
    <div className="vnm-grid"><aside>{songs.map((s,i)=><button type="button" key={s.id} aria-current={index===i} onClick={()=>{if(index!==i)selectSong(i)}}><strong>{i+1}. {s.title}</strong><small>{s.ru}</small></button>)}</aside>
      <section><div className="vnm-bar"><button type="button" disabled={index<=0} onClick={()=>selectSong(index-1)}>‹ Bài trước</button><button type="button" disabled={index>=songs.length-1} onClick={()=>selectSong(index+1)}>Bài sau ›</button><strong>{songs.length?index+1+" / 8 · ":""}{song?.title}</strong></div>
      {song&&<><div className={"vnm-media"+(!song.lines.length?" vnm-no-lyrics":"")}>{src?<video key={src} ref={video} src={src} controls playsInline onError={()=>setMessage("Thiết bị không phát được tệp này. Chọn MP4 tương thích khác.")} onEnded={()=>{if(auto.current&&index+1<count)selectSong(index+1)}}/>:song.media?<span>Chọn MP4 mở đầu trong phần chuẩn bị.</span>:online?<div ref={mount}/>:<button type="button" onClick={()=>setOnlineId(song.id)}>Nạp bộ phát YouTube</button>}</div>
      <div className="vnm-bar"><button type="button" disabled={!src&&(!online||!ready)} onClick={play}>Phát / Dừng</button><span>{fmt(time)} / {fmt(duration)}</span><label><input type="checkbox" checked={autoNext} onChange={e=>setAutoNext(e.target.checked)}/> Chuyển mục khi hết video</label>{!song.media&&<a target="_blank" rel="noopener noreferrer" href={"https://www.youtube.com/watch?v="+song.id}>YouTube ↗</a>}</div>
      {song.lines.length>0&&<><div className="vnm-caption">{current?<>{langs.vi&&<div className="vnm-vi">{current.vi}</div>}{langs.ru&&<div className="vnm-ru">{current.ru}</div>}{langs.en&&<div className="vnm-en">{current.en}</div>}</>:<small>♫ Nhạc dạo / Вступление</small>}</div><div className="vnm-bar"><button type="button" onClick={()=>move(-1)}>← Câu trước</button><button type="button" onClick={()=>move(1)}>Câu sau →</button><label><input type="checkbox" checked={follow} onChange={e=>setFollow(e.target.checked)}/> Tự chạy (ước tính)</label>{(["vi","ru","en"] as const).map(k=><label key={k}><input type="checkbox" checked={langs[k]} onChange={e=>setLangs(x=>({...x,[k]:e.target.checked}))}/>{k.toUpperCase()}</label>)}</div><div className="vnm-lines">{song.lines.map((l,i)=><button type="button" key={i} aria-current={i===activeLine} onClick={()=>{setFollow(false);setLine(i)}}>{i+1}. {l.vi}<small>{l.ru}</small></button>)}</div></>}
      <details><summary>Chuẩn bị & căn lời</summary><label>Video trên máy <input type="file" accept="video/*,audio/*" onChange={e=>{const f=e.target.files?.[0];if(f)addMedia(song.id,f)}}/></label>
      {!!song.lines.length&&<div className="vnm-bar"><label>Intro (s) <input type="number" min="0" value={cfg.intro} onChange={e=>save({...cfg,intro:Math.max(0,Number(e.target.value)||0)})}/></label><label>Trễ lời (s) <input type="number" step=".25" value={cfg.offset} onChange={e=>save({...cfg,offset:Number(e.target.value)||0})}/></label><button type="button" onClick={mark}>Ghi mốc M ({Object.keys(cfg.marks).length}/{song.lines.length})</button><button type="button" onClick={()=>save({...cfg,marks:{}})}>Xóa mốc</button></div>}
      {song.compilation&&<p>Bài số 12 trong tuyển tập. Chưa xác minh mốc: <input aria-label="Mốc bắt đầu giây" type="number" min="0" value={cfg.start} onChange={e=>save({...cfg,start:Math.max(0,Number(e.target.value)||0)})}/><button type="button" onClick={()=>{const v=video.current,p=player.current;if(v&&Number.isFinite(v.duration))v.currentTime=Math.min(v.duration,cfg.start);else if(p)p.seekTo(cfg.start,true);else setMessage("Nạp và phát video trước khi đến mốc.")}}>Đến mốc</button></p>}</details></>}
      <p role="status">{message}</p></section></div></div>;
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { defaults, automaticCaption, videoOpeningSeconds, localNames, normalizeTiming, orderedIds, readProgram, readTimings, starterProgram, readPlayOrder, movePlayOrder, adjacentTrack } from "./presentation-model";
import type { Song, Timing } from "./presentation-model";
import { localMedia } from "./device-media";
import "./presentation.css";
import {Entertainment} from "./entertainment";
import {EntertainmentThemePicker,useEntertainmentTheme} from "./entertainment-theme";
import type {Change} from "./entertainment-model";
import type {LibraryReply} from "./entertainment-d1";

type Player = { destroy(): void; playVideo(): void; pauseVideo(): void; seekTo(t: number, allow: boolean): void; getCurrentTime(): number; getDuration(): number };
type YoutubeAPI = { Player: new (target: HTMLElement, options: { videoId: string; playerVars: Record<string, string | number>; events: { onReady: () => void; onError: (event: { data: number }) => void; onStateChange: (event: { data: number }) => void } }) => Player };
type YoutubeWindow = Window & { YT?: YoutubeAPI; onYouTubeIframeAPIReady?: () => void };
const storageBase = "am:vn-music:v1:";
const fmt = (n: number) => Math.floor(Math.max(0,n)/60) + ":" + String(Math.floor(Math.max(0,n)%60)).padStart(2,"0");

export default function Presentation({storageScope,initialProgram,saveProgram,entertainmentAccess}: {storageScope:string; initialProgram?:Song[]; saveProgram?:(json:string)=>Promise<boolean>; entertainmentAccess?:(change?:Change)=>Promise<LibraryReply>}) {
  const key=storageBase+storageScope+":timing", programKey=storageBase+storageScope+":program", orderKey=storageBase+storageScope+":play-order";
  const [songs,setSongs]=useState<Song[]>(()=>initialProgram??starterProgram()), [index,setIndex]=useState(0), [line,setLine]=useState(-1);
  const [media,setMedia]=useState<Record<string,string>>({}), [timings,setTimings]=useState<Record<string,Timing>>({});
  const [ready,setReady]=useState(false), [time,setTime]=useState(0), [duration,setDuration]=useState(0), [playing,setPlaying]=useState(false);
  const [lyricMode,setLyricMode]=useState<"auto"|"manual">("auto"), [present,setPresent]=useState(false), [autoNext,setAutoNext]=useState(true);
  const [playlistOpen,setPlaylistOpen]=useState(true), [sorting,setSorting]=useState(false);
  const [order,setOrder]=useState(()=>readPlayOrder(null)), [startLocal,setStartLocal]=useState(false);
  const [langs,setLangs]=useState({vi:true,ru:true,en:true}), [message,setMessage]=useState("");
  const [libraryPlaying,setLibraryPlaying]=useState(false);
  const appearance=useEntertainmentTheme(storageScope);
  const root=useRef<HTMLDivElement>(null), mount=useRef<HTMLDivElement>(null), video=useRef<HTMLVideoElement>(null), player=useRef<Player|null>(null);
  const mediaUrls=useRef<Record<string,string>>({}), auto=useRef(true);
  const [useLocalVietnamese,setUseLocalVietnamese]=useState(false);
  const song=songs[index], songId=song?.id;
  const localSource=songId?media[songId]:undefined;
  const src=songId==="local-vi"&&!useLocalVietnamese?undefined:localSource;
  const cfg=(songId?timings[songId]:undefined)??defaults();
  const [onlineId,setOnlineId]=useState<string|null>(null);
  const [loaded,setLoaded]=useState(false), [playerReady,setPlayerReady]=useState(false);
  const onlineVideoId=song?.videoId;
  const online=!!onlineVideoId && !src && onlineId===songId;
  const count=songs.length;
  const previous=adjacentTrack(order,index,-1), next=adjacentTrack(order,index,1);
  const selectSong=useCallback((target:number,start=false)=>{
    setIndex(target);setLine(-1);setLyricMode("auto");setTime(0);setDuration(0);setPlaying(false);
    setOnlineId(start?songs[target]?.id??null:null);setStartLocal(start);setReady(false);setPlayerReady(false);setUseLocalVietnamese(false);
  },[songs]);
  const nextTrack=useRef<number|undefined>(undefined);
  useEffect(()=>{nextTrack.current=next},[next]);
  const finishTrack=useCallback(()=>{
    const target=nextTrack.current;
    if(auto.current&&target!==undefined)selectSong(target,true);
  },[selectSong]);
  const cue=online?song?.cue:undefined;
  const opening=videoOpeningSeconds(src?undefined:onlineVideoId);
  const automatic=automaticCaption(cfg,song?.lines??[],cue,duration,time,online?onlineVideoId:undefined);
  const activeLine=lyricMode==="manual"?line:automatic.index;
  useEffect(()=>{
    const timer=window.setTimeout(()=>{
      try{setTimings(readTimings(JSON.parse(localStorage.getItem(key)??"{}")))}catch{setMessage("Không đọc được mốc lời đã lưu. Có thể nạp lại gói.")}
      try{const raw=localStorage.getItem(programKey);if(raw&&!initialProgram){setSongs(readProgram(JSON.parse(raw)));setMessage("")}}catch{setMessage("Gói trên máy không đọc được. Đang dùng chương trình mặc định.")}
      try{const saved=readPlayOrder(JSON.parse(localStorage.getItem(orderKey)??"null"));setOrder(saved);setIndex(saved[0]);}catch{}
      setLoaded(true);
    },0);
    return()=>window.clearTimeout(timer);
  },[key,programKey,orderKey,initialProgram]);
  useEffect(()=>{auto.current=autoNext},[autoNext]);
  useEffect(()=>{
    let live=true;
    for(const id of orderedIds) void localMedia(storageScope,id).then(blob=>{
      if(!live||!blob||mediaUrls.current[id])return;
      mediaUrls.current[id]=URL.createObjectURL(blob);
      setMedia({...mediaUrls.current});
    }).catch(()=>{});
    return()=>{live=false;Object.values(mediaUrls.current).forEach(url=>URL.revokeObjectURL(url));mediaUrls.current={}};
  },[storageScope]);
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
  },[online,onlineVideoId]);
  useEffect(()=>{
    const w=window as YoutubeWindow; if(!onlineVideoId||!online||!ready||!mount.current||!w.YT?.Player)return;
    const container=mount.current, target=document.createElement("div");container.replaceChildren(target);let live=true;
    const p=new w.YT.Player(target,{videoId: onlineVideoId,playerVars:{origin:location.origin,playsinline:1,autoplay:1,rel:0},events:{
      onReady:()=>{if(live)setPlayerReady(true)},
      onError:e=>{if(live){setPlayerReady(false);setOnlineId(null);setMessage("YouTube lỗi "+e.data+". Mở link riêng hoặc dùng nguồn trên máy.")}},
      onStateChange:e=>{if(!live)return;setPlaying(e.data===1);if(e.data===0)finishTrack()}
    }});player.current=p;
    return()=>{live=false;player.current=null;try{p.destroy()}catch{}container.replaceChildren()};
  },[onlineVideoId,online,ready,finishTrack]);
  useEffect(()=>{const t=window.setInterval(()=>{try{const v=video.current,p=player.current;if(v){setTime(v.currentTime||0);setDuration(Number.isFinite(v.duration)?v.duration:0);setPlaying(!v.paused)}else if(p){setTime(p.getCurrentTime()||0);setDuration(p.getDuration()||0)}}catch{}},180);return()=>clearInterval(t)},[]);
  useEffect(()=>{const change=()=>{if(!document.fullscreenElement)setPresent(false)};document.addEventListener("fullscreenchange",change);return()=>document.removeEventListener("fullscreenchange",change)},[]);
  function save(next:Timing){if(!song)return;const data={...timings,[song.id]:normalizeTiming(next,song.lines.length)};setTimings(data);try{localStorage.setItem(key,JSON.stringify(data))}catch{setMessage("Không lưu được mốc lời trên thiết bị này.")}}
  function move(delta:number){setLyricMode("manual");setLine(Math.max(-1,Math.min((song?.lines.length??0)-1,activeLine+delta)))}
  function mark(){if(!song||activeLine<0||(!video.current&&!player.current))return;if(activeLine===0&&opening!==undefined){setMessage("Câu đầu đã dùng mốc của video này.");return;}for(const [k,v] of Object.entries(cfg.marks)){if((+k<activeLine&&v>=time)||(+k>activeLine&&v<=time)){setMessage("Mốc phải tăng dần theo câu.");return}}save({...cfg,marks:{...cfg.marks,[activeLine]:Math.round(time*100)/100}});move(1)}
  useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape"&&present){void fullscreen();return;}if(libraryPlaying||document.querySelector(".ent-dialog[open]")||e.repeat||/INPUT|TEXTAREA|SELECT|BUTTON/.test((e.target as HTMLElement)?.tagName??""))return;if(e.key==="ArrowRight"||e.key==="ArrowLeft"){if(song?.lines.length){e.preventDefault();move(e.key==="ArrowRight"?1:-1)}}if(e.key.toLowerCase()==="m")mark()};document.addEventListener("keydown",onKey);return()=>document.removeEventListener("keydown",onKey)});
  async function importProgram(file:File){try{if(file.size>2_000_000)throw new Error("Gói quá lớn");const data=readProgram(JSON.parse(await file.text()));setSongs(data);selectSong(order[0]);try{localStorage.setItem(programKey,JSON.stringify(data));if(!saveProgram){setMessage("Đã nạp gói lời trên thiết bị.");return}
    try{const saved=await saveProgram(JSON.stringify(data));setMessage(saved?"Đã lưu lời trên tài khoản. Mở từ thiết bị khác vẫn xem được.":"Chưa lưu được lên tài khoản; gói đang có trên thiết bị này.")}catch{setMessage("Chưa lưu được lên tài khoản; gói đang có trên thiết bị này.")}}catch{setMessage("Đã nạp chương trình cho phiên này nhưng thiết bị không cho lưu.")}}catch(e){setMessage(e instanceof Error?e.message:"Không đọc được gói")}}
  async function addMedia(id:string,file:File){if(!file.type.startsWith("video/")&&!file.type.startsWith("audio/")&&!/\.(mp4|webm|mp3|m4a)$/i.test(file.name)){setMessage("Chọn video hoặc audio hợp lệ.");return}if(mediaUrls.current[id])URL.revokeObjectURL(mediaUrls.current[id]);const url=URL.createObjectURL(file);mediaUrls.current[id]=url;setMedia({...mediaUrls.current});try{await localMedia(storageScope,id,file);setMessage("Đã lưu nguồn nhạc trên thiết bị này.")}catch{setMessage("Phát được trong phiên này, nhưng thiết bị không lưu được tệp.")}}
  function play(){try{const v=video.current,p=player.current;if(v){if(v.paused){void v.play().catch(()=>setMessage("Bấm phát trên video."));}else v.pause()}else if(p){if(playing)p.pauseVideo();else p.playVideo()}}catch{setMessage("Bộ phát chưa sẵn sàng.")}}
  async function fullscreen(){if(present){setPresent(false);if(document.fullscreenElement&&typeof document.exitFullscreen==="function")await document.exitFullscreen().catch(()=>{});return}setPresent(true);if(typeof root.current?.requestFullscreen==="function")await root.current.requestFullscreen().catch(()=>{})}
  function seek(t:number){const v=video.current,p=player.current;if(v&&duration>0)v.currentTime=t;else if(p&&duration>0)p.seekTo(t,true);else return;setTime(t);}
  async function clearMedia(id:string){
    try{await localMedia(storageScope,id,null);}catch{setMessage("Chưa gỡ được tệp đã lưu.");return;}
    if(mediaUrls.current[id])URL.revokeObjectURL(mediaUrls.current[id]);
    delete mediaUrls.current[id];setMedia({...mediaUrls.current});
    setDuration(0);setTime(0);setPlaying(false);
  }
  function changeOrder(value:number[]){
    setOrder(value);
    try{localStorage.setItem(orderKey,JSON.stringify(value));}catch{setMessage("Chưa lưu được thứ tự trên thiết bị này.")}
  }
  const current=song?.lines[activeLine];
  const estimated=lyricMode==="auto"&&automatic.source==="estimated";
  const captionNote=lyricMode==="manual"?"Bấm Câu sau để mở lời":duration<=0?"Lời sẽ tự chạy khi phát":"♫ Đoạn nhạc không lời";
  return <div ref={root} className={"vnm-root"+(present?" vnm-present":"")} data-ent-theme={appearance.theme} style={appearance.style}>
    <header><div><small>APP-MANAGEMENT · THƯ VIỆN RIÊNG</small><h1>{present?"Giai điệu Việt Nam":"Giải trí"}</h1></div><div className="vnm-bar"><Link href="/">App-Management</Link>{!present&&<EntertainmentThemePicker theme={appearance.theme} choose={appearance.choose} saved={appearance.saved}/>}{!present&&!libraryPlaying&&<button type="button" aria-controls="vnm-playlist" aria-expanded={playlistOpen} onClick={()=>setPlaylistOpen(v=>!v)}>{playlistOpen?"Thu gọn danh sách":"Mở danh sách phát"}</button>}{!libraryPlaying&&<button type="button" onClick={()=>void fullscreen()}>{present?"Thoát trình chiếu":"Trình chiếu"}</button>}</div></header>
    {!present&&<Entertainment storageScope={storageScope} access={entertainmentAccess} showMusic={()=>setLibraryPlaying(false)} onLibraryPlay={()=>{video.current?.pause();try{player.current?.pauseVideo()}catch{}setLibraryPlaying(true)}} oldSource={!libraryPlaying&&song?.videoId&&!src&&playerReady?{url:"https://www.youtube.com/watch?v="+song.videoId,name:song.title,position:()=>time}:undefined}/>}
    <div hidden={libraryPlaying} className="ent-legacy">
    <details className="vnm-setup"><summary>Quản lý nội dung &amp; tệp nhạc</summary><label>Gói chương trình <input type="file" disabled={!loaded} accept=".json,application/json" onChange={e=>{const f=e.target.files?.[0];if(f)void importProgram(f)}} /></label>{localNames.map((name,i)=><div key={name}><label>{i===0?"Bác Hồ – người Nga hát":"Bác Hồ – người Việt hát"} <input type="file" accept="video/*,.mp4" onChange={e=>{const f=e.target.files?.[0];if(f)void addMedia(orderedIds[i],f)}}/>{media[orderedIds[i]]?" ✓":""}</label><button type="button" onClick={()=>selectSong(i)}>Mở video {i+1}</button></div>)}</details>
    <div className={"vnm-grid"+(!playlistOpen?" vnm-playlist-collapsed":"")}><aside id="vnm-playlist" hidden={!playlistOpen} aria-label="Danh sách phát"><div className="vnm-list-heading"><h2>Giai điệu Việt Nam</h2><button type="button" aria-pressed={sorting} onClick={()=>setSorting(v=>!v)}>{sorting?"Xong":"Đổi thứ tự"}</button></div>{sorting&&<button type="button" onClick={()=>changeOrder(readPlayOrder(null))}>Khôi phục thứ tự mặc định</button>}<div className="vnm-tiles">{order.map((track,i)=>{const s=songs[track];return <div className="vnm-track" key={s.id}><button type="button" aria-current={index===track} onClick={()=>{if(index!==track)selectSong(track)}}><span aria-hidden="true" className="vnm-index">{String(i+1).padStart(2,"0")}</span><strong>{s.title}</strong><small>{track===0?"Bản tiếng Nga · MP4":s.ru}</small></button>{sorting&&<div className="vnm-order-actions"><button type="button" disabled={i===0} aria-label={"Đưa lên: "+s.title} onClick={()=>changeOrder(movePlayOrder(order,track,-1))}>↑ Lên</button><button type="button" disabled={i===count-1} aria-label={"Đưa xuống: "+s.title} onClick={()=>changeOrder(movePlayOrder(order,track,1))}>↓ Xuống</button></div>}</div>})}</div></aside>
      <section className="vnm-main"><div className="vnm-now"><small>{(src||song?.media?"VIDEO TRÊN MÁY":"YOUTUBE")+` · ${order.indexOf(index)+1} / ${count}`}</small><h2>{song?.title}</h2><p>{song?.ru}</p></div><div className="vnm-bar"><button type="button" disabled={previous===undefined} onClick={()=>{if(previous!==undefined)selectSong(previous)}}>‹ Bài trước</button><button type="button" disabled={next===undefined} onClick={()=>{if(next!==undefined)selectSong(next)}}>Bài sau ›</button></div>
      {song&&<><div className="vnm-stage"><div className="vnm-stage-rail"><span><i aria-hidden="true"/> GIAI ĐIỆU VIỆT NAM</span><span>{present?"TRÌNH CHIẾU":`TIẾT MỤC ${String(order.indexOf(index)+1).padStart(2,"0")}`}</span></div><div className={"vnm-media"+(!song.lines.length?" vnm-no-lyrics":"")}>{src?<video key={src} ref={video} src={src} controls playsInline autoPlay={startLocal} onError={()=>setMessage("Thiết bị không phát được tệp này. Chọn MP4 tương thích khác.")} onEnded={finishTrack}/>:song.media?<label className="vnm-media-import">Chưa có video trên thiết bị · Chọn MP4<input type="file" accept="video/*,.mp4" onChange={e=>{const f=e.target.files?.[0];if(f)void addMedia(song.id,f)}}/></label>:online?<div ref={mount}/>:<button type="button" onClick={()=>setOnlineId(song.id)}>▶ Phát từ YouTube</button>}</div>{song.lines.length>0&&<div className="vnm-caption" aria-label="Lời bài hát">{estimated&&<span className="vnm-caption-estimate">{opening===undefined?"Ước tính · chưa căn theo bản thu":`Câu đầu ${fmt(opening)} · các câu sau ước tính`}</span>}{current?<>{langs.vi&&<div className="vnm-vi">{current.vi}</div>}{langs.ru&&<div className="vnm-ru">{current.ru}</div>}{langs.en&&<div className="vnm-en">{current.en}</div>}</>:<small>{captionNote}</small>}</div>}</div>
      <div className="vnm-bar vnm-player-controls"><button type="button" disabled={!src&&(!online||!playerReady)} onClick={play}>{playing?"Tạm dừng":"Phát"}</button><span>{fmt(time)} / {fmt(duration)}</span><input aria-label="Vị trí phát" type="range" min="0" max={duration||1} step=".1" value={Math.min(time,duration)} disabled={!duration} onChange={e=>seek(Number(e.target.value))}/><label><input type="checkbox" checked={autoNext} onChange={e=>setAutoNext(e.target.checked)}/> Chuyển mục khi hết video</label>{onlineVideoId&&<a target="_blank" rel="noopener noreferrer" href={"https://www.youtube.com/watch?v="+onlineVideoId}>YouTube ↗</a>}</div>
      {song.id==="local-vi"&&!song.lines.length&&<p>Chưa có lời đồng bộ cho bản thu này.</p>}
      {song.lines.length>0&&<><div className="vnm-bar"><button type="button" onClick={()=>move(-1)}>← Câu trước</button><button type="button" onClick={()=>move(1)}>Câu sau →</button><label>Chế độ lời <select value={lyricMode} onChange={e=>setLyricMode(e.target.value as typeof lyricMode)}><option value="auto">Tự chạy</option><option value="manual">Chuyển câu bằng tay</option></select></label>{(["vi","ru","en"] as const).map(k=><label key={k}><input type="checkbox" checked={langs[k]} onChange={e=>setLangs(x=>({...x,[k]:e.target.checked}))}/>{k.toUpperCase()}</label>)}</div><details className="vnm-transcript"><summary>Xem toàn bộ lời</summary><div className="vnm-lines">{song.lines.map((l,i)=><button type="button" key={i} aria-current={i===activeLine} onClick={()=>{setLyricMode("manual");setLine(i)}}>{i+1}. {l.vi}<small>{l.ru}</small></button>)}</div></details></>}
      <details><summary>Đổi nguồn &amp; căn lời</summary><label>Video trên máy <input type="file" accept="video/*,audio/*" onChange={e=>{const f=e.target.files?.[0];if(f)void addMedia(song.id,f)}}/></label>{song.id==="local-vi"&&localSource&&<button type="button" onClick={()=>{setOnlineId(null);setReady(false);setPlayerReady(false);setTime(0);setDuration(0);setPlaying(false);setUseLocalVietnamese(v=>!v)}}>{useLocalVietnamese?"Dùng lại bản YouTube":"Dùng tệp tiếng Việt trên máy"}</button>}{localSource&&<button type="button" onClick={()=>void clearMedia(song.id)}>Gỡ tệp khỏi thiết bị</button>}
      {!!song.lines.length&&<div className="vnm-bar"><label>Mốc vào lời (s) <input type="number" min="0" readOnly={opening!==undefined} value={opening??cfg.intro} onChange={e=>save({...cfg,intro:Math.max(0,Number(e.target.value)||0)})}/></label><label>Trễ lời (s) <input type="number" step=".25" value={cfg.offset} onChange={e=>save({...cfg,offset:Number(e.target.value)||0})}/></label><button type="button" onClick={mark}>Ghi mốc M ({Object.keys(cfg.marks).length}/{song.lines.length})</button><button type="button" onClick={()=>save({...cfg,marks:{}})}>Xóa mốc</button></div>}
      {song.compilation&&<p>Bài số 12 trong tuyển tập. Chưa xác minh mốc: <input aria-label="Mốc bắt đầu giây" type="number" min="0" value={cfg.start} onChange={e=>save({...cfg,start:Math.max(0,Number(e.target.value)||0)})}/><button type="button" onClick={()=>{const v=video.current,p=player.current;if(v&&Number.isFinite(v.duration))v.currentTime=Math.min(v.duration,cfg.start);else if(p)p.seekTo(cfg.start,true);else setMessage("Nạp và phát video trước khi đến mốc.")}}>Đến mốc</button></p>}</details></>}
      <p role="status">{message}</p></section></div></div></div>;
}

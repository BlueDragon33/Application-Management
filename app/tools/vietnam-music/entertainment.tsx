"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import type {LibraryReply} from "./entertainment-d1";
import {allGroups,emptyLibrary,groupsAt,lookup,parseMedia,suggestGroup,type Change,type Entry,type Moment} from "./entertainment-model";
import "./entertainment.css";

type Player={destroy():void;seekTo(t:number,a:boolean):void;getCurrentTime():number;playVideo():void};
type YT={Player:new (node:HTMLElement,options:{videoId:string;playerVars:Record<string,string|number>;events:{onReady:()=>void;onError:()=>void;onStateChange:(e:{data:number})=>void}})=>Player};
const clock=(s:number)=>Math.floor(s/60)+":"+String(Math.floor(s%60)).padStart(2,"0");
const id=()=>crypto.randomUUID();
const quick=[["","Tất cả"],["later","Xem sau"],["favorites","Đã thích"],["preferred","Chủ đề ưa thích"]] as const;
type Form="none"|"link"|"group"|"moment";

export function Entertainment({access,oldSource,showMusic,onLibraryPlay,storageScope,compact=false,libraryRequest,onCount}:{
 access?:(change?:Change)=>Promise<LibraryReply>;
 oldSource?:{url:string;name:string;position:()=>number};
 showMusic:()=>void;
 onLibraryPlay:()=>void;
 storageScope:string;
 compact?:boolean;
 libraryRequest?:number;
 onCount?:(count:number)=>void;
}){
 const [library,setLibrary]=useState(emptyLibrary),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState("");
 const [panel,setPanel]=useState<"library"|"settings"|null>(null),[form,setForm]=useState<Form>("none"),[group,setGroup]=useState(""),[query,setQuery]=useState("");
 const [name,setName]=useState(""),[url,setUrl]=useState(""),[tag,setTag]=useState("other"),[later,setLater]=useState(false),[start,setStart]=useState(0),[end,setEnd]=useState(""),[groupEdit,setGroupEdit]=useState("");
 const [selected,setSelected]=useState<Entry|null>(null),[current,setCurrent]=useState(0),[playing,setPlaying]=useState(false),[failure,setFailure]=useState(false),[activeEnd,setActiveEnd]=useState<number|null>(null);
 const [groupParent,setGroupParent]=useState("");
 const [openExternalFirst,setOpenExternalFirst]=useState(false),[showSource,setShowSource]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null),mount=useRef<HTMLDivElement>(null),media=useRef<HTMLMediaElement|null>(null),yt=useRef<Player|null>(null);
 const writeLock=useRef(false),loadedRef=useRef(false),requestToken=useRef(0),queued=useRef({at:0,play:false}),syncAt=useRef(-1);
 const loopStart=useRef(0), loopEnd=useRef<number|null>(null);
 const activeSource=useRef<string|null>(null);
 const progressQueue=useRef(new Map<string,number>());
 const flushProgress=useRef<()=>void>(()=>{});
 const updateLoop=(end:number|null)=>{loopEnd.current=end;setActiveEnd(end);};
 const groupList=allGroups(library.custom), currentEntry=selected?library.entries[selected.url]??selected:null;
 const byId=new Map(groupList.map(x=>[x.id,x]));
 const breadcrumbs=[];for(let g=group,i=0;g&&i<14;i++){const node=byId.get(g);if(!node)break;breadcrumbs.unshift(node);g=node.parent;}
 const groups=groupsAt(library.custom,group);
 const results=lookup(library,group,query);
 function close(){setPanel(null);setForm("none");}
 async function refresh(){
  if(!access||writeLock.current)return;
  const token=++requestToken.current;
  try{const r=await access();if(token!==requestToken.current)return;
   if("data" in r){setLibrary(r.data);setLoaded(true);loadedRef.current=true;setStatus("");}else setStatus(r.error);
  }catch{if(token===requestToken.current)setStatus("Chưa tải được thư viện. Bấm thử lại.");}
 }
 function open(next:"library"|"settings"){setPanel(next);setForm("none");setGroup("");setQuery("");if(!loadedRef.current)void refresh();}
 // Bridge only the command from the Golden Cinema shell; the account library remains the sole writer.
 const openRef=useRef(open);
 useEffect(()=>{openRef.current=open;});
 useEffect(()=>{if(!libraryRequest)return;const t=window.setTimeout(()=>openRef.current("library"),0);return()=>window.clearTimeout(t);},[libraryRequest]);
 useEffect(()=>{if(loaded)onCount?.(Object.keys(library.entries).length);},[loaded,library.entries,onCount]);

 const write=useCallback(async (change:Change, background=false)=>{
  if(!access||writeLock.current)return null;
  writeLock.current=true;++requestToken.current;
  if(!background){setBusy(true);setStatus("");}
  try{const r=await access(change);if("data" in r){setLibrary(r.data);setLoaded(true);loadedRef.current=true;if(!background)setStatus("Đã lưu vào tài khoản.");return r.data;}
   setStatus(r.error);return null;
  }catch{setStatus("Chưa lưu lên tài khoản. Nội dung đang nhập vẫn giữ nguyên.");return null;}
  finally{writeLock.current=false;setBusy(false);queueMicrotask(()=>flushProgress.current());}
 },[access]);
 useEffect(()=>{
  flushProgress.current=()=>{
   if(writeLock.current)return;
   const next=progressQueue.current.entries().next().value;
   if(!next)return;
   const [url,at]=next;
   progressQueue.current.delete(url);
   void write({type:"progress",url,at},true);
  };
  return()=>{flushProgress.current=()=>{};};
 },[write]);
 const persistPosition=useCallback((url:string,at:number)=>{
  if(activeSource.current!==url||loopEnd.current!==null||!Number.isFinite(at))return;
  const second=Math.max(0,Math.floor(at));
  if(second===syncAt.current)return;
  syncAt.current=second;
  progressQueue.current.set(url,second);flushProgress.current();
 },[]);
 function persistBeforeLeaving(){
  if(!selected||!playing||showSource||failure)return;
  try {const reported=media.current?.currentTime??yt.current?.getCurrentTime();
    if(reported!==undefined)persistPosition(selected.url,reported);
  }catch{}
 }
 function returnToMusic(){
  persistBeforeLeaving();activeSource.current=null;setSelected(null);setPlaying(false);updateLoop(null);showMusic();
 }
 useEffect(()=>{
  const el=dialog.current;if(!el)return;
  if(panel&&!el.open)el.showModal();
  if(!panel&&el.open)el.close();
 },[panel]);
 useEffect(()=>{const t=window.setTimeout(()=>{try{setOpenExternalFirst(localStorage.getItem("am-entertainment-external-first:"+storageScope)==="1")}catch{}},0);return()=>window.clearTimeout(t)},[storageScope]);
 function groupDefault(){return byId.has(group)?group:"other";}
 function addLink(useCurrent=false){
  setPanel("library");if(!loadedRef.current)void refresh();
  setForm("link");setUrl(useCurrent?(currentEntry?.url??oldSource?.url??""):"");setName(useCurrent?(currentEntry?.name??oldSource?.name??""):"");setTag(groupDefault());setLater(false);
 }
 function saveMoment(){
   setPanel("library");if(!loadedRef.current)void refresh();
   const source=currentEntry??oldSource;
   if(!source)return;
   const at=currentEntry?current:oldSource?.position()??0;
   setForm("moment");setUrl(source.url);setName("");setTag(groupDefault());setStart(Math.floor(at));setEnd("");
 }
 async function submit(e:React.FormEvent){
  e.preventDefault();if(!access||writeLock.current)return;
  let result;
  if(form==="group")result=await write({type:"group",id:groupEdit||id(),name,parent:groupEdit?groupParent:(byId.has(group)?group:"")});
  if(form==="link")result=await write({type:"save",url,name,group:tag,later});
  if(form==="moment"){
   if(end!==""&&Number(end)<=start){setStatus("Giây kết thúc phải lớn hơn giây bắt đầu.");return;}
   const source=parseMedia(url);if(!source)return;
   if(!library.entries[source.url]){
    const saved=await write({type:"save",url,name:currentEntry?.name??oldSource?.name??"Video",group:tag});if(!saved)return;
   }
   result=await write({type:"moment",url,id:id(),label:name,at:start,end:end===""?undefined:Number(end),group:tag});
  }
  if(result){setForm("none");if(form==="link"){setGroup(later?"later":tag);setQuery("");}}
 }
 function move(t:number,play=false){
  queued.current={at:t,play};setCurrent(t);
  const a=media.current;
  if(a&&a.readyState>0){try{a.currentTime=t;if(play)void a.play().catch(()=>{});}catch{}}
  const p=yt.current;try{if(p){p.seekTo(t,true);if(play)p.playVideo();}}catch{}
 }
 function select(e:Entry,moment?:Moment){
  persistBeforeLeaving();
  activeSource.current=e.url;
  setShowSource(false);
  if(e.kind==="link"||openExternalFirst){setShowSource(true);setStatus("Nguồn này mở ở tab riêng.");}
  setFailure(false);setPlaying(false);
  const t=moment?.at??e.progress??e.start;
  loopStart.current=moment?.at??0;updateLoop(moment?.end??null);
  syncAt.current=t;
  onLibraryPlay();
  if(selected?.url===e.url){move(t,true);close();return;}
  queued.current={at:t,play:true};setSelected(e);setCurrent(t);close();
 }
 useEffect(()=>{
  if(!selected||selected.kind!=="youtube"||showSource)return;
  let live=true, instance:Player|undefined;
  const host=mount.current;if(!host)return;
  const w=window as Window&{YT?:YT};
  if(!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')){
    const script=document.createElement("script");script.src="https://www.youtube.com/iframe_api";document.head.appendChild(script);
  }
  const end=window.setTimeout(()=>{if(!instance&&live)setFailure(true);window.clearInterval(wait);},8000);
  const wait=window.setInterval(()=>{
    if(!w.YT?.Player||instance||!live)return;
    const node=document.createElement("div");host.replaceChildren(node);
    instance=new w.YT.Player(node,{videoId:selected.videoId!,playerVars:{origin:location.origin,start:queued.current.at,autoplay:1,playsinline:1,rel:0},events:{
      onReady:()=>{if(live&&instance){yt.current=instance;instance.seekTo(queued.current.at,true);if(queued.current.play)instance.playVideo();}},
      onError:()=>{if(live){setFailure(true);setPlaying(false);}},
      onStateChange:e=>{if(live){setPlaying(e.data===1);if(e.data===2&&yt.current){try{persistPosition(selected.url,yt.current.getCurrentTime())}catch{}}}}
    }});
    window.clearInterval(wait);
  },80);
  const tick=window.setInterval(()=>{try{if(yt.current)setCurrent(Math.floor(yt.current.getCurrentTime()));}catch{}},250);
  return()=>{live=false;window.clearTimeout(end);window.clearInterval(wait);window.clearInterval(tick);yt.current=null;try{instance?.destroy();}catch{}host.replaceChildren();};
 },[selected,showSource,persistPosition]);
 useEffect(()=>{
   if(activeEnd!==null&&current>=activeEnd&&currentEntry){
     move(loopStart.current,true);
   }
 },[activeEnd,current,currentEntry]);
 useEffect(()=>{
   if(!playing||!selected||Math.abs(current-syncAt.current)<30||writeLock.current||activeEnd!==null)return;
   persistPosition(selected.url,current);
 },[playing,selected,current,activeEnd,persistPosition]);
 const suggestion=form==="link"?suggestGroup(name):"";
 const format=(e:Entry)=>e.kind==="youtube"?"YouTube":e.kind==="media"?"Tệp phát trực tiếp":"Link web";
 return <section className={compact?"ent-shell ent-cinema":"ent-shell"} aria-label="Thư viện Giải trí">
  {!compact&&<nav className="ent-tools" aria-label="Công cụ Giải trí">
   <button onClick={()=>open("library")}>Thư viện</button>
   <button onClick={()=>addLink()}>＋ Thêm link</button>
   {oldSource&&<button onClick={()=>addLink(true)}>☆ Lưu video</button>}
   <button onClick={()=>open("settings")}>⚙ Cài đặt</button>
   {((currentEntry?.kind!=="link"&&!showSource&&!failure&&currentEntry)||oldSource)&&<button onClick={()=>saveMoment()}>✦ Lưu khoảnh khắc</button>}
  </nav>}
  {currentEntry&&<div className="ent-player">
   <header><h2>{currentEntry.name}</h2><button onClick={returnToMusic}>Về Giai điệu Việt Nam</button></header>
   {!showSource&&!failure&&currentEntry.kind==="youtube"&&<div className="ent-frame" ref={mount} />}
   {!showSource&&!failure&&currentEntry.kind==="media"&&(
    /\.(mp3|m4a|ogg|wav|aac)$/i.test(new URL(currentEntry.url).pathname)
    ? <audio controls autoPlay preload="metadata" src={currentEntry.url} ref={el=>{media.current=el}} onLoadedMetadata={()=>move(queued.current.at,true)} onPlay={()=>setPlaying(true)} onPause={e=>{setPlaying(false);persistPosition(currentEntry.url,e.currentTarget.currentTime)}} onTimeUpdate={e=>setCurrent(Math.floor(e.currentTarget.currentTime))} onError={()=>setFailure(true)}/>
    : <video controls playsInline autoPlay preload="metadata" src={currentEntry.url} ref={el=>{media.current=el}} onLoadedMetadata={()=>move(queued.current.at,true)} onPlay={()=>setPlaying(true)} onPause={e=>{setPlaying(false);persistPosition(currentEntry.url,e.currentTarget.currentTime)}} onTimeUpdate={e=>setCurrent(Math.floor(e.currentTarget.currentTime))} onError={()=>setFailure(true)}/>)}
   {(showSource||failure)&&<p>{failure?"Nguồn không phát được trong app.":"Đang dùng chế độ mở nguồn gốc."} {currentEntry.kind!=="link"&&showSource&&<button onClick={()=>setShowSource(false)}>Phát trong app</button>}</p>}
   <div className="ent-tools"><a href={currentEntry.kind==="youtube"&&current>0?currentEntry.url+"&t="+current+"s":currentEntry.url} rel="noopener noreferrer" target="_blank">Mở nguồn gốc ↗</a>
    {currentEntry.kind!=="link"&&!showSource&&!failure&&<button onClick={()=>void write({type:"progress",url:currentEntry.url,at:current})}>Lưu vị trí {clock(current)}</button>}
    {activeEnd!==null&&<button onClick={()=>updateLoop(null)}>Tắt lặp đoạn</button>}</div>
   {currentEntry.moments.length>0&&<div className="ent-tools" aria-label="Mốc trên video">{currentEntry.moments.map(m=><button key={m.id} onClick={()=>{loopStart.current=m.at;updateLoop(m.end??null);move(m.at,true)}}>{clock(m.at)} · {m.label}</button>)}</div>}
   {status&& !panel&&<p role="status">{status}</p>}
  </div>}
  <dialog ref={dialog} className="ent-dialog" onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===e.currentTarget)close()}} aria-labelledby="ent-title">
   <div className="ent-panel">
    <header><h2 id="ent-title">{panel==="settings"?"Cài đặt Giải trí":"Thư viện của anh"}</h2><button onClick={close} aria-label="Đóng popup">✕</button></header>
    {panel==="settings"&&<p><label><input type="checkbox" checked={openExternalFirst} onChange={e=>{const v=e.target.checked;setOpenExternalFirst(v);try{localStorage.setItem("am-entertainment-external-first:"+storageScope,v?"1":"0")}catch{}}}/> Ưu tiên mở nguồn gốc trên thiết bị này</label><br/><small>Nút mở nguồn dùng trình duyệt đang mở. Muốn dùng Cốc Cốc, mở App-Management trong Cốc Cốc; web không tự đổi trình duyệt hay chặn quảng cáo của YouTube.</small></p>}
    {compact&&<div className="ent-tools" aria-label="Công cụ Giải trí">
      <button onClick={()=>open(panel==="settings"?"library":"settings")}>{panel==="settings"?"Thư viện":"Cài đặt Giải trí"}</button>
      {oldSource&&<button onClick={()=>addLink(true)}>☆ Lưu video</button>}
      {((currentEntry?.kind!=="link"&&!showSource&&!failure&&currentEntry)||oldSource)&&<button onClick={()=>saveMoment()}>✦ Lưu khoảnh khắc</button>}
    </div>}
    <div className="ent-tools"><button onClick={()=>{setGroup("");setForm("none")}}>Chủ đề</button>{breadcrumbs.map(x=><button key={x.id} onClick={()=>{setGroup(x.id);setForm("none")}}>{x.name}</button>)}</div>
    {form==="none"&&<>
     <div className="ent-tiles">{groups.map(g=><button key={g.id} onClick={()=>setGroup(g.id)}>{g.name} ›</button>)}</div>
     <div className="ent-tools">
      <button onClick={()=>{setForm("group");setName("");setGroupEdit("")}}>＋ Tạo nhóm</button>
      {library.custom.some(x=>x.id===group)&&<button onClick={()=>{setGroupEdit(group);setGroupParent(byId.get(group)?.parent??"");setName(byId.get(group)?.name??"");setForm("group")}}>Đổi tên / chuyển nhóm</button>}
      {byId.has(group)&&<button disabled={busy} onClick={()=>void write({type:"prefer",group,value:!library.favorites.includes(group)})}>{library.favorites.includes(group)?"Bỏ ưu tiên chủ đề":"★ Ưu tiên chủ đề này"}</button>}
      {panel==="library"&&<button onClick={()=>addLink()}>＋ Thêm link</button>}
     </div>
    </>}
    {form!=="none"&&<form className="ent-form" onSubmit={submit}>
     {form==="link"&&<><label>Link <input type="url" required maxLength={2048} value={url} onChange={e=>setUrl(e.target.value)}/></label>
     <button type="button" onClick={()=>void navigator.clipboard?.readText().then(setUrl).catch(()=>setStatus("Dùng Ctrl+V hoặc Dán trong ô Link."))}>Dán link</button></>}
     <label>{form==="group"?"Tên nhóm":form==="moment"?"Tên khoảnh khắc / ghi chú":"Tên video hoặc bài hát"} <input required maxLength={form==="group"?80:form==="moment"?120:160} value={name} onChange={e=>setName(e.target.value)}/></label>
     {form==="group"&&groupEdit&&<label>Chuyển vào <select aria-label="Chuyển vào" value={groupParent} onChange={e=>setGroupParent(e.target.value)}><option value="">Cấp cao nhất</option>{groupList.filter(g=>g.id!==groupEdit).map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
     {form!=="group"&&<label>Chủ đề <select aria-label="Chủ đề" value={tag} onChange={e=>setTag(e.target.value)}>{groupList.map(g=><option key={g.id} value={g.id}>{(byId.get(g.parent)?.name?byId.get(g.parent)!.name+" › ":"")+g.name}</option>)}</select></label>}
     {suggestion&&suggestion!==tag&&<button type="button" onClick={()=>setTag(suggestion)}>Gợi ý: {byId.get(suggestion)?.name}</button>}
     {form==="link"&&<label><input type="checkbox" checked={later} onChange={e=>setLater(e.target.checked)}/> Xem sau</label>}
     {form==="moment"&&<><label>Bắt đầu (giây) <input type="number" min={0} max={86400} required value={start} onChange={e=>setStart(Number(e.target.value))}/></label><label>Kết thúc (giây, không bắt buộc) <input type="number" min={0} max={86400} value={end} onChange={e=>setEnd(e.target.value)}/></label></>}
     <div className="ent-tools"><button type="submit" disabled={busy||!access}>{busy?"Đang lưu…":"Lưu"}</button><button type="button" onClick={()=>setForm("none")}>Hủy</button></div>
    </form>}
    {panel==="library"&&form==="none"&&<>
     <div className="ent-tools">{quick.map(([k,label])=><button key={k} aria-pressed={group===k} onClick={()=>setGroup(k)}>{label}</button>)}</div>
     <label className="ent-search">Tìm video hoặc khoảnh khắc <input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
     {loaded&&!results.length&&<p>Chưa có nội dung trong bộ lọc này.</p>}
     <div className="ent-result">{results.map(e=><article key={e.url}><button onClick={()=>select(e)}><strong>{e.name}</strong><small>{format(e)}{e.progress>0?" · Xem tiếp "+clock(e.progress):""}</small></button>
      <div className="ent-tools"><button disabled={busy} onClick={()=>void write({type:"favorite",url:e.url,value:!e.favorite})}>{e.favorite?"★ Đã thích":"☆ Thích"}</button><button disabled={busy} onClick={()=>void write({type:"later",url:e.url,value:!e.later})}>{e.later?"Bỏ xem sau":"Xem sau"}</button>
       <button onClick={()=>{addLink();setUrl(e.url);setName(e.name);setLater(e.later)}}>Đổi tên / thêm chủ đề</button>
       <a href={e.url} rel="noreferrer noopener" target="_blank">Mở nguồn ↗</a></div>
      {e.moments.length>0&&<div className="ent-tools">{e.moments.map(m=><button key={m.id} onClick={()=>select(e,m)}>{clock(m.at)} · {m.label}</button>)}</div>}
     </article>)}</div>
    </>}
    {panel==="settings"&&<button onClick={()=>{close();returnToMusic()}}>Giai điệu Việt Nam</button>}
    <p role="status">{status||(!loaded?"Đang tải thư viện…":"")}</p>{!loaded&&<button onClick={()=>void refresh()}>Thử tải lại</button>}
   </div>
  </dialog>
 </section>;
}

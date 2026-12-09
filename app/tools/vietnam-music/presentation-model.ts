export type Line = { vi: string; ru: string; en: string };
export type Song = { id: string; title: string; ru: string; lines: Line[]; media?: string; videoId?: string; compilation?: boolean; cue?: LyricCue };
export type LyricCue = { videoId:string; duration:number; starts:number[]; ends?:number[] };
export type Timing = { intro: number; offset: number; start: number; marks: Record<string, number> };
export const defaults = (): Timing => ({ intro: 10, offset: 0, start: 0, marks: {} });
export const localNames = ["01-ho-chi-minh-russian.mp4", "02-ho-chi-minh-vietnamese.mp4"];
export const orderedIds = ["local-ru", "local-vi", "INQ20VdF9uQ", "Fak4b2xRkRc", "RaoiaQ4vwk4", "zVrysQeeETM", "gItJ-yL0Hvs", "neqz6czdqCM"];
export const hoChiMinhVietnameseVideoId = "ycPd3nJW1nc";
const hoChiMinhVietnameseTitle = "Bài ca Hồ Chí Minh · Anh Tú, Hòa Minzy và các nghệ sĩ";
const videoIdFor = (id: string) => id === "local-ru" ? undefined : id === "local-vi" ? hoChiMinhVietnameseVideoId : id;
const counts = [0, 0, 40, 35, 29, 13, 39, 0];
// Owner-observed opening cues are keyed by recording, never playlist position.
const videoOpenings = new Map<string, number>([
  ["INQ20VdF9uQ",32], ["Fak4b2xRkRc",23], ["RaoiaQ4vwk4",31],
  ["zVrysQeeETM",86], ["gItJ-yL0Hvs",0],
]);
export const videoOpeningSeconds=(id:string|undefined)=>id?videoOpenings.get(id):undefined;
const bounded = (v: unknown, fallback: number, min: number, max: number) => typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
function object(v: unknown): v is Record<string, unknown> { return !!v && typeof v === "object" && !Array.isArray(v); }

export function readProgram(value: unknown): Song[] {
  if (!Array.isArray(value) || value.length !== 8) throw new Error("Gói phải có đúng 8 tiết mục.");
  return value.map((s, i) => {
    if (!object(s) || s.id !== orderedIds[i] || typeof s.title !== "string" || !s.title.trim() || s.title.length > 200 || typeof s.ru !== "string" || s.ru.length > 200 || !Array.isArray(s.lines) || s.lines.length !== counts[i]) throw new Error("Sai thứ tự hoặc số dòng ở mục " + (i + 1));
    const lines: Line[] = s.lines.map((l: unknown) => {
      if (!object(l) || typeof l.vi !== "string" || typeof l.ru !== "string" || typeof l.en !== "string" || [l.vi,l.ru,l.en].some(t => !t.trim() || t.length > 1000)) throw new Error("Thiếu lời tam ngữ hợp lệ");
      return {vi:l.vi, ru:l.ru, en:l.en};
    });
    const id=orderedIds[i], videoId=videoIdFor(id);
    const cue=videoId&&lines.length?readCue(s.cue,videoId,lines.length):undefined;
    return {id, title:i===1?hoChiMinhVietnameseTitle:s.title, ru:s.ru, lines, ...(cue?{cue}:{}), ...(videoId?{videoId}:{media:localNames[0]}), ...(i===7?{compilation:true}:{})};
  });
}
export function normalizeTiming(value: unknown, lines: number): Timing {
  if (!object(value)) return defaults();
  const marks: Record<string, number> = {};
  let prev = -1;
  if (object(value.marks)) for (let i=0;i<lines;i++) {
    const v=value.marks[String(i)];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 86400 && v > prev) { marks[i]=v; prev=v; }
  }
  return {intro:bounded(value.intro,10,0,86400), offset:bounded(value.offset,0,-86400,86400), start:bounded(value.start,0,0,86400), marks};
}
export function readTimings(value: unknown): Record<string, Timing> {
  if (!object(value)) return {};
  return Object.fromEntries(orderedIds.flatMap((id, i)=>Object.hasOwn(value,id)?[[id,normalizeTiming(value[id],counts[i])]]:[]));
}
export function lineAt(c: Timing, n: number, duration: number, time: number, weights?: readonly number[], lockedOpening?: number) {
  if(!n || !Number.isFinite(duration) || duration<=0 || !Number.isFinite(time)) return -1;
  if(lockedOpening!==undefined&&(time<lockedOpening||lockedOpening>=duration))return -1;
  const start=lockedOpening??Math.min(c.intro,duration*.8);
  const a: [number,number][] = Object.entries(c.marks).map(([i,v]):[number,number]=>[Number(i),Math.min(duration,v)]).sort((a,b)=>a[0]-b[0]);
  if(lockedOpening!==undefined){
    const valid=a.filter(([i,t])=>i>0&&t>lockedOpening&&t<duration);
    a.splice(0,a.length,[0,lockedOpening],...valid);
  }else if(a[0]?.[0]!==0) a.unshift([0,Math.min(start,a[0]?.[1]??duration)]);
  a.push([n, Math.max(a.at(-1)?.[1]??0,duration-5)]);
  let active=-1;
  for(let j=0;j<a.length-1;j++){
    const [i,x]=a[j], [k,y]=a[j+1];
    const length=(at:number)=>Math.max(1,weights?.[at]??1);
    let total=0, elapsed=0;
    for(let at=i;at<k;at++)total+=length(at);
    for(let at=i;at<k;at++){
      const estimated=x+(y-x)*elapsed/total+c.offset;
      const threshold=lockedOpening===undefined?Math.max(0,estimated):at===0?lockedOpening:Math.max(lockedOpening+.1,estimated);
      if(threshold<=time)active=at;
      elapsed+=length(at);
    }
  }
  return active;
}

export function starterProgram(): Song[] {
  const titles = [
    ["Bài hát về Bác Hồ — người Nga hát", "Песня о Хо Ши Мине — на русском"],
    ["Bài hát về Bác Hồ — người Việt hát", "Песня о Хо Ши Мине — на вьетнамском"],
    ["Một vòng Việt Nam", "Путешествие по Вьетнаму"],
    ["Việt Nam trong tôi là", "Вьетнам во мне"],
    ["Viết tiếp câu chuyện hòa bình", "Продолжая историю мира"],
    ["Dòng máu Lạc Hồng", "Потомки Лак Хонга"],
    ["Tái sinh (Remix)", "Возрождение"],
    ["Đất nước — Yên Hà", "Родина — Йен Ха"],
  ];
  return orderedIds.map((id,i)=>({
    id, title:i===1?hoChiMinhVietnameseTitle:titles[i][0], ru:titles[i][1], lines:[],
    ...(i===0?{media:localNames[0]}:{videoId:videoIdFor(id)}), ...(i===7?{compilation:true}:{}),
  }));
}

export function readCue(value:unknown, videoId:string, count:number):LyricCue|undefined {
  if(!object(value)||value.videoId!==videoId||typeof value.duration!=="number"||!Number.isFinite(value.duration)||value.duration<=0||value.duration>86400||!Array.isArray(value.starts)||value.starts.length!==count||count<1)return;
  const duration=value.duration;
  const starts=value.starts;
  if(starts.some((v,i)=>typeof v!=="number"||!Number.isFinite(v)||v<0||v>=duration||(i>0&&v<=starts[i-1])))return;
  const ends=value.ends;
  if(ends!==undefined&&(!Array.isArray(ends)||ends.length!==count||ends.some((v,i)=>typeof v!=="number"||!Number.isFinite(v)||v<=starts[i]||v>(starts[i+1]??duration))))return;
  return {videoId,duration,starts:[...starts],...(Array.isArray(ends)?{ends:[...ends]}:{})};
}
export function cueMatches(cue:LyricCue|undefined,duration:number) {
  return !!cue && Number.isFinite(duration) && duration>0 && Math.abs(cue.duration-duration)<=1;
}
export function cueLineAt(cue:LyricCue|undefined,duration:number,time:number) {
  if(!cue||!cueMatches(cue,duration)||!Number.isFinite(time)||time<0)return -1;
  let i=cue.starts.length-1;
  while(i>=0&&cue.starts[i]>time)i--;
  return i>=0&&time<(cue.ends?.[i]??duration)?i:-1;
}

export function readPlayOrder(value: unknown): number[] {
  const fallback=orderedIds.map((_,i)=>i);
  if(!Array.isArray(value)||value.length!==fallback.length||
    value.some(i=>!Number.isInteger(i)||i<0||i>=fallback.length)||new Set(value).size!==fallback.length) return fallback;
  return [...value];
}
export function adjacentTrack(order:number[],track:number,delta:-1|1):number|undefined {
  const index=order.indexOf(track);
  return index<0?undefined:order[index+delta];
}
export function movePlayOrder(order:number[],track:number,delta:-1|1):number[] {
  const index=order.indexOf(track), next=index+delta;
  if(index<0||next<0||next>=order.length)return order;
  const copy=[...order];
  [copy[index],copy[next]]=[copy[next],copy[index]];
  return copy;
}

export function automaticCaption(c:Timing, lines:Line[], cue:LyricCue|undefined, duration:number,time:number,videoId?:string):{index:number;source:"verified"|"estimated"} {
  if(cueMatches(cue,duration))return {index:cueLineAt(cue,duration,time),source:"verified"};
  if(duration<=0||time>=duration)return {index:-1,source:"estimated"};
  const weights=lines.map(l=>Math.min(16,Math.max(2,l.vi.trim().split(/\s+/u).length)));
  return {index:lineAt(c,lines.length,duration,time,weights,videoOpeningSeconds(videoId)),source:"estimated"};
}

/** Topic browsing is independent of the immutable eight-track lyric program. */
export const musicTopics = [
  {id:"all",title:"Trang chủ",icon:"⌂",description:"Toàn bộ chương trình và các liên kết đã lưu."},
  {id:"ho-chi-minh",title:"Bác Hồ trong trái tim",icon:"★",description:"Các ca khúc về Chủ tịch Hồ Chí Minh."},
  {id:"vietnam",title:"Tự hào Việt Nam",icon:"🇻🇳",description:"Năm ca khúc trong bộ trình chiếu Việt – Nga – Anh."},
  {id:"friendship",title:"Việt – Nga thắm tình hữu nghị",icon:"🇷🇺",description:"Âm nhạc kết nối Việt Nam và Nga."},
  {id:"culture",title:"Văn hóa Việt Nam",icon:"✿",description:"Lưu các video về văn hóa, nghệ thuật và truyền thống."},
  {id:"travel",title:"Du lịch Việt Nam",icon:"⌖",description:"Lưu các video khám phá Việt Nam."},
  {id:"saved",title:"Danh sách đã lưu",icon:"♡",description:"Các liên kết YouTube đã lưu theo chủ đề."},
] as const;
export type MusicTopic = typeof musicTopics[number]["id"];
export type ContentTopic = Exclude<MusicTopic,"all"|"saved">;
export type SavedVideo = {videoId:string;title:string;topic:ContentTopic};
export function isContentTopic(value:unknown):value is ContentTopic {
  return musicTopics.some(t=>t.id===value&&t.id!=="all"&&t.id!=="saved");
}
export function youtubeId(input:string):string|undefined {
  try {
    const u=new URL(input.trim());
    if(u.protocol!=="https:"||u.username||u.password||u.port)return;
    const h=u.hostname.toLowerCase(), p=u.pathname.split("/").filter(Boolean);
    let id:string|null|undefined;
    if(h==="youtu.be"&&p.length===1)id=p[0];
    else if(["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com"].includes(h)){
      if(u.pathname==="/watch")id=u.searchParams.get("v");
      else if(p.length===2&&["shorts","embed","live"].includes(p[0]))id=p[1];
    }
    return id&&/^[A-Za-z0-9_-]{11}$/.test(id)?id:undefined;
  }catch{return undefined}
}
export function readSavedVideos(value:unknown):SavedVideo[] {
  if(!Array.isArray(value))return [];
  const result:SavedVideo[]=[], seen=new Set<string>();
  for(const entry of value.slice(0,200)){
    if(!object(entry)||typeof entry.videoId!=="string"||!/^[A-Za-z0-9_-]{11}$/.test(entry.videoId)||typeof entry.title!=="string"||!entry.title.trim()||entry.title.length>200||!isContentTopic(entry.topic)||seen.has(entry.videoId)||orderedIds.includes(entry.videoId)||entry.videoId===hoChiMinhVietnameseVideoId)continue;
    seen.add(entry.videoId);result.push({videoId:entry.videoId,title:entry.title.trim(),topic:entry.topic});
  }
  return result;
}
export function trackTopic(id:string,saved:readonly SavedVideo[]):ContentTopic|undefined {
  if(id==="local-ru"||id==="local-vi")return "ho-chi-minh";
  if(orderedIds.slice(2,7).includes(id))return "vietnam";
  if(id===orderedIds[7])return "friendship";
  return saved.find(s=>"saved:"+s.videoId===id)?.topic;
}
export function topicOrder(order:number[],songs:readonly Song[],topic:MusicTopic,saved:readonly SavedVideo[]):number[] {
  const full=[...order.filter(i=>i>=0&&i<orderedIds.length&&i<songs.length),...songs.slice(orderedIds.length).map((_,i)=>i+orderedIds.length)];
  return full.filter(i=>topic==="all"||(topic==="saved"?!!songs[i]?.videoId:trackTopic(songs[i]?.id??"",saved)===topic));
}

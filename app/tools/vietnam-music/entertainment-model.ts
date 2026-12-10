export type Media = {url:string; kind:"youtube"|"media"|"link"; start:number; videoId?:string};
export type Group = {id:string; name:string; parent:string};
export type Moment = {id:string; label:string; at:number; end?:number; group:string};
export type Entry = Media & {name:string; groups:string[]; later:boolean; favorite:boolean; progress:number; moments:Moment[]};
export type Library = {entries:Record<string,Entry>; custom:Group[]; favorites:string[]};
export type Change =
  | {type:"group";id:string;name:string;parent:string}
  | {type:"save";url:string;name:string;group:string;later?:boolean}
  | {type:"moment";url:string;id:string;label:string;at:number;end?:number;group:string}
  | {type:"progress";url:string;at:number}
  | {type:"favorite"|"later";url:string;value:boolean}
  | {type:"prefer";group:string;value:boolean}
  | {type:"remove";url:string};
const roots:Group[]=[
 {id:"film",parent:"",name:"Phim"},{id:"music",parent:"",name:"Ca nhạc"},
 {id:"study",parent:"",name:"Học tập"},{id:"other",parent:"",name:"Khác"}
];
const catalog:Record<string,Array<[string,string,string]>>={
 film:[
  ["action","Hành động & phiêu lưu","Võ thuật|Gián điệp|Truy đuổi|Khám phá|Sinh tồn|Thảm họa"],
  ["drama","Tình cảm & chính kịch","Lãng mạn|Gia đình|Học đường|Tâm lý|Đời sống"],
  ["comedy","Hài","Tình huống|Lãng mạn|Châm biếm"],["crime","Hình sự & bí ẩn","Trinh thám|Điều tra|Tội phạm|Giật gân"],
  ["horror","Kinh dị","Siêu nhiên|Tâm lý|Quái vật"],["fantasy","Viễn tưởng & kỳ ảo","Không gian|Tương lai|Du hành thời gian|Thần thoại|Phép thuật"],
  ["history","Lịch sử & chiến tranh","Cổ trang|Lịch sử|Chiến tranh|Tiểu sử"],["doc","Tài liệu","Thiên nhiên|Khoa học|Xã hội|Du lịch|Lịch sử"],
  ["animation","Hoạt hình","Anime|Hoạt hình 2D|Hoạt hình 3D|Thiếu nhi & gia đình"],["film-format","Định dạng","Phim lẻ|Phim bộ|Phim ngắn|Trailer"]
 ],
 music:[["vn","Nhạc Việt","V-pop|Ballad|Bolero|Dân ca|Nhạc cách mạng|Rap/Hip-hop|Rock|Indie|Remix"],
  ["international","Nhạc quốc tế","Pop|Rock/Metal|Jazz/Blues|R&B/Soul|Hip-hop|EDM|Country/Folk|Cổ điển|Nhạc phim|Hòa tấu"],
  ["music-region","Vùng & ngôn ngữ","Việt Nam|Nga|Âu–Mỹ|Hàn Quốc|Nhật Bản|Trung Quốc|Latin"],
  ["music-format","Cách nghe","MV|Live|Concert|Acoustic|Cover|Karaoke|Lyric video|Không lời"]],
 study:[["languages","Ngoại ngữ",""],["math","Toán học","Số học|Đại số|Hình học|Giải tích|Xác suất–thống kê|Toán rời rạc"],
  ["physics","Vật lý","Cơ học|Nhiệt học|Điện–từ|Dao động & sóng|Quang học|Vật lý hiện đại|Thí nghiệm"],
  ["chemistry","Hóa học","Đại cương|Vô cơ|Hữu cơ|Phân tích|Thí nghiệm"],["biology","Sinh học","Tế bào|Di truyền|Cơ thể người|Sinh thái"],
  ["engineering","Tin học & kỹ thuật","Python|SQL|Cấu trúc dữ liệu|Linux & mạng|Điều khiển|Mô phỏng|Robot"],
  ["society","Xã hội & kỹ năng","Lịch sử|Địa lý|Văn học|Kinh tế|Phương pháp học|Thuyết trình"],
  ["study-format","Dạng bài","Bài giảng|Bài tập|Thực hành|Đề kiểm tra|Bài ôn"]],
 languages:[["russian","Tiếng Nga","Chữ cái & phát âm|Từ vựng|Ngữ pháp & 6 cách|Nghe|Nói|Đọc|Viết|Hội thoại|Bài cô giao|Thuyết trình & trả bài|A1|A2|B1|Chợ|Lớp học|Tàu điện"],
  ["english","Tiếng Anh","Phát âm|Từ vựng|Ngữ pháp|Nghe|Nói|Đọc|Viết|Hội thoại"],["other-languages","Ngoại ngữ khác",""]],
 other:[["tech","Công nghệ",""],["sport","Thể thao",""],["news","Tin tức",""],["games","Game",""],["travel","Du lịch",""],["food","Ẩm thực",""],["life","Đời sống & hướng dẫn",""]]
};
const preset=roots.concat(Object.entries(catalog).flatMap(([parent,rows])=>rows.flatMap(([id,name,children])=>[
  {id,name,parent}, ...children.split("|").filter(Boolean).map((child,i)=>({id:id+"-"+(i+1),name:child,parent:id}))
])));
export const groupsAt=(custom:Group[],parent:string)=>preset.concat(custom).filter(x=>x.parent===parent);
export const allGroups=(custom:Group[])=>preset.concat(custom);
export const emptyLibrary=():Library=>({entries:{},custom:[],favorites:[]});
const maxTime=86400;
const duration=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?Math.max(0,Math.min(maxTime,Math.floor(v))):0;
function timestamp(s:string|null):number {
 if(!s)return 0;
 if(/^\d+$/.test(s))return duration(Number(s));
 const m=/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(s);
 return m?duration(Number(m[1]??0)*3600+Number(m[2]??0)*60+Number(m[3]??0)):0;
}
export function parseMedia(raw:string):Media|null {
 if(typeof raw!=="string"||raw.length>2048)return null;
 let u:URL; try {u=new URL(raw.trim())} catch {return null}
 const host=u.hostname.toLowerCase().replace(/\.$/,"");
 if(!["https:","http:"].includes(u.protocol)||u.username||u.password||!host.includes(".")||/^[\d.]+$/.test(host)||/\.(local|localhost|internal|test)$/.test(host))return null;
 const parts=u.pathname.split("/").filter(Boolean);
 const isShort=host==="youtu.be";
 const yt=["youtube.com","www.youtube.com","m.youtube.com","youtube-nocookie.com","www.youtube-nocookie.com"].includes(host);
 const id=isShort?parts[0]:yt?(parts[0]==="watch"?u.searchParams.get("v"):["shorts","embed","live"].includes(parts[0])?parts[1]:null):null;
 if(id&&/^[\w-]{11}$/.test(id))return {url:"https://www.youtube.com/watch?v="+id,kind:"youtube",videoId:id,start:timestamp(u.searchParams.get("t")??u.searchParams.get("start")??new URLSearchParams(u.hash.slice(1)).get("t"))};
 const isDirect=u.protocol==="https:"&&/\.(mp4|webm|ogv|mp3|m4a|ogg|wav|aac)$/i.test(u.pathname);
 if(isDirect)u.hash="";
 return {url:u.href,kind:isDirect?"media":"link",start:0};
}
const clean=(s:unknown,n:number)=>typeof s==="string"?s.trim().slice(0,n):"";
export function changeLibrary(d:Library,c:Change):Library {
 if(!c||typeof c!=="object")throw Error("Thao tác không hợp lệ.");
 const ids=new Map(allGroups(d.custom).map(g=>[g.id,g]));
 if(c.type==="group"){
   const name=clean(c.name,80), old=d.custom.find(x=>x.id===c.id);
   if(!/^[a-z0-9-]{1,60}$/.test(c.id)||!name||(!old&&(ids.has(c.id)||d.custom.length>=160))||(c.parent&&!ids.has(c.parent)))throw Error("Không tạo được nhóm.");
   let at=c.parent,depth=0;
   while(at){if(at===c.id||++depth>12)throw Error("Vị trí nhóm không hợp lệ."); at=ids.get(at)?.parent??"";}
   if(allGroups(d.custom).some(g=>g.id!==c.id&&g.parent===c.parent&&normalize(g.name)===normalize(name)))throw Error("Đã có nhóm trùng tên.");
   return {...d,custom:[...d.custom.filter(x=>x.id!==c.id),{id:c.id,name,parent:c.parent}]};
 }
 if(c.type==="prefer"){
   if(!ids.has(c.group))throw Error("Nhóm không tồn tại.");
   return {...d,favorites:c.value?Array.from(new Set([...d.favorites,c.group])):d.favorites.filter(x=>x!==c.group)};
 }
 const media=parseMedia(c.url);if(!media)throw Error("Dán một liên kết web hợp lệ.");
 const old=d.entries[media.url];
 if(c.type==="remove"){const entries={...d.entries};delete entries[media.url];return {...d,entries};}
 let entry:Entry;
 if(c.type==="save"){
   const name=clean(c.name,160);if(!name||!ids.has(c.group))throw Error("Nhập tên và chọn chủ đề.");
   if(!old&&Object.keys(d.entries).length>=400)throw Error("Thư viện đã đủ 400 mục.");
   entry=old?{...old,name,groups:Array.from(new Set([...old.groups,c.group])),later:c.later??old.later}
    :{...media,name,groups:[c.group],later:!!c.later,favorite:false,progress:media.start,moments:[]};
 }else{
   if(!old)throw Error("Lưu video trước khi đánh dấu.");
   if(c.type==="favorite"||c.type==="later")entry={...old,[c.type]:!!c.value};
   else if(c.type==="progress"){if(!Number.isFinite(c.at))throw Error("Mốc phát không hợp lệ.");entry={...old,progress:duration(c.at)};}
   else if(c.type==="moment"){
     const label=clean(c.label,120),at=duration(c.at),end=c.end===undefined?undefined:duration(c.end);
     if(!label||!Number.isFinite(c.at)||(end!==undefined&&end<=at)||!ids.has(c.group)||!/^[a-z0-9-]{1,60}$/.test(c.id)||(!old.moments.some(x=>x.id===c.id)&&old.moments.length>=30))throw Error("Tên hoặc mốc đoạn không hợp lệ.");
     entry={...old,moments:[...old.moments.filter(x=>x.id!==c.id),{id:c.id,label,at,end,group:c.group}].sort((a,b)=>a.at-b.at)};
   }else throw Error("Thao tác không hợp lệ.");
 }
 return {...d,entries:{...d.entries,[media.url]:entry}};
}
function normalize(s:string){return s.toLowerCase().replace(/đ/g,"d").normalize("NFD").replace(/\p{Diacritic}/gu,"").trim()}
export function lookup(d:Library,group:string,query:string){
 const ids=new Map(allGroups(d.custom).map(g=>[g.id,g.parent]));
 const within=(g:string)=>{for(let i=0;g&&i<20;i++,g=ids.get(g)??"")if(g===group)return true;return false};
 const q=normalize(query);
 return Object.values(d.entries).filter(e=>{
   const moments=e.moments.filter(x=>!group||["favorites","later","preferred"].includes(group)||within(x.group));
   const included=!group||(group==="favorites"?e.favorite:group==="later"?e.later:group==="preferred"?[...e.groups,...e.moments.map(x=>x.group)].some(g=>d.favorites.includes(g)||(()=>{let parent=ids.get(g);for(let i=0;parent&&i<20;i++,parent=ids.get(parent))if(d.favorites.includes(parent))return true;return false})()):e.groups.some(within)||moments.some(x=>within(x.group)));
   return included&&(!q||[e.name,e.url,...moments.map(x=>x.label)].some(s=>normalize(s).includes(q)));
 });
}
export function suggestGroup(title:string):string {
 const s=normalize(title);
 if(/tieng nga|русский язык|russian language/.test(s))return "russian";
 if(/vat ly|physics/.test(s))return "physics";
 if(/toan hoc|mathematics/.test(s))return "math";
 if(/sinh ton|survival phim/.test(s))return "action";
 if(/phim|trailer|movie/.test(s))return "film";
 if(/karaoke|ca nhac|music video|concert/.test(s))return "music";
 if(/bai giang|bai hoc|tutorial/.test(s))return "study";
 return "";
}

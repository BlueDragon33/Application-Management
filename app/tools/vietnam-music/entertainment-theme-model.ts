/** Cosmetic preferences only. No library or playback data is written here. */
export const entertainmentThemes = [
 {id:"golden",name:"Golden Classic",label:"Vàng cổ điển",description:"Xanh đen, vàng kim, nét điện ảnh cổ điển.",scheme:"dark",bg:"#08121f",surface:"#111f2e",raised:"#1a2c3d",text:"#f7f2e7",muted:"#c6c2b9",accent:"#f0cd88",border:"#89764e",active:"#3a3021",onActive:"#fff1cb",glow:"#382d20",radius:"12px",heading:"Georgia, serif"},
 {id:"cinema",name:"Midnight Cinema",label:"Xanh điện ảnh",description:"Xanh cobalt, ánh bạc, đường nét hiện đại.",scheme:"dark",bg:"#081225",surface:"#101e37",raised:"#1a3051",text:"#f0f5ff",muted:"#bacbe4",accent:"#a8ccff",border:"#536f99",active:"#233c66",onActive:"#ecf5ff",glow:"#20395d",radius:"18px",heading:"system-ui, sans-serif"},
 {id:"jade",name:"Jade Heritage",label:"Lục ngọc",description:"Xanh ngọc sâu, đồng nhạt, thanh lịch.",scheme:"dark",bg:"#071b1a",surface:"#112b29",raised:"#1b3c37",text:"#eff9f3",muted:"#bad8ce",accent:"#a8e3c2",border:"#568878",active:"#245343",onActive:"#f0fff6",glow:"#163e34",radius:"8px",heading:"Georgia, serif"},
 {id:"wine",name:"Velvet Theatre",label:"Đỏ rượu vang",description:"Burgundy, đồng hồng, phong vị nhà hát.",scheme:"dark",bg:"#1c0c17",surface:"#2c1725",raised:"#402436",text:"#fff0f4",muted:"#e1becb",accent:"#f4b7c8",border:"#9c6378",active:"#613244",onActive:"#fff1f4",glow:"#4c243a",radius:"16px",heading:"Georgia, serif"},
 {id:"ivory",name:"Ivory Gallery",label:"Kem sáng",description:"Kem giấy, nâu đồng, thư viện tối giản.",scheme:"light",bg:"#eee7db",surface:"#fffaf1",raised:"#e8dece",text:"#29241e",muted:"#67594b",accent:"#75531f",border:"#a79475",active:"#dfc69b",onActive:"#34220d",glow:"#d6c6ab",radius:"6px",heading:"Georgia, serif"},
] as const;
export type EntertainmentThemeId=typeof entertainmentThemes[number]["id"];
export type EntertainmentTheme=typeof entertainmentThemes[number];
export function readEntertainmentTheme(value:unknown):EntertainmentThemeId {
 return entertainmentThemes.find(t=>t.id===value)?.id??"golden";
}
export function entertainmentTheme(value:unknown):EntertainmentTheme {
 return entertainmentThemes.find(t=>t.id===readEntertainmentTheme(value))??entertainmentThemes[0];
}
export const entertainmentThemeStorageKey=(scope:string)=>"am-entertainment-theme:v1:"+scope;
export function entertainmentThemeVariables(t:EntertainmentTheme):Record<string,string>{
 return {"--et-bg":t.bg,"--et-surface":t.surface,"--et-raised":t.raised,"--et-text":t.text,"--et-muted":t.muted,"--et-accent":t.accent,"--et-border":t.border,"--et-active":t.active,"--et-on-active":t.onActive,"--et-glow":t.glow,"--et-radius":t.radius,"--et-heading":t.heading};
}

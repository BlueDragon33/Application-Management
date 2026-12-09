"use client";
import {useEffect,useRef,useState,type CSSProperties} from "react";
import {entertainmentTheme,entertainmentThemes,entertainmentThemeStorageKey,entertainmentThemeVariables,readEntertainmentTheme,type EntertainmentThemeId} from "./entertainment-theme-model";
import "./entertainment-theme.css";

export function useEntertainmentTheme(scope:string){
 const key=entertainmentThemeStorageKey(scope);
 const [theme,setTheme]=useState<EntertainmentThemeId>("golden");
 const [saved,setSaved]=useState(true);
 useEffect(()=>{
  const timer=window.setTimeout(()=>{
   try{setTheme(readEntertainmentTheme(localStorage.getItem(key)));setSaved(true);}
   catch{setSaved(false);}
  },0);
  return()=>window.clearTimeout(timer);
 },[key]);
 function choose(value:EntertainmentThemeId){
  setTheme(value);
  try{localStorage.setItem(key,value);setSaved(true)}catch{setSaved(false)}
 }
 return {theme,choose,saved,style:entertainmentThemeVariables(entertainmentTheme(theme)) as CSSProperties,scheme:entertainmentTheme(theme).scheme};
}
export function EntertainmentThemePicker({theme,choose,saved}:{theme:EntertainmentThemeId;choose:(id:EntertainmentThemeId)=>void;saved:boolean}){
 const dialog=useRef<HTMLDialogElement>(null);
 return <>
  <button type="button" className="ent-theme-trigger" aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}>
   <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M10 9v11"/><circle cx="6" cy="6.5" r=".6"/></svg>
   Giao diện
  </button>
  <dialog ref={dialog} className="ent-dialog ent-theme-dialog" aria-label="Chọn giao diện Giải trí" onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close()}}>
   <div className="ent-theme-panel">
    <div className="ent-theme-heading"><div><h2>Chọn giao diện</h2><p>Thay đổi phong cách, giữ nguyên nội dung.</p></div><button type="button" aria-label="Đóng chọn giao diện" onClick={()=>dialog.current?.close()}>✕</button></div>
    <div className="ent-theme-options" role="group" aria-label="Năm phong cách giao diện">
     {entertainmentThemes.map(t=><button type="button" key={t.id} className="ent-theme-option" aria-pressed={theme===t.id} onClick={()=>choose(t.id)}>
      <span className="ent-theme-sample" style={entertainmentThemeVariables(t) as CSSProperties} aria-hidden="true"><i/><span className="ent-theme-mini"><b/><span><i/><i/><i/></span></span><em/></span>
      <span className="ent-theme-copy"><strong>{t.name}</strong><span>{t.label}</span><small>{t.description}</small></span>
      <span className="ent-theme-selected" aria-hidden="true">{theme===t.id?"✓":""}</span>
     </button>)}
    </div>
    <div className="ent-theme-footer"><p role="status">{saved?"Lựa chọn được lưu trên thiết bị này.":"Đã đổi giao diện cho phiên hiện tại; thiết bị chưa cho phép lưu."}</p><button type="button" onClick={()=>dialog.current?.close()}>Xong</button></div>
   </div>
  </dialog>
 </>;
}

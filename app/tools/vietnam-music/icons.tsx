import type { ReactNode } from "react";

const glyphs: Record<string, ReactNode> = {
  lotus: <><path d="M12 19c-4-3-5-8 0-15 5 7 4 12 0 15Z"/><path d="M12 19C6 18 3 14 3 8c5 1 8 4 9 11Zm0 0c6-1 9-5 9-11-5 1-8 4-9 11Z"/><path d="M12 19C7 22 3 20 1 17c3-2 7-1 11 2Zm0 0c5 3 9 1 11-2-3-2-7-1-11 2Z"/></>,
  bookmark: <path d="M6 4h12v17l-6-4-6 4V4Z"/>,
  fullscreen: <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>,
  settings: <><path d="m9 3-.8 2.6-2 .9-2.5-.8-1.6 2.8 1.8 2v3L2 15.4l1.6 2.8 2.7-.7 1.9 1 .8 2.5h3.4l.8-2.5 2-1 2.6.7 1.6-2.8-1.8-1.9v-3l1.8-2-1.6-2.8-2.6.8-2-.9-.8-2.6Z"/><circle cx="10.8" cy="12" r="3"/></>,
  layers: <path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>,
  mountain: <path d="m2 19 8-13 4 6 3-4 5 11H2Zm5-8 3 2 2-2"/>,
  friendship: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0M9 8h6"/></>,
  peace: <path d="M21 5c-3 5-6 7-9 7-1-4-4-6-8-7 0 4 1 7 4 9l-5 4c5 3 10 2 13-1 2-2 2-5 3-6l3-1-3-1 2-4Z"/>,
  star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>,
  chevron: <path d="m6 9 6 6 6-6"/>,
  left: <path d="m15 6-6 6 6 6"/>,
  right: <path d="m9 6 6 6-6 6"/>,
  dots: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
  screen: <><rect x="3" y="4" width="18" height="13" rx="1"/><path d="M8 21h8m-4-4v4m-2-13 5 2.5-5 2.5V8Z"/></>,
  notes: <><path d="M6 3h8l5 5v13H6V3Zm8 0v5h5M9 12h7m-7 4h7"/></>,
  share: <><path d="m8 11 8-5M8 13l8 5"/><circle cx="5" cy="12" r="3"/><circle cx="19" cy="5" r="3"/><circle cx="19" cy="19" r="3"/></>,
  cc: <><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M10 10a2.5 2.5 0 1 0 0 4m7-4a2.5 2.5 0 1 0 0 4"/></>,
  play: <path fill="currentColor" d="m9 5 11 7-11 7V5Z"/>,
  file: <><path d="M5 3h9l5 5v13H5V3Zm9 0v5h5"/><path d="m10 11 4 3-4 3v-6Z"/></>,
  panel: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
};
export function Icon({ name }: { name: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{glyphs[name] ?? glyphs.layers}</svg>;
}

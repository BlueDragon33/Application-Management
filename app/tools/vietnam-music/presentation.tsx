"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { localMedia } from "./device-media";
import { Entertainment } from "./entertainment";
import type { Change } from "./entertainment-model";
import type { LibraryReply } from "./entertainment-d1";
import { Icon } from "./icons";
import { languages, translate, type Language } from "./labels";
import { defaultTopics, libraryCatalog, migrateLibrary, moveTrack, readLibrary, visibleTracks, type Library, type Note } from "./library-model";
import { automaticCaption, defaults, normalizeTiming, orderedIds, readPlayOrder, readProgram, readTimings, starterProgram, videoOpeningSeconds, youtubeId, type Song, type Timing } from "./presentation-model";
import { useYoutubePlayer } from "./use-youtube-player";
import "./presentation.css";

type PanelName = "library" | "presentation" | "notes" | "share" | "captions" | "settings" | "track";
type Mode = "cinema" | "presentation";
type Preferences = {
  language: Language;
  enabled: Record<Language, boolean>;
  colors: Record<Language, string>;
  size: number;
  position: "near" | "spaced";
  lyricMode: "auto" | "manual";
  autoNext: boolean;
};

const defaultPrefs: Preferences = {
  language: "vi", enabled: { vi: true, ru: true, en: true },
  colors: { vi: "#ffe59d", ru: "#d3e8fc", en: "#e1e6ed" },
  size: 100, position: "near", lyricMode: "auto", autoNext: true,
};
function readPreferences(raw: string | null): Preferences {
  if (!raw) return defaultPrefs;
  const value = JSON.parse(raw) as Partial<Preferences> | null;
  if (!value) return defaultPrefs;
  const prefs = { ...defaultPrefs, enabled: { ...defaultPrefs.enabled }, colors: { ...defaultPrefs.colors } };
  if (languages.includes(value.language as Language)) prefs.language = value.language!;
  for (const language of languages) {
    const enabled = value.enabled?.[language];
    const color = value.colors?.[language];
    if (typeof enabled === "boolean") prefs.enabled[language] = enabled;
    if (typeof color === "string" && /^#[\da-f]{6}$/i.test(color)) prefs.colors[language] = color;
  }
  if (typeof value.size === "number" && value.size >= 80 && value.size <= 150) prefs.size = value.size;
  if (value.position === "spaced") prefs.position = value.position;
  if (value.lyricMode === "manual") prefs.lyricMode = value.lyricMode;
  if (value.autoNext === false) prefs.autoNext = false;
  return prefs;
}
const isMedia = (file: File) => /^(video|audio)\//.test(file.type) || /\.(mp4|webm|mov|m4v|mp3|m4a)$/i.test(file.name);
const fmt = (n: number) => Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
const watchUrl = (id: string) => "https://www.youtube.com/watch?v=" + id;
const landscape = "/tools/vietnam-music/landscape.webp";

function download(name: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function FileInput({ label, onFile, accept = "video/*,.mp4", disabled }: {
  label: string; onFile: (file: File) => void; accept?: string; disabled: boolean;
}) {
  return <label className="vnm-file"><Icon name="file"/>{label}<input type="file" accept={accept} disabled={disabled} onChange={event => {
    const file = event.currentTarget.files?.[0];
    if (file) onFile(file);
    event.currentTarget.value = "";
  }}/></label>;
}

function Panel({ title, closeLabel, onClose, side, children }: { title: string; closeLabel: string; onClose: () => void; side?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} className={"vnm-dialog" + (side ? " vnm-dialog-side" : "")} aria-labelledby="vnm-panel-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="vnm-dialog-heading">
      <h2 id="vnm-panel-title">{title}</h2>
      <button type="button" className="vnm-icon-button" onClick={onClose} aria-label={closeLabel}><Icon name="close"/></button>
    </div>
    <div className="vnm-dialog-body">{children}</div>
  </dialog>;
}

export default function Presentation({ storageScope, initialProgram, saveProgram, entertainmentAccess }: {
  storageScope: string; initialProgram?: Song[]; saveProgram?: (json: string) => Promise<boolean>;
  entertainmentAccess?: (change?: Change) => Promise<LibraryReply>;
}) {
  const base = "am:vn-music:v1:" + storageScope;
  const libraryKey = base + ":library";
  const [program, setProgram] = useState(initialProgram ?? starterProgram);
  const [library, setLibrary] = useState(() => migrateLibrary([], readPlayOrder(null)));
  const [prefs, setPrefs] = useState(defaultPrefs);
  const [ready, setReady] = useState(false);
  const [selection, setSelection] = useState({ id: orderedIds[0], play: false, time: 0 });
  const [topic, setTopic] = useState("all");
  const [playTopic, setPlayTopic] = useState("all");
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [playlistOpen, setPlaylistOpen] = useState(true);
  const [mode, setMode] = useState<Mode>();
  const [panel, setPanel] = useState<PanelName>();
  const [trackMenu, setTrackMenu] = useState("");
  const [noteTarget, setNoteTarget] = useState<string>();
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [copyValue, setCopyValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [media, setMedia] = useState<Record<string, string>>({});
  const [sourceChoice, setSourceChoice] = useState<Record<string, "youtube" | "device">>({});
  const [timings, setTimings] = useState<Record<string, Timing>>({});
  const [manualLine, setManualLine] = useState(-1);
  const [clock, setClock] = useState({ time: 0, duration: 0 });
  const [mediaError, setMediaError] = useState(false);
  const [mediaRetries, setMediaRetries] = useState(0);
  const [libraryPlaying, setLibraryPlaying] = useState(false);
  const [libraryRequest, openAccountLibrary] = useState(0);
  const [accountCount, setAccountCount] = useState<number>();
  const [durations, setDurations] = useState<Record<string, number>>({});
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const mediaUrls = useRef<Record<string, string>>({});
  const data = useRef(library);
  const locked = useRef(false);

  const tracks = useMemo(() => libraryCatalog(program, library), [program, library]);
  const song = tracks.get(selection.id);
  const target = tracks.get(trackMenu);
  const t = translate.bind(null, prefs.language);
  const topics = [...defaultTopics.map(group => ({ id: group.id, title: group[prefs.language], icon: group.icon })),
    ...library.topics.map(group => ({ ...group, icon: "layers" }))];
  const shown = visibleTracks(library, tracks, topic);
  const playback = visibleTracks(library, tracks, playTopic);
  const full = visibleTracks(library, tracks, "all");
  const libraryCount = full.length;
  const currentIndex = playback.indexOf(selection.id);
  const previous = currentIndex > 0 ? playback[currentIndex - 1] : undefined;
  const next = currentIndex >= 0 ? playback[currentIndex + 1] : undefined;
  const localSource = media[selection.id];
  const prefersYouTube = (sourceChoice[selection.id] ?? (selection.id === "local-vi" ? "youtube" : "device")) === "youtube";
  const src = prefersYouTube && song?.videoId ? undefined : localSource;
  const onlineId = !libraryPlaying && !src && selection.play ? song?.videoId : undefined;
  const cfg = timings[selection.id] ?? defaults();
  const opening = videoOpeningSeconds(src ? undefined : song?.videoId);
  const automatic = automaticCaption(cfg, song?.lines ?? [], onlineId ? song?.cue : undefined, clock.duration, clock.time, onlineId);
  const activeLine = prefs.lyricMode === "manual" ? manualLine : automatic.index;
  const currentLine = song?.lines[activeLine];

  const nextRef = useRef<string | undefined>(undefined);
  useEffect(() => { nextRef.current = prefs.autoNext ? next : undefined; }, [next, prefs.autoNext]);
  const chooseTrack = useCallback((id: string, play: boolean, start = 0) => {
    setManualLine(-1);
    setClock({ time: 0, duration: 0 });
    setMediaError(false);
    setSelection({ id, play, time: start });
  }, []);
  const finishTrack = useCallback(() => {
    if (nextRef.current) chooseTrack(nextRef.current, true);
  }, [chooseTrack]);
  const { mount: youtubeMount, player: youtubePlayer, status: youtubeStatus } = useYoutubePlayer(onlineId, selection.time, mediaRetries, finishTrack);
  const oldSource = song?.videoId && !src && !libraryPlaying && youtubeStatus === "ready" && onlineId
    ? { url: watchUrl(song.videoId), name: song.title, position: () => { try { return youtubePlayer.current?.getCurrentTime() ?? clock.time; } catch { return clock.time; } } }
    : undefined;
  const accountLabel = { vi: "Thư viện", ru: "Медиатека", en: "Library" }[prefs.language];
  const localLabel = { vi: "Danh sách trên máy", ru: "Список на устройстве", en: "On-device playlist" }[prefs.language];
  const playAgain = { vi: "Bấm để phát YouTube", ru: "Нажмите для воспроизведения", en: "Click to play YouTube" }[prefs.language];
  function pauseForAccountLibrary() {
    video.current?.pause();
    try { youtubePlayer.current?.pauseVideo(); } catch {}
    setSelection(previous => ({ ...previous, play: false, time: clock.time }));
    setLibraryPlaying(true);
  }

  useEffect(() => {
    const load = window.setTimeout(() => {
      let candidate = migrateLibrary([], readPlayOrder(null));
      try {
        const current = localStorage.getItem(libraryKey);
        candidate = current
          ? readLibrary(JSON.parse(current))
          : migrateLibrary(JSON.parse(localStorage.getItem(base + ":saved-videos") ?? "[]"), readPlayOrder(JSON.parse(localStorage.getItem(base + ":play-order") ?? "null")));
      } catch { setMessage(translate("vi", "readError")); }
      data.current = candidate;
      setLibrary(candidate);
      const first = candidate.order.find(id => !candidate.changes[id]?.hidden);
      if (first) chooseTrack(first, false);
      try {
        setPrefs(readPreferences(localStorage.getItem(base + ":preferences")));
        const choices: unknown = JSON.parse(localStorage.getItem(base + ":sources") ?? "{}");
        if (choices && typeof choices === "object") setSourceChoice(Object.fromEntries(
          Object.entries(choices).filter(([, value]) => value === "device" || value === "youtube"),
        ));
        setTimings(readTimings(JSON.parse(localStorage.getItem(base + ":timing") ?? "{}")));
        const pending = localStorage.getItem(base + ":program-pending");
        const local = pending ?? (!initialProgram ? localStorage.getItem(base + ":program") : null);
        if (local) setProgram(readProgram(JSON.parse(local)));
      } catch { setMessage(translate("vi", "readError")); }
      setReady(true);
    }, 0);
    return () => window.clearTimeout(load);
  }, [base, chooseTrack, initialProgram, libraryKey]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const ids = [...orderedIds, ...library.videos.map(track => track.id)];
    for (const id of ids) {
      if (mediaUrls.current[id]) continue;
      void localMedia(storageScope, id).then(blob => {
        if (!active || !blob || mediaUrls.current[id]) return;
        mediaUrls.current[id] = URL.createObjectURL(blob);
        setMedia({ ...mediaUrls.current });
      }).catch(() => {});
    }
    return () => { active = false; };
  }, [library.videos, ready, storageScope]);

  useEffect(() => () => {
    Object.values(mediaUrls.current).forEach(url => URL.revokeObjectURL(url));
    mediaUrls.current = {};
  }, []);

  useEffect(() => {
    if (!onlineId) return;
    const timer = window.setInterval(() => {
      const player = youtubePlayer.current;
      if (!player) return;
      try {
        const time = player.getCurrentTime() || 0, duration = player.getDuration() || 0;
        setClock(old => old.time === time && old.duration === duration ? old : { time, duration });
        if (duration > 0) setDurations(old => old[onlineId] === duration ? old : { ...old, [onlineId]: duration });
      } catch { /* The API can report state before the iframe is ready. */ }
    }, 250);
    return () => window.clearInterval(timer);
  }, [onlineId, youtubePlayer]);

  useEffect(() => {
    const onExit = () => { if (!document.fullscreenElement) setMode(undefined); };
    document.addEventListener("fullscreenchange", onExit);
    return () => document.removeEventListener("fullscreenchange", onExit);
  }, []);

  function updateLibrary(change: (old: Library) => Library, replace = false) {
    try {
      const raw = localStorage.getItem(libraryKey);
      const old = raw && !replace ? readLibrary(JSON.parse(raw)) : data.current;
      const updated = change(old);
      localStorage.setItem(libraryKey, JSON.stringify(updated));
      data.current = updated;
      setLibrary(updated);
      return true;
    } catch {
      setMessage(t("storageError"));
      return false;
    }
  }
  function updatePrefs(nextPrefs: Preferences) {
    setPrefs(nextPrefs);
    try { localStorage.setItem(base + ":preferences", JSON.stringify(nextPrefs)); }
    catch { setMessage(t("storageError")); }
  }
  function saveTiming(value: Timing) {
    const nextTimings = { ...timings, [selection.id]: normalizeTiming(value, song?.lines.length ?? 0) };
    setTimings(nextTimings);
    try { localStorage.setItem(base + ":timing", JSON.stringify(nextTimings)); }
    catch { setMessage(t("storageError")); }
  }
  function moveLine(delta: -1 | 1) {
    setManualLine(Math.max(-1, Math.min((song?.lines.length ?? 0) - 1, activeLine + delta)));
    if (prefs.lyricMode !== "manual") updatePrefs({ ...prefs, lyricMode: "manual" });
  }
  function mark() {
    if (activeLine < 0 || (!video.current && !youtubePlayer.current)) return;
    if (activeLine === 0 && opening !== undefined) { setMessage(t("locked")); return; }
    const now = Math.round(clock.time * 100) / 100;
    if (Object.entries(cfg.marks).some(([i, value]) => (+i < activeLine && value >= now) || (+i > activeLine && value <= now))) {
      setMessage(t("increasing")); return;
    }
    saveTiming({ ...cfg, marks: { ...cfg.marks, [activeLine]: now } });
    moveLine(1);
  }
  function selectVisible(id: string, scope = topic) {
    setPlayTopic(scope);
    if (id !== selection.id || !selection.play) chooseTrack(id, true);
    else if (video.current?.paused) void video.current.play().catch(() => {});
    else if (youtubeStatus === "ready") youtubePlayer.current?.playVideo();
    else if (youtubeStatus === "unavailable") setMediaRetries(number => number + 1);
  }
  function selectSource(id: string, value: "device" | "youtube") {
    const choices = { ...sourceChoice, [id]: value };
    setSourceChoice(choices);
    try { localStorage.setItem(base + ":sources", JSON.stringify(choices)); }
    catch { setMessage(t("storageError")); }
  }
  function seek(id: string, seconds: number) {
    if (id === selection.id && video.current && Number.isFinite(video.current.duration)) {
      video.current.currentTime = Math.min(video.current.duration, seconds);
    } else if (id === selection.id && youtubePlayer.current && youtubeStatus === "ready") {
      youtubePlayer.current.seekTo(seconds, true);
    } else {
      chooseTrack(id, true, seconds);
    }
  }
  function browse(id: string) {
    setTopic(id);
    setPlaylistOpen(true);
    setCollapsed(groups => groups.filter(group => group !== id));
  }
  function openPanel(name: PanelName) {
    setCopyValue("");
    setMessage("");
    setPanel(name);
  }
  async function toggleMode(value?: Mode) {
    if (!value) {
      setMode(undefined);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      return;
    }
    setPanel(undefined);
    setMode(value);
    if (!document.fullscreenElement) await root.current?.requestFullscreen?.().catch(() => {});
  }
  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (panel || event.repeat) return;
      if (event.key === "Escape" && mode) { void toggleMode(); return; }
      if ((event.target as HTMLElement)?.closest("input,textarea,select,button,a,[contenteditable]")) return;
      if (!song?.lines.length) return;
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        moveLine(event.key === "ArrowRight" ? 1 : -1);
      }
      if (event.key.toLowerCase() === "m") mark();
    }
    document.addEventListener("keydown", shortcuts);
    return () => document.removeEventListener("keydown", shortcuts);
  });

  async function importProgram(file: File) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      if (file.size > 2_000_000) throw new Error(t("invalidBackup"));
      const value = readProgram(JSON.parse(await file.text()));
      const json = JSON.stringify(value);
      setProgram(value);
      let localSaved = false;
      try {
        localStorage.setItem(base + (saveProgram ? ":program-pending" : ":program"), json);
        localSaved = true;
      } catch {}
      const cloudSaved = saveProgram ? await saveProgram(json).catch(() => false) : false;
      if (cloudSaved) {
        try {
          localStorage.setItem(base + ":program", json);
          localStorage.removeItem(base + ":program-pending");
        } catch { /* The synchronized program remains available from D1. */ }
      }
      setMessage(cloudSaved ? t("accountSaved") : localSaved ? t(saveProgram ? "accountFailed" : "onlyDevice") : t("storageError"));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("invalidBackup"));
    } finally { locked.current = false; setBusy(false); }
  }
  function attachMedia(id: string, file: Blob) {
    const old = mediaUrls.current[id];
    mediaUrls.current[id] = URL.createObjectURL(file);
    setMedia({ ...mediaUrls.current });
    if (old) URL.revokeObjectURL(old);
    setDurations(value => { const nextDurations = { ...value }; delete nextDurations[id]; return nextDurations; });
    setMediaError(false);
  }
  async function storeMedia(id: string, file: File, entry?: { title: string; topic: string }) {
    if (locked.current) return;
    if (!isMedia(file)) { setMessage(t("videoError")); return; }
    locked.current = true;
    setBusy(true);
    try {
      await localMedia(storageScope, id, file);
      if (entry && !updateLibrary(old => ({ ...old, videos: [...old.videos, { id, ...entry }], order: [...old.order, id] }))) {
        await localMedia(storageScope, id, null);
        return;
      }
      attachMedia(id, file);
      if (entry) browse(entry.topic);
      else {
        selectSource(id, "device");
        if (id === selection.id) chooseTrack(id, true);
      }
      setMessage(t("localOnly"));
    } catch { setMessage(t("storageError")); }
    finally { locked.current = false; setBusy(false); }
  }
  async function clearMedia(id: string) {
    if (locked.current || !window.confirm(t("confirmSource"))) return;
    locked.current = true;
    setBusy(true);
    try {
      await localMedia(storageScope, id, null);
      if (mediaUrls.current[id]) URL.revokeObjectURL(mediaUrls.current[id]);
      delete mediaUrls.current[id];
      setMedia({ ...mediaUrls.current });
      setDurations(old => { const nextDurations = { ...old }; delete nextDurations[id]; return nextDurations; });
      chooseTrack(id, false);
    } catch { setMessage(t("storageError")); }
    finally { locked.current = false; setBusy(false); }
  }
  function changeTrack(id: string, patch: Library["changes"][string]) {
    updateLibrary(old => ({ ...old, changes: { ...old.changes, [id]: { ...old.changes[id], ...patch } } }));
  }
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setMessage(t("copied")); }
    catch { setCopyValue(value); }
  }
  function addNote(text: string, time: number, vocabulary: boolean) {
    if (!text || library.notes.length >= 1000) { if (text) setMessage(t("limit")); return false; }
    return updateLibrary(old => ({ ...old, notes: [...old.notes, { id: crypto.randomUUID(), track: noteTarget ?? selection.id, time, text, vocabulary }] }));
  }
  function restoreTrack(id: string) {
    updateLibrary(old => {
      const changes = { ...old.changes };
      const { hidden, ...rest } = changes[id] ?? {};
      if (hidden) changes[id] = rest;
      return { ...old, changes };
    });
  }

  const sidebar = playlistOpen && mode !== "cinema";
  const style = {
    "--vnm-vi": prefs.colors.vi, "--vnm-ru": prefs.colors.ru, "--vnm-en": prefs.colors.en,
    "--vnm-caption-scale": prefs.size / 100,
  } as CSSProperties;
  const filesDisabled = !ready || busy;
  const dialogTitle = panel === "track" ? target?.title ?? t("videoOptions") : panel === "library" ? localLabel : panel ? t(panel) : "";
  const visibleLangs = languages.filter(language => prefs.enabled[language]);
  const notesTrack = noteTarget ?? selection.id;
  const notesTime = notesTrack === selection.id ? clock.time : 0;
  const activeTrackNotes = library.notes.filter(note => note.track === notesTrack);
  const otherNotes = library.notes.filter(note => note.track !== notesTrack);
  function noteRow(note: Note) {
    return <li key={note.id}><button type="button" onClick={() => { seek(note.track, note.time); setPanel(undefined); }}>
      <span>{fmt(note.time)} · {tracks.get(note.track)?.title}</span><strong>{note.text}</strong>{note.vocabulary && <small>{t("vocabulary")}</small>}
    </button><button type="button" className="vnm-icon-button" aria-label={t("deleteNote")} onClick={() => updateLibrary(old => ({ ...old, notes: old.notes.filter(value => value.id !== note.id) }))}><Icon name="close"/></button></li>;
  }
  return <div ref={root} lang={prefs.language} className={`vnm-root${mode ? " vnm-immersive vnm-" + mode : ""}`} style={style}>
    <header className="vnm-header">
      <Link href="/" className="vnm-brand" aria-label={t("launcher")} title={t("launcher")}><Icon name="lotus"/></Link>
      <h1>Giai điệu Việt Nam <small>· Мелодии Вьетнама</small></h1>
      <div className="vnm-header-actions">
        <button className="vnm-count" type="button" onClick={() => entertainmentAccess ? openAccountLibrary(n=>n+1) : openPanel("library")} aria-label={accountLabel}><Icon name="bookmark"/><span>{accountLabel}</span>{accountCount!==undefined&&<strong>{accountCount}</strong>}</button>
        <button type="button" className="vnm-icon-button" aria-label={t(mode ? "exit" : "fullscreen")} title={t(mode ? "exit" : "fullscreen")} onClick={() => void toggleMode(mode ? undefined : "cinema")}><Icon name={mode ? "close" : "fullscreen"}/></button>
        <div className="vnm-languages" aria-label="VI / RU / EN">
          {languages.map(language => <button key={language} type="button" aria-pressed={language === prefs.language} onClick={() => updatePrefs({ ...prefs, language })}>{language.toUpperCase()}</button>)}
        </div>
        <button type="button" className="vnm-icon-button" aria-label={t("settings")} title={t("settings")} onClick={() => openPanel("settings")}><Icon name="settings"/></button>
      </div>
    </header>

    <div className={`vnm-grid${sidebar ? "" : " vnm-grid-wide"}`}>
      <section className="vnm-main" aria-label={t("video")}>
        {entertainmentAccess&&<Entertainment storageScope={storageScope} access={entertainmentAccess} compact libraryRequest={libraryRequest} onCount={setAccountCount}
          oldSource={oldSource} showMusic={()=>setLibraryPlaying(false)} onLibraryPlay={pauseForAccountLibrary}/>}
        {!libraryPlaying&&<div className="vnm-stage" data-player>
          {src ? <video key={src} ref={video} src={src} controls playsInline autoPlay={selection.play} preload="metadata"
            onLoadedMetadata={event => {
              const duration = event.currentTarget.duration;
              if (Number.isFinite(duration) && duration > 0) {
                setClock({ time: 0, duration });
                setDurations(old => ({ ...old, [selection.id]: duration }));
                if (selection.time) event.currentTarget.currentTime = Math.min(selection.time, duration);
              }
            }}
            onTimeUpdate={event => {
              const time = event.currentTarget.currentTime;
              setClock(old => ({ ...old, time }));
            }} onError={() => setMediaError(true)} onEnded={finishTrack}/>
            : <>
            {onlineId && <div ref={youtubeMount} className="vnm-yt-mount" hidden={youtubeStatus === "unavailable"}/>}
            {(!onlineId || youtubeStatus === "unavailable") && <div className="vnm-poster">
              <img src={song?.videoId ? `https://i.ytimg.com/vi/${song.videoId}/hqdefault.jpg` : landscape} alt="" onError={event => { if (!event.currentTarget.src.endsWith(landscape)) event.currentTarget.src = landscape; }}/>
              <div className="vnm-poster-actions">
                {onlineId && youtubeStatus === "unavailable" ? <>
                  <strong role="status">{t("unavailable")}</strong>
                  <button type="button" onClick={() => setMediaRetries(number => number + 1)}>{t("retry")}</button>
                  {localSource && <button type="button" onClick={() => selectSource(selection.id, "device")}>{t("useDevice")}</button>}
                  <a target="_blank" rel="noopener noreferrer" href={watchUrl(onlineId)}>{t("original")}</a>
                </> : song?.videoId ? <button className="vnm-primary" type="button" onClick={() => chooseTrack(selection.id, true, selection.time)}><Icon name="play"/>{t("play")} · YouTube</button>
                  : song && <FileInput label={t("chooseMp4")} disabled={filesDisabled} onFile={file => void storeMedia(song.id, file)}/>}
              </div>
            </div>}
          </>}
          {mediaError && <p className="vnm-media-status" role="status">{t("videoError")}</p>}
          {onlineId && youtubeStatus === "connecting" && <span className="vnm-sr" role="status">{t("loading")}</span>}
        </div>}
        {!libraryPlaying&&onlineId&&youtubeStatus==="ready"&&clock.time<1&&<div className="vnm-youtube-controls">
          <button type="button" onClick={()=>youtubePlayer.current?.playVideo()}>{playAgain}</button>
          <a target="_blank" rel="noopener noreferrer" href={watchUrl(onlineId)}>{t("original")}</a>
        </div>}
        {!libraryPlaying&&!!song?.lines.length && !!visibleLangs.length && <div className={`vnm-caption vnm-caption-${prefs.position}`} aria-label={t("captions")}>
          {currentLine ? visibleLangs.map(language => <div key={language} lang={language} className={`vnm-${language}`}>{currentLine[language]}</div>)
            : <span>{t(prefs.lyricMode === "manual" ? "manualWaiting" : "waiting")}</span>}
          {prefs.lyricMode === "auto" && (currentLine || clock.duration > 0) && <small>{automatic.source === "estimated" && onlineId && opening !== undefined ? `${t("locked")} ${fmt(opening)} · ${t("estimatedAfter")}` : t(automatic.source)}</small>}
        </div>}
        {!libraryPlaying&&(!sidebar || mode === "presentation") && song && <div className="vnm-program-nav">
          <button type="button" className="vnm-icon-button" aria-label={t("previous")} disabled={!previous} onClick={() => previous && chooseTrack(previous, true)}><Icon name="left"/></button>
          <span>{song.title}</span>
          <button type="button" className="vnm-icon-button" aria-label={t("next")} disabled={!next} onClick={() => next && chooseTrack(next, true)}><Icon name="right"/></button>
        </div>}
      </section>

      <aside className="vnm-sidebar" id="vnm-playlist" hidden={!sidebar} aria-label={t("topicHeading")}>
        <div className="vnm-sidebar-heading">
          <Icon name="layers"/><div><h2>{t("topicHeading")}</h2>{prefs.language !== "ru" && <span lang="ru">{translate("ru", "topicHeading")}</span>}</div>
          <button className="vnm-icon-button" type="button" aria-controls="vnm-playlist" aria-expanded={sidebar} aria-label={t("hide")} onClick={() => setPlaylistOpen(false)}><Icon name="panel"/></button>
        </div>
        <div className="vnm-topic-scroll">
          {topics.filter(group => topic === "all" || group.id === topic).map(group => {
            const ids = shown.filter(id => tracks.get(id)?.topic === group.id);
            const expanded = !collapsed.includes(group.id);
            return <section className="vnm-topic" key={group.id}>
              <h3><button type="button" aria-expanded={expanded} aria-controls={"vnm-group-" + group.id} onClick={() =>
                setCollapsed(old => expanded ? [...old, group.id] : old.filter(id => id !== group.id))}>
                <Icon name={group.icon}/><span>{group.title}</span><small>{ids.length}</small><Icon name="chevron"/>
              </button></h3>
              <ol id={"vnm-group-" + group.id} hidden={!expanded}>
                {ids.map(id => {
                  const track = tracks.get(id)!;
                  const device = !!media[id] && (id !== selection.id || !!src) || !track.videoId;
                  const duration = durations[device ? id : track.videoId!];
                  return <li key={id} className={id === selection.id ? "vnm-track-active" : undefined}>
                    <button className="vnm-track-select" type="button" aria-current={id === selection.id} onClick={() => { if (!libraryPlaying) selectVisible(id); }} disabled={libraryPlaying}>
                      <span className="vnm-index">{full.indexOf(id) + 1}.</span>
                      <span className="vnm-thumb"><Icon name={device ? "file" : "play"}/>{track.videoId && !device && <img src={`https://i.ytimg.com/vi/${track.videoId}/mqdefault.jpg`} alt="" loading="lazy" decoding="async" onError={event => { event.currentTarget.hidden = true; }}/>}</span>
                      <span className="vnm-track-title"><strong>{track.title}</strong><small><Icon name={device ? "file" : "play"}/>{device ? "MP4" : "YouTube"}</small></span>
                      {duration > 0 && <span className="vnm-duration">{fmt(duration)}</span>}
                    </button>
                    <button type="button" className="vnm-icon-button vnm-track-more" aria-label={`${t("videoOptions")} · ${track.title}`} onClick={() => { setTrackMenu(id); openPanel("track"); }}><Icon name="dots"/></button>
                  </li>;
                })}
                {!ids.length && <li className="vnm-empty">{t("empty")}</li>}
              </ol>
            </section>;
          })}
        </div>
      </aside>
    </div>

    {!panel && message && <p className="vnm-toast" role="status">{message}<button className="vnm-icon-button" type="button" onClick={() => setMessage("")} aria-label={t("close")}><Icon name="close"/></button></p>}
    <nav className="vnm-dock" aria-label={t("videoOptions")}>
      <label className="vnm-topic-select"><Icon name="mountain"/><span>{t("topic")}<select value={topic} onChange={event => browse(event.target.value)} aria-label={t("topic")}>
        <option value="all">{t("all")}</option>{topics.map(group => <option key={group.id} value={group.id}>{group.title}</option>)}
      </select></span></label>
      <button type="button" onClick={() => entertainmentAccess ? openAccountLibrary(n=>n+1) : openPanel("library")}><Icon name="bookmark"/><span>{accountLabel}{accountCount!==undefined&&<> <strong>{accountCount}</strong></>}</span></button>
      <button type="button" className="vnm-primary" onClick={() => mode ? void toggleMode() : openPanel("presentation")}><Icon name="screen"/><span>{t(mode ? "exit" : "presentation")}</span></button>
      <button type="button" onClick={() => { setNoteTarget(undefined); openPanel("notes"); }}><Icon name="notes"/><span>{t("notes")}</span></button>
      <button type="button" onClick={() => openPanel("share")}><Icon name="share"/><span>{t("share")}</span></button>
      <button type="button" aria-label={t("captions")} onClick={() => openPanel("captions")}><Icon name="cc"/><span>{visibleLangs.map(language => language.toUpperCase()).join(" · ") || "—"}</span><Icon name="chevron"/></button>
      {!sidebar && mode !== "cinema" && <button type="button" className="vnm-icon-button" aria-label={t("show")} aria-controls="vnm-playlist" aria-expanded={sidebar} onClick={() => setPlaylistOpen(true)}><Icon name="panel"/></button>}
    </nav>

    {panel && <Panel key={panel} title={dialogTitle} closeLabel={t("close")} onClose={() => { setMessage(""); setPanel(undefined); }} side={panel === "notes"}>
      {panel === "settings"&&<button type="button" onClick={()=>openPanel("library")}>{localLabel} · {libraryCount}</button>}
      {panel === "presentation" && <div className="vnm-form">
        <button type="button" className="vnm-primary" onClick={() => void toggleMode("cinema")}><Icon name="fullscreen"/>{t("cinema")}</button>
        <button type="button" onClick={() => { setPlaylistOpen(true); void toggleMode("presentation"); }}><Icon name="screen"/>{t("program")}</button>
      </div>}
      {panel === "captions" && <div className="vnm-form">
        {languages.map(language => <div key={language} className="vnm-control-row">
          <label><input type="checkbox" checked={prefs.enabled[language]} onChange={event => updatePrefs({ ...prefs, enabled: { ...prefs.enabled, [language]: event.target.checked } })}/>{language.toUpperCase()}</label>
          <input type="color" aria-label={language.toUpperCase()} value={prefs.colors[language]} onChange={event => updatePrefs({ ...prefs, colors: { ...prefs.colors, [language]: event.target.value } })}/>
        </div>)}
        <label>{t("font")} · {prefs.size}%<input type="range" min="80" max="150" step="5" value={prefs.size} onChange={event => updatePrefs({ ...prefs, size: Number(event.target.value) })}/></label>
        <label>{t("position")}<select value={prefs.position} onChange={event => updatePrefs({ ...prefs, position: event.target.value === "spaced" ? "spaced" : "near" })}>
          <option value="near">{t("near")}</option><option value="spaced">{t("spaced")}</option>
        </select></label>
        <label>{t("mode")}<select value={prefs.lyricMode} onChange={event => updatePrefs({ ...prefs, lyricMode: event.target.value === "manual" ? "manual" : "auto" })}><option value="auto">{t("auto")}</option><option value="manual">{t("manual")}</option></select></label>
        {!!song?.lines.length && <>
          <div className="vnm-control-row"><button type="button" onClick={() => moveLine(-1)}>{t("earlier")}</button><button type="button" onClick={() => moveLine(1)}>{t("later")}</button></div>
          <details><summary>{t("transcript")} · {song.lines.length}</summary><ol className="vnm-transcript">{song.lines.map((line, index) =>
            <li key={index}><button type="button" aria-current={activeLine === index} onClick={() => {
              setManualLine(index); updatePrefs({ ...prefs, lyricMode: "manual" }); setPanel(undefined);
            }}><span>{line.vi}</span><span>{line.ru}</span><span>{line.en}</span></button></li>)}</ol></details>
        </>}
        {!song?.lines.length && <small>{t("noLyrics")}</small>}
        <button type="button" onClick={() => updatePrefs({ ...defaultPrefs, language: prefs.language, autoNext: prefs.autoNext })}>{t("resetCaption")}</button>
      </div>}
      {panel === "notes" && <div className="vnm-form">
        <form className="vnm-form" key={notesTrack} onSubmit={event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const timestamp = String(fields.get("time") ?? "").trim();
          if (addNote(String(fields.get("text") ?? "").trim(), timestamp ? Number(timestamp) : Math.floor(notesTime), fields.has("vocabulary"))) event.currentTarget.reset();
        }}>
          <label>{t("noteText")}<textarea name="text" required maxLength={2000}/></label>
          <label>{t("atTime")}<input name="time" type="number" step=".1" min="0" max="86400" placeholder={String(Math.floor(notesTime))}/></label>
          <label className="vnm-check"><input name="vocabulary" type="checkbox"/>{t("vocabulary")}</label>
          <button type="submit">{t("save")}</button>
        </form>
        <ul className="vnm-notes">{[...activeTrackNotes, ...otherNotes].map(noteRow)}</ul>
      </div>}
      {panel === "share" && <div className="vnm-form">
        {song?.videoId && <button type="button" onClick={() => void copy(watchUrl(song.videoId!))}>{t("copy")}</button>}
        <button type="button" onClick={() => void copy(new URL("/tools/vietnam-music", location.origin).href)}>{t("shareTool")}</button>
        <button type="button" onClick={() => download("giai-dieu-viet-nam-links.json", shown.flatMap(id => {
          const track = tracks.get(id);
          return track?.videoId ? [{ title: track.title, url: watchUrl(track.videoId), topic: topics.find(group => group.id === track.topic)?.title }] : [];
        }))}>{t("exportTopic")}</button>
      </div>}
      {panel === "library" && <div className="vnm-form">
        <small>{t("localOnly")}</small>
        <label>{t("find")}<input type="search" value={query} onChange={event => setQuery(event.target.value)}/></label>
        <ul className="vnm-manage-list">{full.filter(id => {
          const track = tracks.get(id)!;
          return [track.title, track.ru, topics.find(group => group.id === track.topic)?.title].some(text => text?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
        }).map(id => {
          const track = tracks.get(id)!;
          return <li key={id}><button type="button" onClick={() => { setTrackMenu(id); openPanel("track"); }}><span>{track.title}</span><Icon name="dots"/></button></li>;
        })}</ul>
        <details><summary>{t("youtube")}</summary><form className="vnm-form" onSubmit={event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const videoId = youtubeId(String(fields.get("url") ?? ""));
          const title = String(fields.get("title") ?? "").trim(), group = String(fields.get("topic") ?? "");
          if (!videoId || !title) { setMessage(t("invalidLink")); return; }
          if ([...tracks.values()].some(track => track.videoId === videoId)) { setMessage(t("duplicate")); return; }
          if (library.videos.length >= 200) { setMessage(t("limit")); return; }
          const id = "saved:" + videoId;
          if (updateLibrary(old => old.videos.some(track => track.id === id) || old.videos.length >= 200 ? old : ({ ...old, videos: [...old.videos, { id, title, videoId, topic: group }], order: [...old.order, id] }))) {
            browse(group); event.currentTarget.reset(); setMessage(t("localOnly"));
          }
        }}>
          <label>{t("title")}<input name="title" required maxLength={200}/></label>
          <label>YouTube URL<input name="url" required type="url" placeholder="https://youtu.be/…"/></label>
          <label>{t("topic")}<select name="topic" defaultValue={topic === "all" ? "vietnam" : topic}>{topics.map(group => <option key={group.id} value={group.id}>{group.title}</option>)}</select></label>
          <button type="submit" disabled={!ready}>{t("save")}</button>
        </form></details>
        <details><summary>{t("mp4")}</summary><form className="vnm-form" onSubmit={event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget), file = fields.get("file");
          if (!(file instanceof File) || !file.size) return;
          if (library.videos.length >= 200) { setMessage(t("limit")); return; }
          const title = String(fields.get("title") ?? "").trim() || file.name.slice(0, 200);
          void storeMedia("device:" + crypto.randomUUID(), file, { title, topic: String(fields.get("topic") ?? "vietnam") });
          event.currentTarget.reset();
        }}>
          <label>{t("title")}<input name="title" maxLength={200}/></label>
          <label>MP4<input name="file" type="file" accept="video/*,.mp4" required/></label>
          <label>{t("topic")}<select name="topic" defaultValue={topic === "all" ? "vietnam" : topic}>{topics.map(group => <option key={group.id} value={group.id}>{group.title}</option>)}</select></label>
          <button type="submit" disabled={!ready || busy}>{t("save")}</button>
        </form></details>
        <details><summary>{t("createTopic")} / {t("renameTopic")}</summary><form className="vnm-form" onSubmit={event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const editId = String(fields.get("topic") ?? ""), title = String(fields.get("title") ?? "").trim();
          if (!title) return;
          if (!editId && library.topics.length >= 100) { setMessage(t("limit")); return; }
          const id = editId || "topic:" + crypto.randomUUID();
          if (updateLibrary(old => ({ ...old, topics: editId ? old.topics.map(group => group.id === id ? { id, title } : group) : [...old.topics, { id, title }] }))) {
            browse(id); event.currentTarget.reset();
          }
        }}>
          <label>{t("topic")}<select name="topic"><option value="">{t("createTopic")}</option>{library.topics.map(group => <option key={group.id} value={group.id}>{group.title}</option>)}</select></label>
          <label>{t("topicName")}<input name="title" required maxLength={200}/></label>
          <button type="submit" disabled={!ready}>{t("save")}</button>
        </form></details>
        {library.order.some(id => library.changes[id]?.hidden) && <details><summary>{t("hidden")}</summary><ul className="vnm-manage-list">
          {library.order.filter(id => library.changes[id]?.hidden).map(id => <li key={id}><button type="button" onClick={() => restoreTrack(id)}>{t("restore")} · {tracks.get(id)?.title}</button></li>)}
        </ul></details>}
        <details><summary>{t("backup")}</summary><div className="vnm-form">
          <small>{t("backupScope")}</small>
          <button type="button" onClick={() => download("giai-dieu-viet-nam-library.json", library)}>{t("backup")}</button>
          <FileInput label={t("importBackup")} disabled={filesDisabled} accept=".json,application/json" onFile={file => { void (async () => {
            if (file.size > 5_000_000) { setMessage(t("invalidBackup")); return; }
            try {
              const restored = readLibrary(JSON.parse(await file.text()));
              if (window.confirm(t("confirmBackup")) && updateLibrary(() => restored, true)) {
                if (!libraryCatalog(program, restored).has(selection.id)) chooseTrack(orderedIds[0], false);
                setPlayTopic("all"); browse("all");
              }
            } catch { setMessage(t("invalidBackup")); }
          })(); }}/>
        </div></details>
      </div>}
      {panel === "track" && target && <div className="vnm-form" key={target.id}>
        <button type="button" className="vnm-primary" onClick={() => { selectVisible(target.id, topic === "all" ? "all" : target.topic); setPanel(undefined); }}><Icon name="play"/>{t("play")}</button>
        <form className="vnm-form" onSubmit={event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const title = String(fields.get("title") ?? "").trim(), group = String(fields.get("topic") ?? "");
          if (title) changeTrack(target.id, { title, topic: group });
        }}>
          <label>{t("rename")}<input required name="title" defaultValue={target.title} maxLength={200}/></label>
          <label>{t("move")}<select name="topic" defaultValue={target.topic}>{topics.map(group => <option key={group.id} value={group.id}>{group.title}</option>)}</select></label>
          <button type="submit">{t("save")}</button>
        </form>
        {target.videoId && <button type="button" onClick={() => void copy(watchUrl(target.videoId!))}>{t("copy")}</button>}
        <button type="button" onClick={() => { setNoteTarget(target.id); openPanel("notes"); }}>{t("notes")}</button>
        <div className="vnm-control-row">
          {([-1, 1] as const).map(delta => {
            const group = visibleTracks(library, tracks, target.topic);
            return <button type="button" key={delta} disabled={!group[group.indexOf(target.id) + delta]} onClick={() =>
              updateLibrary(old => ({ ...old, order: moveTrack(old.order, visibleTracks(old, libraryCatalog(program, old), target.topic), target.id, delta) }))}>{t(delta < 0 ? "up" : "down")}</button>;
          })}
        </div>
        <button type="button" onClick={() => { if (window.confirm(t("confirmRemove") + " · " + target.title)) { changeTrack(target.id, { hidden: true }); setPanel(undefined); } }}>{t("remove")}</button>
      </div>}
      {panel === "settings" && <div className="vnm-form">
        <label className="vnm-check"><input type="checkbox" checked={prefs.autoNext} onChange={event => updatePrefs({ ...prefs, autoNext: event.target.checked })}/>{t("follow")}</label>
        <FileInput label={t("importProgram")} disabled={filesDisabled} accept=".json,application/json" onFile={file => void importProgram(file)}/>
        <button type="button" onClick={() => updateLibrary(old => ({ ...old, order: [...orderedIds, ...old.order.filter(id => !orderedIds.includes(id))] }))}>{t("orderReset")}</button>
        {song && <details><summary>{t("source")}</summary><div className="vnm-form">
          {song.videoId && <a target="_blank" rel="noopener noreferrer" href={watchUrl(song.videoId)}>{t("original")}</a>}
          <FileInput label={t("chooseFile")} disabled={filesDisabled} accept="video/*,audio/*,.mp4" onFile={file => void storeMedia(song.id, file)}/>
          {song.videoId && localSource && <button type="button" onClick={() => {
            selectSource(selection.id, src ? "youtube" : "device"); chooseTrack(selection.id, true);
          }}>{t(src ? "useYoutube" : "useDevice")}</button>}
          {localSource && <button type="button" disabled={busy} onClick={() => void clearMedia(song.id)}>{t("clearSource")}</button>}
        </div></details>}
        {(!!song?.lines.length || song?.compilation) && <details><summary>{t("timing")}</summary><div className="vnm-form">
          {!!song.lines.length && <>
            <label>{t("intro")}<input type="number" min="0" readOnly={opening !== undefined} value={opening ?? cfg.intro} onChange={event => saveTiming({ ...cfg, intro: Number(event.target.value) })}/></label>
            <label>{t("offset")}<input type="number" step=".25" value={cfg.offset} onChange={event => saveTiming({ ...cfg, offset: Number(event.target.value) })}/></label>
            <div className="vnm-control-row"><button type="button" onClick={mark}>{t("mark")} · {Object.keys(cfg.marks).length}/{song.lines.length}</button><button type="button" onClick={() => saveTiming({ ...cfg, marks: {} })}>{t("clearMarks")}</button></div>
          </>}
          {song.compilation && <>
            <label>{t("compilation")}<input type="number" min="0" value={cfg.start} onChange={event => saveTiming({ ...cfg, start: Number(event.target.value) })}/></label>
            <button type="button" onClick={() => seek(song.id, cfg.start)}>{t("seek")}</button>
          </>}
        </div></details>}
        <small>{t("localOnly")}</small>
      </div>}
      {copyValue && <label className="vnm-copy">{t("copyFallback")}<input readOnly value={copyValue} onFocus={event => event.currentTarget.select()}/></label>}
      {message && <p role="status" className="vnm-dialog-status">{message}</p>}
    </Panel>}

  </div>;
}

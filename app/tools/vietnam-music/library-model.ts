import { hoChiMinhVietnameseVideoId, orderedIds, readSavedVideos, type Song } from "./presentation-model";

export const defaultTopics = [
  { id: "ho-chi-minh", vi: "Bác Hồ & Hữu nghị", ru: "Хо Ши Мин и дружба", en: "Ho Chi Minh & friendship", icon: "friendship" },
  { id: "vietnam", vi: "Quê hương Việt Nam", ru: "Родной Вьетнам", en: "Homeland Vietnam", icon: "mountain" },
  { id: "peace", vi: "Hòa bình & Tự hào dân tộc", ru: "Мир и национальная гордость", en: "Peace & national pride", icon: "peace" },
  { id: "finale", vi: "Kết thúc giao lưu", ru: "Завершение встречи", en: "Closing performances", icon: "star" },
] as const;
const legacyTopics = { culture: "Văn hóa Việt Nam", travel: "Du lịch Việt Nam", friendship: "Việt – Nga thắm tình hữu nghị" };
const builtinTopics = ["ho-chi-minh", "ho-chi-minh", "vietnam", "vietnam", "peace", "peace", "finale", "finale"];
export type CustomTopic = { id: string; title: string };
export type CustomVideo = { id: string; title: string; topic: string; videoId?: string };
export type TrackChange = { title?: string; topic?: string; hidden?: true };
export type Note = { id: string; track: string; time: number; text: string; vocabulary: boolean };
export type Library = { version: 1; topics: CustomTopic[]; videos: CustomVideo[]; changes: Record<string, TrackChange>; order: string[]; notes: Note[] };

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const list = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const name = (v: unknown, limit = 200) => typeof v === "string" && v.trim().length <= limit ? v.trim() : "";
const standardTopics = new Set(defaultTopics.map<string>(topic => topic.id));
const validCustomTopic = /^(?:topic:[a-f0-9-]{36}|friendship|culture|travel)$/;
const validTrackId = /^(?:saved:[A-Za-z0-9_-]{11}|device:[a-f0-9-]{36})$/;
const uuid = /^[a-f0-9-]{36}$/;

export function migrateLibrary(oldLinks: unknown, oldOrder: number[]): Library {
  const links = readSavedVideos(oldLinks);
  return {
    version: 1,
    topics: Object.entries(legacyTopics).filter(([id]) => links.some(link => link.topic === id)).map(([id, title]) => ({ id, title })),
    videos: links.map(link => ({ ...link, id: "saved:" + link.videoId })),
    changes: {},
    order: [...oldOrder.map(i => orderedIds[i]), ...links.map(link => "saved:" + link.videoId)],
    notes: [],
  };
}

export function readLibrary(value: unknown): Library {
  if (!object(value) || value.version !== 1 || !Array.isArray(value.topics) || !Array.isArray(value.videos) ||
      !object(value.changes) || !Array.isArray(value.order) || !Array.isArray(value.notes)) {
    throw new Error("Invalid library backup");
  }
  const topics: CustomTopic[] = [];
  const topicIds = new Set(standardTopics);
  for (const entry of list(value.topics).slice(0, 100)) {
    if (!object(entry) || typeof entry.id !== "string" || !validCustomTopic.test(entry.id) || topicIds.has(entry.id)) continue;
    const title = name(entry.title);
    if (!title) continue;
    topics.push({ id: entry.id, title });
    topicIds.add(entry.id);
  }
  const videos: CustomVideo[] = [];
  const trackIds = new Set(orderedIds);
  const sourceIds = new Set([...orderedIds, hoChiMinhVietnameseVideoId]);
  for (const entry of list(value.videos).slice(0, 200)) {
    if (!object(entry) || typeof entry.id !== "string" || !validTrackId.test(entry.id) || trackIds.has(entry.id) || typeof entry.topic !== "string" || !topicIds.has(entry.topic)) continue;
    const title = name(entry.title);
    if (!title) continue;
    const videoId = entry.id.startsWith("saved:") ? entry.id.slice(6) : undefined;
    if (videoId && (entry.videoId !== videoId || sourceIds.has(videoId))) continue;
    videos.push({ id: entry.id, title, topic: entry.topic, ...(videoId ? { videoId } : {}) });
    trackIds.add(entry.id);
    if (videoId) sourceIds.add(videoId);
  }
  const changes: Library["changes"] = {};
  for (const id of trackIds) {
    const entry = value.changes[id];
    if (!object(entry)) continue;
    const title = name(entry.title);
    const topic = typeof entry.topic === "string" && topicIds.has(entry.topic) ? entry.topic : undefined;
    changes[id] = { ...(title ? { title } : {}), ...(topic ? { topic } : {}), ...(entry.hidden === true ? { hidden: true } : {}) };
  }
  const order = [...new Set([...list(value.order).filter((id): id is string => typeof id === "string" && trackIds.has(id)), ...trackIds])];
  const notes: Note[] = [];
  const noteIds = new Set<string>();
  for (const entry of list(value.notes).slice(0, 1000)) {
    if (!object(entry) || typeof entry.id !== "string" || !uuid.test(entry.id) || noteIds.has(entry.id) ||
        typeof entry.track !== "string" || !trackIds.has(entry.track) || typeof entry.time !== "number" ||
        !Number.isFinite(entry.time) || entry.time < 0 || entry.time > 86400) continue;
    const text = name(entry.text, 2000);
    if (!text) continue;
    notes.push({ id: entry.id, track: entry.track, time: entry.time, text, vocabulary: entry.vocabulary === true });
    noteIds.add(entry.id);
  }
  return { version: 1, topics, videos, changes, order, notes };
}

export type LibraryTrack = Song & { topic: string; hidden: boolean };

const displayTitles: Record<string, string> = {
  "local-ru": "Bác Hồ — người Nga hát",
  "local-vi": "Bác Hồ — người Việt hát",
  "gItJ-yL0Hvs": "Tái sinh Remix",
  "neqz6czdqCM": "Đất nước — Родина моя",
};

export function libraryCatalog(program: Song[], library: Library): Map<string, LibraryTrack> {
  const tracks = [...program.map((track, i) => ({ ...track, topic: builtinTopics[i] })),
    ...library.videos.map((track): Song & { topic: string } => ({ ...track, ru: "", lines: [], ...(!track.videoId ? { media: track.title } : {}) }))];
  return new Map(tracks.map(track => {
    const change = library.changes[track.id];
    return [track.id, { ...track, title: change?.title ?? displayTitles[track.id] ?? track.title, topic: change?.topic ?? track.topic, hidden: !!change?.hidden }];
  }));
}


export function visibleTracks(library: Library, tracks: Map<string, LibraryTrack>, topic: string) {
  return library.order.filter(id => {
    const track = tracks.get(id);
    return track && !track.hidden && (topic === "all" || track.topic === topic);
  });
}

export function moveTrack(order: string[], group: string[], id: string, delta: -1 | 1) {
  const other = group[group.indexOf(id) + delta];
  if (!other || !group.includes(id)) return order;
  const next = [...order];
  const a = next.indexOf(id), b = next.indexOf(other);
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

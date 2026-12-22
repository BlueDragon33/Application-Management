import { validateCourseworkProjects, type Coursework } from "./coursework-domain.mjs";

const DATABASE = "application-management-coursework";
const STORE = "accounts";
type Entry = { revision: number; projects: Coursework[] };
export type Snapshot = { revision: number; legacy: string | null; projects: Coursework[] };
export class CourseworkConflict extends Error {}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => reject(request.error);
    let blocked = false;
    request.onblocked = () => { blocked = true; reject(new Error("Coursework database is blocked")); };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

function readEntry(value: unknown): Entry {
  const entry = value as Partial<Entry> | null;
  if (!entry || typeof entry.revision !== "number" || !Number.isSafeInteger(entry.revision) || entry.revision < 1) {
    throw new Error("Invalid saved Coursework revision");
  }
  const projects = validateCourseworkProjects(entry.projects);
  if (!projects) throw new Error("Invalid saved Coursework data");
  return { revision: entry.revision, projects };
}

export async function readCoursework(key: string): Promise<Snapshot> {
  const db = await open();
  try {
    const value = await new Promise<unknown>((resolve, reject) => {
      const transaction = db.transaction(STORE, "readonly");
      const request = transaction.objectStore(STORE).get(key);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
    if (value !== undefined) return { ...readEntry(value), legacy: null };
    // Read the original account key until the first successful IndexedDB write.
    // Keep the original bytes untouched even after migration.
    const legacy = localStorage.getItem(key);
    const projects = legacy === null ? [] : validateCourseworkProjects(JSON.parse(legacy));
    if (!projects) throw new Error("Invalid legacy Coursework data");
    return { revision: 0, legacy, projects };
  } finally { db.close(); }
}

export async function writeCoursework(
  key: string, previous: Snapshot, projects: Coursework[], signal: AbortSignal,
): Promise<Snapshot> {
  signal.throwIfAborted();
  const valid = validateCourseworkProjects(projects);
  if (!valid) throw new Error("Invalid Coursework data");
  const db = await open();
  try {
    signal.throwIfAborted();
    const next = { revision: previous.revision + 1, projects: valid };
    return await new Promise<Snapshot>((resolve, reject) => {
      // Read and replace in one transaction. Competing tabs cannot both
      // successfully replace the same revision.
      const transaction = db.transaction(STORE, "readwrite");
      const store = transaction.objectStore(STORE);
      const request = store.get(key);
      let failure: unknown;
      const abort = () => { try { transaction.abort(); } catch { /* Already complete. */ } };
      signal.addEventListener("abort", abort, { once: true });
      transaction.oncomplete = () => {
        signal.removeEventListener("abort", abort);
        resolve({ ...next, legacy: null });
      };
      transaction.onabort = () => {
        signal.removeEventListener("abort", abort);
        reject(failure ?? transaction.error ?? signal.reason ?? new Error("Coursework write aborted"));
      };
      request.onsuccess = () => {
        try {
          signal.throwIfAborted();
          const saved = request.result;
          const revision = saved === undefined ? 0 : readEntry(saved).revision;
          if (revision !== previous.revision || (revision === 0 && localStorage.getItem(key) !== previous.legacy)) {
            throw new CourseworkConflict("Coursework changed in another tab");
          }
          store.put(next, key);
        } catch (error) { failure = error; abort(); }
      };
    });
  } finally { db.close(); }
}

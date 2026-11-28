// Picked photos and files must survive refresh, tab kill and restart (G-3, C2-3). Mock side: IndexedDB in the browser, a Map in tests.
// Real build: same shape, plus a persistent-storage request, per-file upload state, SHA-256 of the original, chunked upload (M05).
// Keys start with `${userId}/${workspaceId}/${inspectionId}/`, so a sign out can wipe one person's files or all of them.
export type StoredFile = { name: string; type: string; size: number; lastModified: number; data: Blob }
export interface BlobStore {
  put(key: string, file: StoredFile): Promise<void>
  get(key: string): Promise<StoredFile | undefined>
  keys(prefix: string): Promise<string[]>
  remove(key: string): Promise<void>
  removePrefix(prefix: string): Promise<void>
  /** Remove everything in one transaction (sign out). */
  clear(): Promise<void>
}
import { evidenceDbName } from "../storage-ns.ts"
export const DB_NAME = "sentriq-evidence"
const STORE = "files"

export function createMemoryBlobStore(): BlobStore & { size(): number } {
  const m = new Map<string, StoredFile>()
  return {
    async put(key, file) { m.set(key, file) },
    async get(key) { return m.get(key) },
    async keys(prefix) { return [...m.keys()].filter((k) => k.startsWith(prefix)).sort() },
    async remove(key) { m.delete(key) },
    async removePrefix(prefix) { for (const k of [...m.keys()]) if (k.startsWith(prefix)) m.delete(k) },
    async clear() { m.clear() },
    size: () => m.size,
  }
}

export function createIndexedDbBlobStore(factory: IDBFactory = indexedDB): BlobStore {
  const open = () => new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(evidenceDbName(DB_NAME), 1)
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE) }
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error)
  })
  const run = async <T,>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | undefined): Promise<T | undefined> => {
    const db = await open()
    return new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode); const req = work(tx.objectStore(STORE))
      tx.oncomplete = () => { db.close(); resolve(req?.result) }; tx.onerror = () => { db.close(); reject(tx.error) }; tx.onabort = () => { db.close(); reject(tx.error) }
    })
  }
  const allKeys = async () => (await run<IDBValidKey[]>("readonly", (s) => s.getAllKeys())) ?? []
  return {
    async put(key, file) { await run("readwrite", (s) => s.put(file, key)) },
    async get(key) { return (await run<StoredFile>("readonly", (s) => s.get(key))) ?? undefined },
    async keys(prefix) { return (await allKeys()).map(String).filter((k) => k.startsWith(prefix)).sort() },
    async remove(key) { await run("readwrite", (s) => s.delete(key)) },
    async removePrefix(prefix) { for (const k of await allKeys()) if (String(k).startsWith(prefix)) await run("readwrite", (s) => s.delete(k)) },
    async clear() { await run("readwrite", (s) => s.clear()) },
  }
}

export const evidenceBase = (scope: { userId: string; workspaceId: string }, inspectionId: string) => `${scope.userId}/${scope.workspaceId}/${inspectionId}/`
/** One key per file: owner (a question id, or "flag:<finding id>"), then name, size and last-modified so two photos with the same name do not collide. */
export const evidenceKey = (base: string, owner: string, file: { name: string; size: number; lastModified?: number }) => `${base}${owner}/${file.size}-${file.lastModified ?? 0}-${encodeURIComponent(file.name)}`

const queues = new Map<string, Promise<unknown>>()
/** Save the files of one owner. Calls for the same owner run one after another (two quick picks cannot interleave). New files are written FIRST;
 *  stale keys are deleted only after every write worked. If a write fails (quota), the old files stay, the half-written new ones are removed, and the error is thrown. */
export function persistFiles(store: BlobStore, base: string, owner: string, files: File[]): Promise<string[]> {
  const lane = `${base}${owner}`
  const run = async (): Promise<string[]> => {
    const wanted = files.map((f) => evidenceKey(base, owner, f))
    const before = await store.keys(`${base}${owner}/`); const written: string[] = []
    try {
      for (const [i, f] of files.entries()) { await store.put(wanted[i], { name: f.name, type: f.type, size: f.size, lastModified: f.lastModified, data: f }); if (!before.includes(wanted[i])) written.push(wanted[i]) }
    } catch (error) {
      for (const k of written) { try { await store.remove(k) } catch (e) { console.error("evidence cleanup failed", e) } }
      throw error
    }
    for (const old of before) if (!wanted.includes(old)) await store.remove(old)
    return wanted
  }
  const next = (queues.get(lane) ?? Promise.resolve()).then(run, run)
  queues.set(lane, next.catch(() => undefined))
  return next
}
/** Bring files back after a refresh, in the order of the saved names. A name with no stored file is returned as a gap, never invented. */
export async function restoreFiles(store: BlobStore, base: string, owner: string, names: string[]): Promise<{ files: File[]; missing: string[] }> {
  const keys = await store.keys(`${base}${owner}/`); const files: File[] = []; const missing: string[] = []; const used = new Set<string>()
  for (const name of names) {
    const key = keys.find((k) => !used.has(k) && decodeURIComponent(k.split("/").pop()!.split("-").slice(2).join("-")) === name)
    const stored = key ? await store.get(key) : undefined
    if (!key || !stored) { missing.push(name); continue }
    used.add(key); files.push(new File([stored.data], stored.name, { type: stored.type, lastModified: stored.lastModified }))
  }
  return { files, missing }
}
export const wipeInspectionFiles = (store: BlobStore, base: string) => store.removePrefix(base)
/** Sign out / another user: all evidence of one person, or everything. */
export const wipeUserFiles = (store: BlobStore, userId: string) => store.removePrefix(`${userId}/`)
export const wipeAllFiles = (store: BlobStore) => store.clear()
/** Floor on every sign-in: delete the files of every other user. Never touches the signed-in user's files. */
export async function wipeOtherUsersFiles(store: BlobStore, userId: string): Promise<void> {
  for (const k of await store.keys("")) if (!k.startsWith(`${userId}/`)) await store.remove(k)
}
// TODO (real build): ask for persistent storage (navigator.storage.persist()) so the browser does not evict picked photos under pressure.

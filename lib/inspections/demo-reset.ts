import type { BlobStore } from "./blob-store.ts"
/** "Reset demo data": removes ONLY demo-scoped data (workspace ids that start with ws_demo_). Real inspections, outbox entries and other keys are never touched. */
export const DEMO_WORKSPACE_PREFIX = "ws_demo_"
const REPO_KEY = "sentriq.inspections.repository.v1"
const OUTBOX_PREFIX = "sentriq.inspections.outbox.v2:"
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">
export function resetDemoData(store: Store): { removedKeys: string[]; removedRecords: number } {
  const removedKeys: string[] = []
  for (let i = store.length - 1; i >= 0; i--) {
    const key = store.key(i)
    if (key && key.startsWith("sentriq.inspections.confirmed.v1:")) { let ws = ""; try { ws = decodeURIComponent(key.slice("sentriq.inspections.confirmed.v1:".length).split(":")[0]) } catch { continue } if (ws.startsWith(DEMO_WORKSPACE_PREFIX)) { store.removeItem(key); removedKeys.push(key) } continue }
    if (!key || !key.startsWith(OUTBOX_PREFIX)) continue
    let workspace = ""; try { workspace = decodeURIComponent(key.slice(OUTBOX_PREFIX.length).split(":")[0]) } catch { continue }
    if (workspace.startsWith(DEMO_WORKSPACE_PREFIX)) { store.removeItem(key); removedKeys.push(key) }
  }
  let removedRecords = 0
  const raw = store.getItem(REPO_KEY)
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown
      if (Array.isArray(parsed)) {
        const kept = parsed.filter((r) => !(r && typeof r === "object" && typeof (r as { workspaceId?: unknown }).workspaceId === "string" && (r as { workspaceId: string }).workspaceId.startsWith(DEMO_WORKSPACE_PREFIX)))
        removedRecords = parsed.length - kept.length
        if (removedRecords > 0) store.setItem(REPO_KEY, JSON.stringify(kept))
      }
    } catch { /* unreadable data is left alone */ }
  }
  return { removedKeys, removedRecords }
}

/** Demo photos and files in IndexedDB live under the demo user (u_demo/...). Only that prefix is removed, never another user's files. Returns how many were removed. */
export const DEMO_USER_PREFIX = "u_demo/"
export async function resetDemoBlobs(store: Pick<BlobStore, "keys" | "remove">): Promise<number> {
  const keys = await store.keys(DEMO_USER_PREFIX)
  for (const key of keys) await store.remove(key)
  return keys.length
}

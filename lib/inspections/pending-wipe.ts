// If the device store is broken, sign out would fail forever. "Sign out anyway" signs out and leaves a mark: the NEXT sign-in wipes all saved files first.
// The mark is cleared only after the wipe worked. Keys hold no secrets.
export const PENDING_WIPE_KEY = "sentriq.wipe-files-on-next-sign-in"
type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">
export const markWipePending = (kv: KV) => kv.setItem(PENDING_WIPE_KEY, "1")
export const wipePending = (kv: KV) => kv.getItem(PENDING_WIPE_KEY) === "1"
/** Run the wipe if one is pending. Returns true when nothing is left pending. A failure keeps the mark and throws. */
export async function runPendingWipe(kv: KV, wipe: () => Promise<void>): Promise<boolean> {
  if (!wipePending(kv)) return true
  await wipe(); kv.removeItem(PENDING_WIPE_KEY); return true
}

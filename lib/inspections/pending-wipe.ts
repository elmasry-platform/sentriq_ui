// If the device store is broken, sign out would fail forever. "Sign out anyway" signs out and leaves a mark: the wipe then runs while NO session exists
// (login page, or right after sign out). The mark is cleared only after the wipe worked. Keys hold no secrets.
export const PENDING_WIPE_KEY = "sentriq.wipe-files-on-next-sign-in"
const FAILS_KEY = "sentriq.wipe-files-failures"
type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">
export const markWipePending = (kv: KV) => kv.setItem(PENDING_WIPE_KEY, "1")
export const wipePending = (kv: KV) => kv.getItem(PENDING_WIPE_KEY) === "1"
/** Run the wipe if one is pending. A failure keeps the mark, counts the failure, and throws. From the 2nd failure on it logs a visible console error. */
export async function runPendingWipe(kv: KV, wipe: () => Promise<void>): Promise<void> {
  if (!wipePending(kv)) return
  try { await wipe() } catch (error) {
    const n = Number(kv.getItem(FAILS_KEY) ?? 0) + 1; kv.setItem(FAILS_KEY, String(n))
    if (n >= 2) console.error(`saved files could not be wiped ${n} times in a row: they are still on this phone`, error)
    throw error
  }
  kv.removeItem(PENDING_WIPE_KEY); kv.removeItem(FAILS_KEY)
}
/** "Sign out anyway": the mark is set ONLY after the sign out worked. If the sign out fails (offline) nothing is marked and the error reaches the caller. */
export async function signOutAnyway(kv: KV, authSignOut: () => Promise<void>): Promise<void> { await authSignOut(); markWipePending(kv) }
/** What to clean when the session state is known. With a session: only the other users' files (the floor), NEVER the pending wipe: it could delete the files of a user
 *  who is still signed in. Without a session: the pending wipe. Each step is awaited in order. */
export async function cleanupForSession(input: { userId?: string; kv: KV; wipeAll: () => Promise<void>; wipeOthers: (userId: string) => Promise<void> }): Promise<void> {
  if (input.userId) { await input.wipeOthers(input.userId); return }
  await runPendingWipe(input.kv, input.wipeAll)
}
// The runner waits for this gate before it restores files, so a restore never races a wipe.
let gate: Promise<void> = Promise.resolve()
export const chainCleanup = (step: () => Promise<void>): Promise<void> => { gate = gate.then(step, step).catch((e) => { console.error("device cleanup failed", e) }); return gate }
export const cleanupDone = (): Promise<void> => gate

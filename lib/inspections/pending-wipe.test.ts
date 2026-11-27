import test from "node:test"
import assert from "node:assert/strict"
import { markWipePending, wipePending, runPendingWipe, signOutAnyway, cleanupForSession, chainCleanup, cleanupDone } from "./pending-wipe.ts"
import { wipeFilesAfterSubmit, EVIDENCE_UPLOADED_BEFORE_WIPE } from "./policy.ts"
const kv = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } } }
test("the pending wipe clears the mark only after the wipe worked; a failure keeps it and is counted", async () => {
  const s = kv(); let wiped = 0
  markWipePending(s)
  await assert.rejects(runPendingWipe(s, async () => { throw new Error("idb broken") })); assert.equal(wipePending(s), true)
  const errors: unknown[][] = []; const original = console.error; console.error = (...a: unknown[]) => { errors.push(a) }
  try { await assert.rejects(runPendingWipe(s, async () => { throw new Error("idb broken") })) } finally { console.error = original }
  assert.equal(errors.length, 1) // visible from the 2nd failure
  await runPendingWipe(s, async () => { wiped += 1 }); assert.equal(wiped, 1); assert.equal(wipePending(s), false)
  await runPendingWipe(s, async () => { wiped += 1 }); assert.equal(wiped, 1)
})
test("sign out anyway: the mark is set only after auth sign out succeeded; a failed sign out (offline) leaves no mark and throws", async () => {
  const s = kv()
  await assert.rejects(signOutAnyway(s, async () => { throw new Error("offline") })); assert.equal(wipePending(s), false)
  await signOutAnyway(s, async () => {}); assert.equal(wipePending(s), true)
})
test("a live session never runs the pending wipe (only the floor); no session runs the pending wipe", async () => {
  const s = kv(); markWipePending(s); const calls: string[] = []
  const io = { kv: s, wipeAll: async () => { calls.push("all") }, wipeOthers: async (u: string) => { calls.push(`others:${u}`) } }
  await cleanupForSession({ ...io, userId: "uB" }); assert.deepEqual(calls, ["others:uB"]); assert.equal(wipePending(s), true) // still pending, the signed-in user's files untouched
  await cleanupForSession({ ...io }); assert.deepEqual(calls, ["others:uB", "all"]); assert.equal(wipePending(s), false)
})
test("cleanup steps run in order and the gate waits for all of them (restore waits)", async () => {
  const order: string[] = []
  chainCleanup(async () => { await new Promise((r) => setTimeout(r, 20)); order.push("pending") }); chainCleanup(async () => { order.push("floor") })
  await cleanupDone(); assert.deepEqual(order, ["pending", "floor"])
})
test("files are NOT wiped after an accepted submit while the server has names only (M05 not built)", () => {
  assert.equal(EVIDENCE_UPLOADED_BEFORE_WIPE, false); assert.equal(wipeFilesAfterSubmit("submitted"), false); assert.equal(wipeFilesAfterSubmit("conflict"), false)
})

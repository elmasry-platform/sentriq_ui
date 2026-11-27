import test from "node:test"
import assert from "node:assert/strict"
import { markWipePending, wipePending, runPendingWipe } from "./pending-wipe.ts"
import { wipeFilesAfterSubmit, EVIDENCE_UPLOADED_BEFORE_WIPE } from "./policy.ts"
const kv = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } } }
test("sign out anyway leaves a mark; the next sign-in wipes first and clears the mark only after the wipe worked", async () => {
  const s = kv(); let wiped = 0
  assert.equal(wipePending(s), false); markWipePending(s); assert.equal(wipePending(s), true)
  await assert.rejects(runPendingWipe(s, async () => { throw new Error("idb broken") })); assert.equal(wipePending(s), true) // still pending
  await runPendingWipe(s, async () => { wiped += 1 }); assert.equal(wiped, 1); assert.equal(wipePending(s), false)
  await runPendingWipe(s, async () => { wiped += 1 }); assert.equal(wiped, 1) // nothing pending: no wipe
})
test("files are NOT wiped after an accepted submit while the server has names only (M05 not built)", () => {
  assert.equal(EVIDENCE_UPLOADED_BEFORE_WIPE, false); assert.equal(wipeFilesAfterSubmit("submitted"), false); assert.equal(wipeFilesAfterSubmit("conflict"), false)
})

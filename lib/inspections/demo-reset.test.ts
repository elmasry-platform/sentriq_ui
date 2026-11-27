import test from "node:test"
import assert from "node:assert/strict"
import { resetDemoData, resetDemoBlobs } from "./demo-reset.ts"
import { createMemoryBlobStore } from "./blob-store.ts"
const makeStore = (init: Record<string, string>) => { const m = new Map(Object.entries(init)); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size } } }
test("reset removes only demo-scoped data; real-looking keys and records survive", () => {
  const store = makeStore({
    "sentriq.inspections.outbox.v2:ws_demo_returned:u_demo": "[]", "sentriq.inspections.outbox.v2:ws_northstar:u_real": '[{"x":1}]', "sentriq.inspections.outbox.v2:ws_demo_types:u_demo": "[]",
    "sentriq.inspections.repository.v1": JSON.stringify([{ id: "a", workspaceId: "ws_demo_types" }, { id: "b", workspaceId: "ws_northstar" }]), "other.inspection.outbox": "keep",
  })
  const result = resetDemoData(store)
  assert.equal(result.removedKeys.length, 2); assert.equal(result.removedRecords, 1)
  assert.ok(store.m.has("sentriq.inspections.outbox.v2:ws_northstar:u_real")); assert.ok(store.m.has("other.inspection.outbox"))
  assert.deepEqual(JSON.parse(store.m.get("sentriq.inspections.repository.v1")!).map((r: { id: string }) => r.id), ["b"])
})
test("no repository key: nothing is written", () => { const store = makeStore({ k: "v" }); resetDemoData(store); assert.equal(store.m.size, 1) })
test("demo photos under u_demo/ are removed; another user's files stay", async () => {
  const store = createMemoryBlobStore(); const f = { name: "a.jpg", type: "image/jpeg", size: 1, lastModified: 0, data: new Blob(["x"]) }
  await store.put("u_demo/ws_demo_types/INS-1/q2/1-0-a.jpg", f); await store.put("u_real/ws_northstar/INS-2/q2/1-0-a.jpg", f)
  assert.equal(await resetDemoBlobs(store), 1); assert.deepEqual(await store.keys(""), ["u_real/ws_northstar/INS-2/q2/1-0-a.jpg"])
})

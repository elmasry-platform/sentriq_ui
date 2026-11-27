import test from "node:test"
import assert from "node:assert/strict"
import { createMemoryBlobStore, evidenceBase, persistFiles, restoreFiles, wipeUserFiles, wipeInspectionFiles, wipeAllFiles, wipeOtherUsersFiles, type BlobStore } from "./blob-store.ts"
const base = evidenceBase({ userId: "u1", workspaceId: "w1" }, "INS-1")
const f = (name: string, text: string, t = 1) => new File([text], name, { type: "image/jpeg", lastModified: t })
test("files survive a refresh: saved, then restored in the saved order with the same bytes", async () => {
  const store = createMemoryBlobStore()
  await persistFiles(store, base, "q1", [f("a.jpg", "AAA"), f("b.jpg", "BBBB")])
  const { files, missing } = await restoreFiles(store, base, "q1", ["b.jpg", "a.jpg"])
  assert.deepEqual(files.map((x) => x.name), ["b.jpg", "a.jpg"]); assert.equal(await files[0].text(), "BBBB"); assert.deepEqual(missing, [])
})
test("two photos with the same name do not overwrite each other", async () => {
  const store = createMemoryBlobStore()
  await persistFiles(store, base, "q1", [f("IMG.jpg", "one", 1), f("IMG.jpg", "second", 2)])
  assert.equal(store.size(), 2); const { files } = await restoreFiles(store, base, "q1", ["IMG.jpg", "IMG.jpg"])
  assert.equal(files.length, 2); assert.deepEqual((await Promise.all(files.map((x) => x.text()))).sort(), ["one", "second"])
})
test("removing a file removes it from the device; a name with no stored file is reported missing, not invented", async () => {
  const store = createMemoryBlobStore()
  await persistFiles(store, base, "q1", [f("a.jpg", "A"), f("b.jpg", "B")])
  await persistFiles(store, base, "q1", [f("b.jpg", "B")])
  assert.equal(store.size(), 1)
  const r = await restoreFiles(store, base, "q1", ["a.jpg", "b.jpg"]); assert.deepEqual(r.missing, ["a.jpg"]); assert.equal(r.files.length, 1)
})
test("owners are separate (question vs flag) and sign out wipes one person only", async () => {
  const store = createMemoryBlobStore(); const other = evidenceBase({ userId: "u2", workspaceId: "w1" }, "INS-9")
  await persistFiles(store, base, "q1", [f("a.jpg", "A")]); await persistFiles(store, base, "flag:F1", [f("c.jpg", "C")]); await persistFiles(store, other, "q1", [f("z.jpg", "Z")])
  assert.equal((await restoreFiles(store, base, "flag:F1", ["c.jpg", "a.jpg"])).files.length, 1)
  await wipeInspectionFiles(store, base); assert.equal(store.size(), 1)
  await persistFiles(store, base, "q1", [f("a.jpg", "A")]); await wipeUserFiles(store, "u1"); assert.equal(store.size(), 1)
  await wipeAllFiles(store); assert.equal(store.size(), 0)
})

test("two quick picks for one owner run in order: the last pick wins and nothing stale is left", async () => {
  const store = createMemoryBlobStore()
  const first = persistFiles(store, base, "q1", [f("a.jpg", "A"), f("b.jpg", "B")]); const second = persistFiles(store, base, "q1", [f("c.jpg", "C")])
  await Promise.all([first, second])
  assert.deepEqual((await restoreFiles(store, base, "q1", ["a.jpg", "b.jpg", "c.jpg"])).files.map((x) => x.name), ["c.jpg"]); assert.equal(store.size(), 1)
})
test("quota error: old files stay, half-written new ones are removed, the error is thrown", async () => {
  const inner = createMemoryBlobStore(); let puts = 0
  const store: BlobStore = { ...inner, put: async (k, v) => { puts += 1; if (puts === 3) throw new Error("QuotaExceededError"); return inner.put(k, v) } }
  await persistFiles(store, base, "q1", [f("old.jpg", "OLD")])
  await assert.rejects(persistFiles(store, base, "q1", [f("n1.jpg", "1"), f("n2.jpg", "2")]), /Quota/)
  assert.deepEqual((await restoreFiles(inner, base, "q1", ["old.jpg", "n1.jpg", "n2.jpg"])).files.map((x) => x.name), ["old.jpg"]); assert.equal(inner.size(), 1)
})
test("user B signs in after user A: nothing of A is left and B's own files are never deleted", async () => {
  const store = createMemoryBlobStore(); const a = evidenceBase({ userId: "uA", workspaceId: "w1" }, "INS-1"); const b = evidenceBase({ userId: "uB", workspaceId: "w1" }, "INS-2")
  await persistFiles(store, a, "q1", [f("a.jpg", "A")]); await persistFiles(store, b, "q1", [f("b.jpg", "B")])
  await wipeOtherUsersFiles(store, "uB")
  assert.equal((await restoreFiles(store, a, "q1", ["a.jpg"])).files.length, 0); assert.equal((await restoreFiles(store, b, "q1", ["b.jpg"])).files.length, 1); assert.equal(store.size(), 1)
  await persistFiles(store, a, "q1", [f("a.jpg", "A")]); await wipeAllFiles(store); assert.equal(store.size(), 0)
})

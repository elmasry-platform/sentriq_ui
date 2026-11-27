import test from "node:test"
import assert from "node:assert/strict"
import { createMemoryBlobStore, evidenceBase, persistFiles, restoreFiles, wipeUserFiles, wipeInspectionFiles, wipeAllFiles } from "./blob-store.ts"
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

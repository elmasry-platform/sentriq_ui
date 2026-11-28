import test from "node:test"
import assert from "node:assert/strict"
import { createQuestion, emptyForm } from "./domain.ts"
import { LocalFormRepository } from "./repository.ts"

const store = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }
// Same rule getTemplates() uses for the new-inspection list.
const offered = (r: LocalFormRepository) => r.list().filter((f) => f.status === "Published" && f.publishedVersions.length && f.questions.some((q) => q.type !== "instruction")).map((f) => f.id)

test("publish, edit once, save: the template is still offered for new inspections; the edit is a separate draft", () => {
  store.clear(); const repo = new LocalFormRepository()
  const f = emptyForm(); const q = createQuestion("short_text", f.sections[0].id); q.title = { en: "Check", ar: "فحص" }; f.questions.push(q); f.sections[0].questionIds.push(q.id)
  const { publishedVersions: _p, ...snap } = structuredClone(f)
  const live = repo.save({ ...f, status: "Published", publishedVersions: [{ id: "v1", version: 1, publishedAt: "2026-01-01T00:00:00Z", snapshot: { ...snap, status: "Published" } }] })
  assert.deepEqual(offered(repo), [f.id])
  const edit = repo.getEditable(f.id)!; assert.equal(edit.status, "Published")
  const saved = repo.save({ ...edit, status: "Draft", title: { en: "Changed", ar: "تغيير" }, revision: live.revision })
  assert.equal(saved.status, "Draft"); assert.equal(saved.title.en, "Changed")
  assert.deepEqual(offered(repo), [f.id], "still offered after the first edit")
  assert.equal(repo.get(f.id)!.status, "Published"); assert.equal(repo.get(f.id)!.title.en, live.title.en, "live version unchanged")
  assert.equal(repo.getEditable(f.id)!.title.en, "Changed", "the builder reopens the draft")
  assert.equal(repo.getEditable(f.id)!.publishedVersions.length, 1)
  // publishing the draft replaces the live version and clears the draft
  const d = repo.getEditable(f.id)!
  const { publishedVersions: ph, ...dsnap } = structuredClone(d)
  repo.save({ ...d, status: "Published", publishedVersions: [...ph, { id: "v2", version: 2, publishedAt: "2026-02-01T00:00:00Z", snapshot: { ...dsnap, status: "Published" } }] })
  assert.equal(repo.get(f.id)!.title.en, "Changed"); assert.equal(repo.get(f.id)!.nextDraft, undefined); assert.deepEqual(offered(repo), [f.id])
})

test("review stages edited on a published template go to the next-version draft only", () => {
  store.clear(); const repo = new LocalFormRepository()
  const f = emptyForm(); f.reviewStages = 2; const q = createQuestion("short_text", f.sections[0].id); f.questions.push(q); f.sections[0].questionIds.push(q.id)
  const { publishedVersions: _p, ...snap } = structuredClone(f)
  repo.save({ ...f, status: "Published", publishedVersions: [{ id: "v1", version: 1, publishedAt: "2026-01-01T00:00:00Z", snapshot: { ...snap, status: "Published" } }] })
  const edit = repo.getEditable(f.id)!
  repo.save({ ...edit, status: "Draft", reviewStages: 0 })
  assert.equal(repo.get(f.id)!.reviewStages, 2, "live form keeps its stages")
  assert.equal(repo.get(f.id)!.publishedVersions[0].snapshot.reviewStages, 2, "published snapshot keeps its stages")
  assert.equal(repo.getEditable(f.id)!.reviewStages, 0, "the draft has the new value")
})

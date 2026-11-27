import test from "node:test"
import assert from "node:assert/strict"
import { compareLines } from "./compare-lines.ts"
import { emptyForm, createQuestion } from "./domain.ts"
const snap = (n: number, edit: (f: ReturnType<typeof emptyForm>) => void) => { const f = emptyForm(); edit(f); const { publishedVersions: _p, ...snapshot } = f; return { id: `v${n}`, version: n, publishedAt: "2026-01-01T00:00:00Z", snapshot } }
test("compare lines name added, removed and changed fields in EN and AR", () => {
  const sec = emptyForm().sections[0]
  const mk = (id: string, title: string, f: ReturnType<typeof emptyForm>) => ({ ...createQuestion("short_text", f.sections[0].id), id, title: { en: title, ar: title + " ع" } })
  const v1 = snap(1, (f) => { f.questions = [mk("q1", "Door", f), mk("q2", "Gate", f)] })
  const v2 = snap(2, (f) => { f.sections[0].id = v1.snapshot.sections[0].id; f.questions = [{ ...mk("q1", "Door", f), title: { en: "Exit door", ar: "باب" } }, mk("q3", "Alarm", f)] })
  void sec
  const en = compareLines(v1, v2, "en")
  assert.equal(en.diff.same, false)
  assert.ok(en.lines.some((l) => l.includes("Gate") && l.includes("removed"))); assert.ok(en.lines.some((l) => l.includes("Alarm") && l.includes("added"))); assert.ok(en.lines.some((l) => l.includes("Exit door") && l.includes("label")))
  const ar = compareLines(v1, v2, "ar"); assert.ok(ar.lines.some((l) => l.includes("أُضيف"))); assert.ok(ar.lines.some((l) => l.includes("حُذف")))
  assert.equal(compareLines(v1, v1, "en").diff.same, true)
})

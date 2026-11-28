import test from "node:test"
import assert from "node:assert/strict"
import { returnPath, changedAnswers } from "./policy.ts"
import { formatAnswerText } from "./format-answer.ts"
import { sinceReturn } from "./since-return.ts"
import { LocalInspectionRepository } from "./repository.ts"

const r = (questionId: string, value: unknown) => ({ questionId, value })
const base = [r("q1", "a"), r("q2", "b"), r("q3", ["x", "y"])]
const go = (flagged: string[], after: ReturnType<typeof r>[], stage = "reviewer_2", before = base) =>
  returnPath({ returnedStage: stage, firstStage: "reviewer_1", flaggedQuestionIds: flagged, returned: before, resubmitted: after })

test("only flagged answers changed: resume at the returning stage", () => assert.equal(go(["q1"], [r("q1", "z"), r("q2", "b"), r("q3", ["x", "y"])]).path, "resume"))
test("flagged and unflagged changed: restart at stage 1", () => { const p = go(["q1"], [r("q1", "z"), r("q2", "c"), r("q3", ["x", "y"])]); assert.equal(p.path, "restart"); assert.equal(p.stage, "reviewer_1"); assert.deepEqual(p.changedFlagged, ["q1"]); assert.deepEqual(p.changedUnflagged, ["q2"]) })
test("nothing changed: resume", () => assert.equal(go(["q1"], base).path, "resume"))
test("no flags and a change: restart at stage 1", () => assert.equal(go([], [r("q1", "z"), r("q2", "b"), r("q3", ["x", "y"])]).path, "restart"))
test("no flags and no change: resume", () => assert.equal(go([], base).path, "resume"))
test("change and revert is no change", () => { const mid = [r("q1", "z"), ...base.slice(1)]; assert.deepEqual(changedAnswers(base, mid), ["q1"]); assert.deepEqual(changedAnswers(base, [...mid.slice(0, 0), ...base]), []) })
test("same multi-choice content in another order is no change", () => assert.deepEqual(changedAnswers(base, [r("q1", "a"), r("q2", "b"), r("q3", ["y", "x"])]), []))
test("empty answers are equal: blank, missing, empty list", () => assert.deepEqual(changedAnswers([r("q1", ""), r("q3", [])], [r("q2", null)]), []))
test("stage 3 return resumes at stage 3", () => assert.equal(go(["q1"], [r("q1", "z"), ...base.slice(1)], "final_reviewer").stage, "final_reviewer"))

function returned(flagged: string[]) {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: (() => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } } })() })
  const repo = new LocalInspectionRepository()
  let rec = repo.create({ workspaceId: "w", siteId: "s", templateId: "t", templateVersion: 1, title: "T", inspectorId: "insp" })
  rec = repo.submit(rec.id, base, rec.revision)
  for (const stage of ["reviewer_1", "reviewer_2"]) rec = repo.review(rec.id, { decision: "approved", actorId: `rev_${stage}`, expectedRevision: rec.revision, stage } as never)
  rec = repo.review(rec.id, { decision: "returned", actorId: "rev_f", reason: "Fix it", flaggedQuestionIds: flagged, expectedRevision: rec.revision } as never)
  return { repo, rec }
}
test("repository: flagged-only change resumes at the returning stage and history records which answers changed", () => {
  const { repo, rec } = returned(["q1"])
  const out = repo.submit(rec.id, [r("q1", "z"), ...base.slice(1)], rec.revision)
  assert.equal(out.currentStage, "final_reviewer")
  const last = out.submissionHistory!.at(-1)!
  assert.deepEqual([last.kind, last.path, last.changedQuestionIds], ["resubmitted", "resume", ["q1"]])
})
test("repository: an unflagged change restarts at stage 1 and the earlier history is kept", () => {
  const { repo, rec } = returned(["q1"])
  const out = repo.submit(rec.id, [r("q1", "z"), r("q2", "other"), base[2]], rec.revision)
  assert.equal(out.currentStage, "reviewer_1"); assert.equal(out.reviewHistory.length, 3); assert.equal(out.submissionHistory!.length, 2)
})
test("repository: a draft edit before resubmitting does not move the baseline; a second return compares to the latest version", () => {
  const { repo, rec } = returned(["q1"])
  const draft = repo.saveDraft(rec.id, [r("q1", "z"), ...base.slice(1)], rec.revision)
  const again = repo.submit(rec.id, [r("q1", "z"), ...base.slice(1)], draft.revision)
  assert.equal(again.currentStage, "final_reviewer")
  const second = repo.review(rec.id, { decision: "returned", actorId: "rev_f", reason: "Again", flaggedQuestionIds: ["q2"], expectedRevision: again.revision } as never)
  const out = repo.submit(rec.id, [r("q1", "z"), r("q2", "n"), base[2]], second.revision)
  assert.deepEqual(out.submissionHistory!.at(-1)!.changedQuestionIds, ["q2"]); assert.equal(out.currentStage, "final_reviewer")
})

test("repository (gate 327-5): no real change is refused, a long reply never helps, only-unflagged change is refused, the data is kept", () => {
  const { repo, rec } = returned(["q1"])
  const note = "Checked again, all is fine, nothing to correct."
  assert.throws(() => repo.submit(rec.id, base, rec.revision), { code: "NO_REAL_CHANGE" })
  assert.throws(() => repo.submit(rec.id, base, rec.revision, [], undefined, { reply: note }), { code: "NO_REAL_CHANGE" })
  assert.throws(() => repo.submit(rec.id, [r("q1", "a"), r("q2", "other"), base[2]], rec.revision, [], undefined, { reply: note }), { code: "NO_REAL_CHANGE" }) // only q2 (not flagged) changed
  assert.equal(repo.get(rec.id)!.status, "returned") // nothing was sent, nothing was lost
  const out = repo.submit(rec.id, [r("q1", "z"), ...base.slice(1)], rec.revision, [], undefined, { reply: note })
  assert.equal(out.currentStage, "final_reviewer")
  const last = out.submissionHistory!.at(-1)!
  assert.deepEqual([last.kind, last.path, last.reply], ["resubmitted", "resume", note])
})
test("repository: a flagged change with an unflagged change beside it restarts at stage 1", () => {
  const { repo, rec } = returned(["q1"])
  const out = repo.submit(rec.id, [r("q1", "z"), r("q2", "other"), base[2]], rec.revision)
  assert.equal(out.currentStage, "reviewer_1")
})
test("repository: a return with no flags accepts any real change and refuses none", () => {
  const { repo, rec } = returned([])
  assert.throws(() => repo.submit(rec.id, base, rec.revision), { code: "NO_REAL_CHANGE" })
  assert.equal(repo.submit(rec.id, [r("q2", "other"), r("q1", "a"), base[2]], rec.revision).currentStage, "reviewer_1")
})
test("repository: audit of dropped hidden answers is stored with the submission", () => {
  const { repo, rec } = returned(["q1"])
  const dropped = [{ questionId: "q2", ruleIds: ["c1"], reason: "hide_rule" }]
  const out = repo.submit(rec.id, [r("q1", "z"), ...base.slice(1)], rec.revision, [], undefined, { droppedHidden: dropped })
  assert.deepEqual(out.submissionHistory!.at(-1)!.droppedHidden, dropped)
})

function approvedRecord() {
  const { repo, rec } = returned(["q1"])
  let x = repo.submit(rec.id, [r("q1", "z"), ...base.slice(1)], rec.revision)
  x = repo.review(x.id, { decision: "approved", actorId: "rev_f", expectedRevision: x.revision, stage: "final_reviewer" } as never)
  return { repo, rec: x }
}
test("reopen: only from approved, reason of 5 characters, approval stays in history, earlier approvers are listed", () => {
  const { repo, rec } = approvedRecord(); assert.equal(rec.status, "approved")
  assert.throws(() => repo.reopen(rec.id, { actorId: "admin", reason: "abcd", expectedRevision: rec.revision }), { code: "REASON_REQUIRED" })
  const out = repo.reopen(rec.id, { actorId: "admin", reason: "abcde", expectedRevision: rec.revision })
  assert.equal(out.status, "returned"); assert.ok(out.revision > rec.revision)
  assert.equal(out.reviewHistory.filter((e) => e.decision === "approved").length, rec.reviewHistory.filter((e) => e.decision === "approved").length)
  const last = out.reviewHistory.at(-1)!
  assert.deepEqual([last.decision, last.reason], ["reopened", "abcde"]); assert.deepEqual(last.notified, ["rev_f"])
})
test("reopen: refused when not approved, and refused after the hard lock days", () => {
  const { repo, rec } = returned([]); assert.throws(() => repo.reopen(rec.id, { actorId: "a", reason: "long enough", expectedRevision: rec.revision }), { code: "REOPEN_NOT_APPROVED" })
  const ok = approvedRecord()
  assert.throws(() => ok.repo.reopen(ok.rec.id, { actorId: "a", reason: "long enough", expectedRevision: ok.rec.revision, lockAfterDays: -1 }), { code: "REOPEN_LOCKED" })
})
test("reopen: a resubmission goes through the same return-path rule and keeps the full history", () => {
  const { repo, rec } = approvedRecord()
  const re = repo.reopen(rec.id, { actorId: "admin", reason: "New evidence", expectedRevision: rec.revision })
  const out = repo.submit(re.id, [r("q1", "z"), r("q2", "changed"), base[2]], re.revision)
  assert.equal(out.currentStage, "reviewer_1") // a change with no flags restarts at stage 1
  assert.ok(out.reviewHistory.length >= rec.reviewHistory.length + 1)
})

import { charCount } from "./policy.ts"
test("reply length counts what people see: Arabic, emoji (1 each) and trimmed spaces", () => {
  assert.equal(charCount("  مرحبا  "), 5); assert.equal(charCount("👍👍👍"), 3); assert.equal(charCount(undefined), 0)
  assert.equal(charCount("👍".repeat(10)), 10) // 10 emoji = 10 characters, enough
  const { repo, rec } = returned(["q1"])
  assert.throws(() => repo.submit(rec.id, base, rec.revision, [], undefined, { reply: "تمت المراجعة مرة أخرى" }), { code: "NO_REAL_CHANGE" }) // a note alone is never enough
  assert.doesNotThrow(() => repo.submit(rec.id, [r("q1", "z"), ...base.slice(1)], rec.revision, [], undefined, { reply: "تمت المراجعة مرة أخرى" }))
})

test("charCount matches the DB rule: code points after removing all whitespace", () => {
  assert.equal(charCount("a b c"), 3); assert.equal(charCount("a\tb\n c"), 3); assert.equal(charCount("a\u00A0b"), 2)
  assert.equal(charCount("م ر ح ب ا"), 5); assert.equal(charCount("👍 👍 👍"), 3); assert.equal(charCount("     "), 0)
  assert.equal(charCount("a\u200Bb\u200C\u200D\u2060\uFEFFc"), 3); assert.equal(charCount("\u200B\u200B\u200B\u200B\u200B"), 0)
  const repo = returned([]).repo, rec = returned([]).rec
  assert.throws(() => repo.review(rec.id, { decision: "returned", reason: "a b c d", actorId: "r", expectedRevision: rec.revision } as never))
})

test("charCount strips the exact shared set (DE list) and counts the rest as code points", () => {
  const strip = [0xA0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200A, 0x200B, 0x200C, 0x200D, 0x2028, 0x2029, 0x202F, 0x205F, 0x2060, 0x3000, 0xFEFF, 9, 10, 11, 12, 13, 32]
  for (const cp of strip) assert.equal(charCount(`a${String.fromCodePoint(cp)}b`), 2, `U+${cp.toString(16)} must be stripped`)
  assert.equal(charCount("a\u00ADb"), 3) // soft hyphen is NOT in the list, it counts
})

test("since return: flagged first, then other changes, unchanged are counted not shown; null before resubmission and for a draft", () => {
  const { repo, rec } = returned(["q2"])
  assert.equal(sinceReturn(rec), null)
  const out = repo.submit(rec.id, [r("q1", "z"), r("q2", "c"), base[2]], rec.revision)
  const s = sinceReturn(out, "rev_f")!
  assert.deepEqual(s.rows.map((x) => [x.questionId, x.flagged, x.changed]), [["q2", true, true], ["q1", false, true]])
  assert.deepEqual([s.rows[1].before, s.rows[1].after, s.unchangedCount, s.withoutChange], ["a", "z", 1, false])
})
test("since return: the optional note is shown beside a real change", () => {
  const { repo, rec } = returned(["q1"])
  const out = repo.submit(rec.id, [r("q1", "z"), ...base.slice(1)], rec.revision, [], undefined, { reply: "Replaced the reading" })
  const s = sinceReturn(out)!
  assert.equal(s.withoutChange, false); assert.equal(s.reply, "Replaced the reading"); assert.deepEqual(s.rows.map((x) => [x.questionId, x.changed]), [["q1", true]])
})

test("answer text: choices show the label not the id, units are kept, booleans are words", () => {
  const w = { yes: "Yes", no: "No" }
  const sel = { type: "single_select", config: { choices: [{ id: "c_1", label: { en: "Safe", ar: "آمن" } }, { id: "c_2", label: { en: "Unsafe", ar: "غير آمن" } }] } }
  assert.equal(formatAnswerText(sel, "c_1", "en", w), "Safe"); assert.equal(formatAnswerText(sel, "c_2", "ar", w), "غير آمن")
  assert.equal(formatAnswerText({ ...sel, type: "multi_select" }, ["c_1", "c_2"], "en", w), "Safe, Unsafe")
  assert.equal(formatAnswerText({ type: "decimal", config: { unit: "°C" } }, 4.5, "en", w), "4.5 °C")
  assert.equal(formatAnswerText({ type: "boolean", config: {} }, false, "en", w), "No"); assert.equal(formatAnswerText(sel, [], "en", w), "—")
})
test("since return: an answer dropped by a hiding rule is not shown as changed", () => {
  const { repo, rec } = returned(["q1"])
  const out = repo.submit(rec.id, [r("q1", "z"), base[2]], rec.revision, [], undefined, { droppedHidden: [{ questionId: "q2", ruleIds: ["rule_1"], reason: "hide_rule" }] })
  const s = sinceReturn(out)!
  assert.deepEqual(s.rows.map((x) => x.questionId), ["q1"]); assert.deepEqual(s.hiddenByRule, ["q2"]); assert.equal(s.unchangedCount, 1)
})

// Gate 327-6: the comparison covers answers, evidence and findings.
import { changedFindings, changedQuestions } from "./policy.ts"
const f = (questionId: string, o: object = {}) => ({ questionId, title: "Leak", description: "", priority: "high", ...o })
test("a new finding on a question counts as a change on that question", () => assert.deepEqual(changedFindings([], [f("q2")]), ["q2"]))
test("an edited finding, or a changed finding photo, counts; id and photo order do not", () => {
  assert.deepEqual(changedFindings([f("q2")], [f("q2", { priority: "critical" })]), ["q2"])
  assert.deepEqual(changedFindings([f("q2", { photos: [{ name: "a.jpg" }] })], [f("q2", { photos: [{ name: "b.jpg" }] })]), ["q2"])
  assert.deepEqual(changedFindings([f("q2", { photos: [{ name: "a.jpg" }, { name: "b.jpg" }] })], [f("q2", { photos: [{ name: "b.jpg" }, { name: "a.jpg" }] })]), [])
  assert.deepEqual(changedFindings([f("q2")], []), ["q2"]) // removed
})
test("evidence answers (photo/file names) are compared as answers", () => assert.deepEqual(changedQuestions({ answers: [r("p", ["a.jpg"])] }, { answers: [r("p", ["b.jpg"])] }), ["p"]))
test("a finding change on an UNFLAGGED question restarts at stage 1; on a flagged question it resumes", () => {
  const same = { returnedStage: "reviewer_2", firstStage: "reviewer_1", returned: base, resubmitted: [r("q1", "z"), ...base.slice(1)] }
  assert.equal(returnPath({ ...same, flaggedQuestionIds: ["q1"], returnedFindings: [], resubmittedFindings: [f("q2")] }).path, "restart")
  assert.equal(returnPath({ ...same, flaggedQuestionIds: ["q1"], returnedFindings: [], resubmittedFindings: [f("q1")] }).path, "resume")
})
test("repository: a finding added on an unflagged question restarts the review at stage 1", () => {
  const { repo, rec } = returned(["q1"])
  const out = repo.submit(rec.id, [r("q1", "z"), ...base.slice(1)], rec.revision, [f("q2")] as never)
  assert.equal(out.currentStage, "reviewer_1"); assert.deepEqual(out.submissionHistory!.at(-1)!.changedQuestionIds, ["q1", "q2"])
})

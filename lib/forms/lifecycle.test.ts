import test from "node:test"
import assert from "node:assert/strict"
import { approveAndPublish, availableActions, logPreviewOpened, newLifecycle, recordEdit, retire, returnToDraft, submitForApproval, withdraw, type Actor } from "./lifecycle.ts"
import { lifecycleError } from "./lifecycle-messages.ts"
import { compareVersions } from "./diff.ts"
import { createQuestion, emptyForm, reviewState } from "./domain.ts"

const author: Actor = { id: "author", canApprove: false }, approver: Actor = { id: "approver", canApprove: true, canRetire: true, canClone: true }
const ctx = { independentReviewers: 1 }
const inApproval = () => submitForApproval(newLifecycle("f1", "author"), author, "First version", 0, ctx)
const code = (fn: () => unknown) => { try { fn() } catch (e) { return (e as { code?: string }).code } }

test("in approval: edit refused for everyone, only Withdraw (author) or Approve/Return (approver)", () => {
  const rec = inApproval()
  assert.equal(code(() => recordEdit(rec, author)), "form_locked_in_approval"); assert.equal(code(() => recordEdit(rec, approver)), "form_locked_in_approval")
  assert.equal(code(() => submitForApproval(rec, author, "x".repeat(9), 0, ctx)), "form_locked_in_approval")
  const a = availableActions(rec, author, ctx), b = availableActions(rec, approver, ctx)
  assert.deepEqual([a.edit, a.submit, a.withdraw, a.approve], [false, false, true, false]); assert.deepEqual([b.withdraw, b.approve, b.return], [false, true, true])
})
test("withdraw and return both need a 5 character reason (tested at 4 and 5) and are different events", () => {
  const rec = inApproval()
  assert.equal(code(() => withdraw(rec, author, "abcd")), "form_return_reason_required"); assert.equal(code(() => returnToDraft(rec, approver, "abcd")), "form_return_reason_required")
  const w = withdraw(rec, author, "abcde"), r = returnToDraft(rec, approver, "abcde")
  assert.equal(w.state, "draft"); assert.equal(r.state, "draft"); assert.equal(w.history.at(-1)!.type, "withdrawn"); assert.equal(r.history.at(-1)!.type, "returned")
  assert.equal(rec.history.length, 2) // history is append-only: the original is untouched
})
test("author rule: creator, last editor and submitter cannot approve; another approver can", () => {
  const rec = inApproval(); const self: Actor = { id: "author", canApprove: true }
  assert.equal(code(() => approveAndPublish(rec, self, ctx)), "form_approver_must_differ_from_author")
  const edited = submitForApproval(recordEdit(newLifecycle("f", "creator"), { id: "editor" }), { id: "submitter" }, "First version", 0, ctx)
  for (const id of ["creator", "editor", "submitter"]) assert.equal(code(() => approveAndPublish(edited, { id, canApprove: true }, ctx)), "form_approver_must_differ_from_author")
  assert.equal(approveAndPublish(edited, approver, ctx).state, "published")
  assert.equal(availableActions(rec, self, ctx).approveBlockedBecauseAuthor, true)
})
test("approve needs the approve permission; a draft cannot be published directly", () => {
  assert.equal(code(() => approveAndPublish(inApproval(), { id: "someone", canApprove: false }, ctx)), "no_permission")
  assert.equal(code(() => approveAndPublish(newLifecycle("f", "a"), approver, ctx)), "form_publish_requires_approval")
})
test("no single-approver mode: the author is always blocked; no independent reviewer blocks publish", () => {
  const rec = inApproval(), self: Actor = { id: "author", canApprove: true }
  assert.equal(code(() => approveAndPublish(rec, self, { independentReviewers: 1 })), "form_approver_must_differ_from_author")
  assert.equal(code(() => approveAndPublish(rec, self, { independentReviewers: 0 })), "form_approver_must_differ_from_author")
  assert.equal(code(() => approveAndPublish(rec, approver, { independentReviewers: 0 })), "form_no_independent_reviewer")
  assert.equal(availableActions(rec, approver, { independentReviewers: 0 }).noIndependentReviewer, true)
  assert.equal("selfApproved" in approveAndPublish(rec, approver, ctx).history.find((e) => e.type === "approved")!, false)
})
test("published is a fixed snapshot: edit opens a new draft at the next version; a change note is then required", () => {
  const pub = approveAndPublish(inApproval(), approver, ctx)
  const next = recordEdit(pub, { id: "author2" })
  assert.deepEqual([next.state, next.version, next.hasPublished], ["draft", 2, true])
  assert.equal(code(() => submitForApproval(next, author, "", 0, ctx)), "form_change_note_required")
  assert.equal(code(() => submitForApproval(next, author, "abcd", 0, ctx)), "form_change_note_required")
  assert.equal(submitForApproval(next, author, "Fixed the wording", 0, ctx).changeNote, "Fixed the wording")
  assert.equal(code(() => submitForApproval(next, author, "Fixed the wording", 2, ctx)), "form_validation_failed")
})
test("preview is logged as evidence and never blocks approval", () => {
  const rec = logPreviewOpened(inApproval(), approver)
  assert.equal(rec.history.at(-1)!.type, "preview_opened"); assert.equal(approveAndPublish(inApproval(), approver, ctx).state, "published")
  assert.equal(approveAndPublish(rec, approver, ctx).state, "published")
})
test("retire: published only, own permission; retired cannot be edited", () => {
  const pub = approveAndPublish(inApproval(), approver, ctx)
  assert.equal(code(() => retire(pub, { id: "x", canRetire: false }, "long enough")), "no_permission"); assert.equal(code(() => retire(inApproval(), approver, "long enough")), "form_status_transition_not_allowed")
  assert.equal(code(() => retire(pub, approver, "abc")), "form_reason_required"); assert.equal(code(() => retire(pub, approver, " a\u200B b ")), "form_reason_required")
  const old = retire(pub, approver, "No longer used"); assert.equal(old.state, "retired"); assert.equal(code(() => recordEdit(old, author)), "form_retired")
})
test("compare versions: added, removed, changed questions by key, with the changed fields named", () => {
  const f = emptyForm(); const s = f.sections[0]
  const a = createQuestion("short_text", s.id), b = createQuestion("integer", s.id)
  const v1 = { questions: [a, b] }
  const a2 = { ...a, title: { ...a.title, en: "New label" }, required: !a.required }, c = createQuestion("boolean", s.id)
  const v2 = { questions: [a2, c] }
  const d = compareVersions(v1, v2)
  assert.deepEqual(d.added, [c.id]); assert.deepEqual(d.removed, [b.id]); assert.deepEqual(d.changed, [{ id: a.id, fields: ["label", "required"] }])
  assert.equal(compareVersions(v1, { questions: [b, a] }).same, true) // order is not a change
  assert.equal(compareVersions(undefined, v1).added.length, 2) // first version: everything is new
})

test("diff: a section move or rename and a title change are not 'same'", () => {
  const f = emptyForm(); const g = structuredClone(f); g.sections[0].title.en = "Renamed"
  assert.equal(compareVersions(f, g).same, false); assert.deepEqual(compareVersions(f, g).sectionsChanged, [g.sections[0].id])
  const h = structuredClone(f); h.title.en = "New title"; assert.equal(compareVersions(f, h).titleChanged, true)
})

test("error codes are the DB names (060): do not rename without the backend", () => {
  const codes = ["form_locked_in_approval", "form_status_transition_not_allowed", "form_return_reason_required", "form_reason_required", "form_change_note_required", "form_approver_must_differ_from_author", "form_publish_requires_approval", "form_validation_failed"]
  const rec = submitForApproval(newLifecycle("f", "author"), author, "First version", 0, ctx)
  assert.equal(code(() => approveAndPublish(rec, { id: "author", canApprove: true }, ctx)), "form_approver_must_differ_from_author")
  assert.equal(code(() => recordEdit(rec, author)), "form_locked_in_approval")
  assert.equal(code(() => returnToDraft(rec, approver, "abc")), "form_return_reason_required")
  assert.ok(codes.every((c) => lifecycleError(c as never, "en").length > 0 && lifecycleError(c as never, "ar").length > 0))
})

test("review due date: none, ok, overdue by calendar day", () => {
  assert.equal(reviewState({}, "2026-11-28"), "none"); assert.equal(reviewState({ reviewDueDate: "2026-11-28" }, "2026-11-28"), "ok"); assert.equal(reviewState({ reviewDueDate: "2026-11-27" }, "2026-11-28"), "overdue")
})

test("the FIRST send for approval also needs a change note of 5 characters (DB 058/060)", () => {
  const first = newLifecycle("f", "author")
  assert.equal(code(() => submitForApproval(first, author, undefined, 0, ctx)), "form_change_note_required")
  assert.equal(code(() => submitForApproval(first, author, "abcd", 0, ctx)), "form_change_note_required")
  assert.equal(submitForApproval(first, author, "abcde", 0, ctx).state, "in_approval")
})

test("retire needs a reason of 5+ characters, un-retire returns to published, both are logged", async () => {
  const { retire, unretire, UNRETIRE_TARGET } = await import("./lifecycle.ts")
  const pub = approveAndPublish(inApproval(), approver, ctx)
  assert.equal(code(() => retire(pub, approver, "no")), "form_reason_required")
  const gone = retire(pub, approver, "Replaced by v2 form"); assert.equal(gone.state, "retired"); assert.equal(gone.history.at(-1)!.reason, "Replaced by v2 form")
  assert.equal(code(() => unretire(pub, approver)), "form_status_transition_not_allowed")
  assert.equal(code(() => unretire(gone, { id: "x", canRetire: false })), "form_unretire_not_permitted")
  assert.equal(code(() => unretire({ ...gone, hasPublished: false }, approver)), "form_unretire_version_mismatch")
  const back = unretire(gone, approver); assert.equal(back.state, UNRETIRE_TARGET); assert.equal(UNRETIRE_TARGET, "published"); assert.equal(back.version, gone.version); assert.equal(back.hasPublished, true); assert.equal(back.history.at(-1)?.to, "published"); assert.equal(back.history.at(-1)?.from, "retired"); assert.deepEqual(back.history.slice(-2).map((e) => e.type), ["retired", "unretired"])
  assert.equal(availableActions(gone, approver, ctx).unretire, true); assert.equal(availableActions(pub, approver, ctx).unretire, false)
})

test("History label: summary.event unretired reads Un-retired even when the status row says published", async () => {
  const { historyLabel, eventLabel } = await import("./lifecycle-messages.ts")
  assert.equal(historyLabel("published", "unretired").en, "Un-retired")
  assert.equal(historyLabel("published").en, "Published")
  assert.equal(historyLabel("published", "something_new").en, "Published") // unknown event name: fall back to the status
  assert.equal(eventLabel.unretired.en, "Un-retired"); assert.ok(eventLabel.unretired.ar.length > 3)
})

test("un-retire server errors: 403 and 409 map to their own EN and AR messages", async () => {
  const { unretireCodeFromHttp } = await import("./lifecycle.ts"), { lifecycleError } = await import("./lifecycle-messages.ts")
  assert.equal(unretireCodeFromHttp(403, { code: "form_unretire_not_permitted" }), "form_unretire_not_permitted"); assert.equal(unretireCodeFromHttp(409, { reason: "form_unretire_version_mismatch" }), "form_unretire_version_mismatch")
  assert.equal(unretireCodeFromHttp(403), "form_unretire_not_permitted"); assert.equal(unretireCodeFromHttp(409), "form_unretire_version_mismatch"); assert.equal(unretireCodeFromHttp(400, { code: "other" }), null)
  for (const c of ["form_unretire_not_permitted", "form_unretire_version_mismatch"] as const) { assert.match(lifecycleError(c, "en"), /un-retire|published/); assert.match(lifecycleError(c, "ar"), /[ء-ي]/) }
})

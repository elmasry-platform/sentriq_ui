import { REVIEW_STAGE_DUE_DATE_EXISTS } from "./policy.ts"
import test from "node:test"
import assert from "node:assert/strict"
import { InspectionError, LocalInspectionRepository, RevisionConflictError, isOverdue, isReviewOverdue, type InspectionRecord } from "./repository.ts"

function withStorage(run: (repository: LocalInspectionRepository) => void) {
  const stored = new Map<string, string>()
  const previous = globalThis.localStorage
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => { stored.set(key, value) } } as Storage })
  try { run(new LocalInspectionRepository()) } finally { Object.defineProperty(globalThis, "localStorage", { configurable: true, value: previous }) }
}
const newInput = { workspaceId: "ws_northstar", siteId: "site_central", templateId: "form_safety_walk", templateVersion: 3, title: "Safety Walk", inspectorId: "u_inspector" }
const code = (expected: string) => (error: unknown) => error instanceof InspectionError && error.code === expected
const submitted = (repository: LocalInspectionRepository): InspectionRecord => {
  const record = repository.create(newInput)
  return repository.submit(record.id, [{ questionId: "q", value: "yes" }], record.revision)
}

test("inspection repository seeds mock records and scopes by workspace", () => withStorage((repository) => { assert.equal(repository.list().length, 5); assert.equal(repository.list("ws_northstar").length, 4) }))

test("create and draft save increment revisions and retain answers", () => withStorage((repository) => {
  const record = repository.create(newInput)
  assert.equal(record.revision, 1)
  const saved = repository.saveDraft(record.id, [{ questionId: "q1", value: true }], record.revision)
  assert.equal(saved.revision, 2)
  assert.equal(saved.status, "in_progress")
  assert.deepEqual(saved.answers[0].value, true)
}))

test("stale writes are rejected without overwriting the latest revision", () => withStorage((repository) => {
  const record = repository.get("INS-2026-0145")!
  repository.saveDraft(record.id, [{ questionId: "q", value: "new" }], record.revision)
  assert.throws(() => repository.saveDraft(record.id, [], record.revision), RevisionConflictError)
  assert.throws(() => repository.saveDraft(record.id, [], record.revision), code("STALE_REVISION"))
  assert.equal(repository.get(record.id)?.answers[0].value, "new")
}))

test("submit starts review at the first stage and returning requires a reason", () => withStorage((repository) => {
  const record = submitted(repository)
  assert.equal(record.status, "submitted")
  assert.equal(record.currentStage, "reviewer_1")
  assert.throws(() => repository.review(record.id, { decision: "returned", actorId: "u_r1", expectedRevision: record.revision }), /reason is required/)
  assert.throws(() => repository.review(record.id, { decision: "returned", actorId: "u_r1", reason: "no", expectedRevision: record.revision }), code("REASON_REQUIRED"))
  const returned = repository.review(record.id, { decision: "returned", actorId: "u_r1", reason: "Add evidence", expectedRevision: record.revision })
  assert.equal(returned.status, "returned")
  assert.equal(returned.currentStage, null)
  assert.equal(returned.reviewHistory[0].reason, "Add evidence")
}))

test("approval moves through three stages and ends approved", () => withStorage((repository) => {
  let record = submitted(repository)
  record = repository.review(record.id, { decision: "approved", actorId: "u_r1", stage: "reviewer_1", expectedRevision: record.revision })
  assert.equal(record.status, "in_review"); assert.equal(record.currentStage, "reviewer_2")
  record = repository.review(record.id, { decision: "approved", actorId: "u_r2", stage: "reviewer_2", expectedRevision: record.revision })
  assert.equal(record.status, "in_review"); assert.equal(record.currentStage, "final_reviewer")
  record = repository.review(record.id, { decision: "approved", actorId: "u_final", stage: "final_reviewer", expectedRevision: record.revision })
  assert.equal(record.status, "approved"); assert.equal(record.currentStage, null)
  assert.deepEqual(record.reviewHistory.map((entry) => entry.stage), ["reviewer_1", "reviewer_2", "final_reviewer"])
}))

test("a return at any stage resets, and resubmission restarts at the first stage", () => withStorage((repository) => {
  let record = submitted(repository)
  record = repository.review(record.id, { decision: "approved", actorId: "u_r1", expectedRevision: record.revision })
  record = repository.review(record.id, { decision: "returned", actorId: "u_r2", reason: "Photos are unclear", expectedRevision: record.revision })
  assert.equal(record.status, "returned"); assert.equal(record.currentStage, null)
  const draft = repository.saveDraft(record.id, [{ questionId: "q", value: "fixed" }], record.revision)
  const again = repository.submit(draft.id, draft.answers, draft.revision)
  assert.equal(again.currentStage, "reviewer_1")
  assert.equal(again.cycle, 2)
}))

test("separation of duties and stage checks are enforced by the repository", () => withStorage((repository) => {
  let record = submitted(repository)
  assert.throws(() => repository.review(record.id, { decision: "approved", actorId: "u_inspector", expectedRevision: record.revision }), code("SELF_REVIEW"))
  assert.throws(() => repository.review(record.id, { decision: "approved", actorId: "u_r2", stage: "reviewer_2", expectedRevision: record.revision }), code("WRONG_STAGE"))
  record = repository.review(record.id, { decision: "approved", actorId: "u_r1", expectedRevision: record.revision })
  assert.throws(() => repository.review(record.id, { decision: "approved", actorId: "u_r1", expectedRevision: record.revision }), code("ALREADY_REVIEWED"))
}))

test("a review decision on an inspection that is not waiting is rejected", () => withStorage((repository) => {
  const record = repository.get("INS-2026-0145")!
  assert.throws(() => repository.review(record.id, { decision: "approved", actorId: "u_r1", expectedRevision: record.revision }), code("NOT_WAITING_FOR_REVIEW"))
}))

test("stale review decisions are rejected", () => withStorage((repository) => {
  const record = submitted(repository)
  repository.review(record.id, { decision: "approved", actorId: "u_r1", expectedRevision: record.revision })
  assert.throws(() => repository.review(record.id, { decision: "approved", actorId: "u_r2", expectedRevision: record.revision }), RevisionConflictError)
}))

test("a per-template review chain override is respected", () => withStorage((repository) => {
  const created = repository.create({ ...newInput, reviewStages: ["reviewer_1", "final_reviewer"] })
  let record = repository.submit(created.id, [], created.revision)
  record = repository.review(record.id, { decision: "approved", actorId: "u_r1", expectedRevision: record.revision })
  assert.equal(record.currentStage, "final_reviewer")
  record = repository.review(record.id, { decision: "approved", actorId: "u_final", expectedRevision: record.revision })
  assert.equal(record.status, "approved")
}))

test("overdue: company due day passed AND the server has not received it (draft, in progress, returned, scheduled)", () => {
  const now = new Date("2026-11-20T12:00:00Z")
  for (const status of ["draft", "in_progress", "returned", "scheduled"] as const) assert.equal(isOverdue({ status, dueAt: "2026-11-19T12:00:00Z" }, now), true)
  assert.equal(isOverdue({ status: "draft", dueAt: "2026-11-21T12:00:00Z" }, now), false)
  assert.equal(isOverdue({ status: "draft", dueAt: "2026-11-20T09:00:00Z" }, now), false) // due today: not overdue yet
  for (const status of ["submitted", "in_review", "approved", "cancelled"] as const) assert.equal(isOverdue({ status, dueAt: "2026-11-19T12:00:00Z" }, now), false)
  assert.equal(isOverdue({ status: "draft", dueAt: undefined }, now), false)
})

test("overdue flips at company midnight (Cairo, date-only and timestamp due dates)", () => {
  const draft = { status: "draft" as const, dueAt: "2026-11-27" }
  assert.equal(isOverdue(draft, Date.parse("2026-11-27T21:59:59Z"), "Africa/Cairo"), false) // 23:59:59 Cairo
  assert.equal(isOverdue(draft, Date.parse("2026-11-27T22:00:01Z"), "Africa/Cairo"), true)  // 00:00:01 Cairo, next day
  // A due timestamp late in the evening UTC is already the NEXT day in Cairo: its day is the 28th.
  assert.equal(isOverdue({ status: "draft", dueAt: "2026-11-27T23:00:00Z" }, Date.parse("2026-11-28T21:59:59Z"), "Africa/Cairo"), false)
  assert.equal(isOverdue({ status: "draft", dueAt: "2026-11-27T23:00:00Z" }, Date.parse("2026-11-28T22:00:01Z"), "Africa/Cairo"), true)
})

test("overdue around DST changes (New York: 23-hour and 25-hour days)", () => {
  const ny = "America/New_York", d = (day: string) => ({ status: "returned" as const, dueAt: day })
  assert.equal(isOverdue(d("2026-03-07"), Date.parse("2026-03-08T04:59:59Z"), ny), false); assert.equal(isOverdue(d("2026-03-07"), Date.parse("2026-03-08T05:00:01Z"), ny), true)
  assert.equal(isOverdue(d("2026-03-08"), Date.parse("2026-03-09T03:59:59Z"), ny), false); assert.equal(isOverdue(d("2026-03-08"), Date.parse("2026-03-09T04:00:01Z"), ny), true) // spring forward day
  assert.equal(isOverdue(d("2026-11-01"), Date.parse("2026-11-02T04:59:59Z"), ny), false); assert.equal(isOverdue(d("2026-11-01"), Date.parse("2026-11-02T05:00:01Z"), ny), true) // fall back day
})

test("Review Overdue is off without a per-stage due date; it never uses the inspection due date. Inspection Overdue uses the assignment zone", () => {
  const now = new Date("2026-11-28T12:00:00Z"), past = "2026-11-27T12:00:00Z"
  for (const status of ["submitted", "in_review"] as const) { assert.equal(isReviewOverdue({ status, dueAt: past } as never, now), false); assert.equal(isReviewOverdue({ status, stageDueAt: past }, now), false); assert.equal(isOverdue({ status, dueAt: past }, now), false) }
  assert.equal(REVIEW_STAGE_DUE_DATE_EXISTS, false)
  const at = Date.parse("2026-11-27T22:30:00Z") // 00:30 on the 28th in Cairo, 17:30 on the 27th in New York
  assert.equal(isOverdue({ status: "draft", dueAt: "2026-11-27", dueTimezone: "Africa/Cairo" }, at), true); assert.equal(isOverdue({ status: "draft", dueAt: "2026-11-27", dueTimezone: "America/New_York" }, at), false)
})

test("Inspection Overdue: Cairo DST end (29 to 30 Oct 2026, 25-hour day) and DST start (24 Apr 2026) use the assignment zone", () => {
  const rec = { status: "draft" as const, dueTimezone: "Africa/Cairo" }
  assert.equal(isOverdue({ ...rec, dueAt: "2026-10-28" }, Date.parse("2026-10-28T21:30:00Z")), true)  // 00:30 EEST on 29 Oct
  assert.equal(isOverdue({ ...rec, dueAt: "2026-10-29" }, Date.parse("2026-10-29T21:30:00Z")), false) // 23:30 EET, still the 29th
  assert.equal(isOverdue({ ...rec, dueAt: "2026-10-29" }, Date.parse("2026-10-29T22:30:00Z")), true)  // 00:30 on 30 Oct
  assert.equal(isOverdue({ ...rec, dueAt: "2026-04-23" }, Date.parse("2026-04-23T21:30:00Z")), false) // 23:30 EET on 23 Apr
  assert.equal(isOverdue({ ...rec, dueAt: "2026-04-23" }, Date.parse("2026-04-23T22:30:00Z")), true)  // 00:30 on 24 Apr
})
test("Inspection Overdue with the entry still in the phone queue (offline, not acknowledged): record stays not received, so it is still Overdue; once the server accepts it, it is not", () => {
  const past = "2026-11-20T10:00:00Z", now = Date.parse("2026-11-28T12:00:00Z")
  for (const status of ["draft", "in_progress", "returned", "scheduled"] as const) assert.equal(isOverdue({ status, dueAt: past }, now), true)
  for (const status of ["submitted", "in_review", "approved", "cancelled"] as const) assert.equal(isOverdue({ status, dueAt: past }, now), false)
})

test("no stored zone: UTC is used and labelled, never Egypt", async () => {
  const { ASSIGNMENT_TIMEZONE_FALLBACK, dueZoneLabel } = await import("./policy.ts")
  assert.equal(ASSIGNMENT_TIMEZONE_FALLBACK, "UTC"); assert.equal(dueZoneLabel(undefined), "UTC"); assert.equal(dueZoneLabel("Africa/Cairo"), "Africa/Cairo")
  // 22:30Z on the 27th is already the 28th in Cairo but still the 27th in UTC: with no stored zone it is NOT overdue
  assert.equal(isOverdue({ status: "draft", dueAt: "2026-11-27" }, Date.parse("2026-11-27T22:30:00Z")), false)
  assert.equal(isOverdue({ status: "draft", dueAt: "2026-11-27" }, Date.parse("2026-11-28T00:30:00Z")), true)
  const { readFileSync } = await import("node:fs")
  for (const f of ["../../components/sentriq/inspections.tsx", "../../components/sentriq/forms-library.tsx", "./policy.ts"]) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), "utf8"), /Africa\/Cairo["']/ , f)
})

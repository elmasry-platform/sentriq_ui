import test from "node:test"
import assert from "node:assert/strict"
import { demoActorForRole, loadLifecycle, saveLifecycle, isInApproval, tryApprove, publishRequest, noteAfterStateChange, mockIndependentReviewers, MOCK_INDEPENDENT_REVIEWERS_DEFAULT } from "./lifecycle-store.ts"
import { newLifecycle, submitForApproval, returnToDraft, recordEdit, returnInfo, availableActions } from "./lifecycle.ts"
const CTX1 = { independentReviewers: 1 }
const mem = new Map<string, string>()
;(globalThis as unknown as { localStorage: Storage }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v) }, removeItem: (k: string) => { mem.delete(k) }, clear: () => mem.clear(), key: () => null, length: 0 } as Storage

test("inspector, employee and form_designer cannot approve; admin and reviewer can", () => {
  for (const r of ["inspector", "employee", "form_designer"]) assert.equal(demoActorForRole(r).canApprove, false)
  for (const r of ["company_admin", "reviewer_1"]) assert.equal(demoActorForRole(r).canApprove, true)
  assert.equal(demoActorForRole("reviewer_1").id, "demo-reviewer_1")
})

test("dry run: the author is blocked and nothing is approved", () => {
  const author = demoActorForRole("company_admin")
  const sent = submitForApproval(newLifecycle("f1", author.id), author, "note text", 0, CTX1)
  const res = tryApprove(sent, author, { independentReviewers: 1 })
  assert.equal(res.ok, false)
  assert.equal(sent.state, "in_approval")
})

test("dry run: another role can approve", () => {
  const author = demoActorForRole("company_admin")
  const sent = submitForApproval(newLifecycle("f1", author.id), author, "note text", 0, CTX1)
  const res = tryApprove(sent, demoActorForRole("reviewer_1"), { independentReviewers: 1 })
  assert.equal(res.ok, true)
  if (res.ok) assert.equal(res.next.state, "published")
})

test("in approval survives a reload (saved in the store, read again)", () => {
  const author = demoActorForRole("company_admin")
  saveLifecycle(submitForApproval(newLifecycle("f9", author.id), author, "note text", 0, CTX1))
  assert.equal(isInApproval("f9"), true)
  assert.equal(loadLifecycle("f9")?.state, "in_approval")
  assert.equal(isInApproval("other"), false)
})

test("toolbar Publish never publishes: the creator sends for approval and cannot approve", () => {
  const creator = demoActorForRole("company_admin")
  assert.equal(publishRequest(newLifecycle("f2", creator.id), creator, 0, undefined, CTX1).kind, "needs_note")
  const res = publishRequest(newLifecycle("f2", creator.id), creator, 0, "First version", CTX1)
  assert.equal(res.kind, "sent")
  if (res.kind !== "sent") return
  assert.equal(res.next.state, "in_approval")
  assert.equal(tryApprove(res.next, creator, { independentReviewers: 1 }).ok, false)
  const other = tryApprove(res.next, demoActorForRole("reviewer_1"), { independentReviewers: 1 })
  assert.equal(other.ok, true)
})
test("Publish by a role without approve rights also needs a note, then only sends", () => {
  const insp = demoActorForRole("inspector")
  assert.equal(publishRequest(newLifecycle("f3", insp.id), insp, 0, undefined, CTX1).kind, "needs_note")
  assert.equal(publishRequest(newLifecycle("f3", insp.id), insp, 0, "First version", CTX1).kind, "sent")
  assert.equal(publishRequest(newLifecycle("f3", insp.id), insp, 2, "First version", CTX1).kind, "error")
})

test("Publish sends once the typed note has 5+ characters; 4 characters still asks for a note", () => {
  const a = demoActorForRole("company_admin")
  assert.equal(publishRequest(newLifecycle("f5", a.id), a, 0, "abcd", CTX1).kind, "needs_note")
  assert.equal(publishRequest(newLifecycle("f5", a.id), a, 0, "abcde", CTX1).kind, "sent")
})

test("send, return, edit, Publish: the old note is gone, so Publish asks for a new note (no silent send)", () => {
  const author = demoActorForRole("company_admin"), approver = demoActorForRole("reviewer_1")
  let note = "First version"
  const sent = publishRequest(newLifecycle("f6", author.id), author, 0, note, CTX1)
  assert.equal(sent.kind, "sent")
  if (sent.kind !== "sent") return
  note = noteAfterStateChange("draft", sent.next.state, note); assert.equal(note, "")
  const back = returnToDraft(sent.next, approver, "Please fix the wording")
  note = noteAfterStateChange(sent.next.state, back.state, "typed while in approval"); assert.equal(note, "")
  const edited = recordEdit(back, author)
  assert.equal(publishRequest(edited, author, 0, note, CTX1).kind, "needs_note")
  assert.equal(noteAfterStateChange("draft", "draft", "keep"), "keep")
})

test("the return reason shows to the author until the next send, and survives a reload", () => {
  const author = demoActorForRole("company_admin"), approver = demoActorForRole("reviewer_1")
  const sent = submitForApproval(newLifecycle("f7", author.id), author, "First version", 0, CTX1)
  assert.equal(returnInfo(sent), undefined)
  const back = returnToDraft(sent, approver, "Please fix wording")
  assert.equal(returnInfo(back)?.reason, "Please fix wording")
  const edited = recordEdit(back, author)
  assert.equal(returnInfo(edited)?.reason, "Please fix wording")
  saveLifecycle(edited)
  assert.equal(returnInfo(loadLifecycle("f7")!)?.reason, "Please fix wording")
  const again = submitForApproval(edited, author, "Second try", 0, CTX1)
  assert.equal(returnInfo(again), undefined)
  assert.equal(returnInfo(returnToDraft(again, approver, "Still wrong")) ?.reason, "Still wrong")
})

test("independent reviewer count (mock): fixture value 0 blocks publish, 2 allows, unset uses the default", () => {
  const smem = new Map<string, string>()
  ;(globalThis as unknown as { sessionStorage: Storage }).sessionStorage = { getItem: (k: string) => smem.get(k) ?? null, setItem: (k: string, v: string) => { smem.set(k, v) }, removeItem: (k: string) => { smem.delete(k) }, clear: () => smem.clear(), key: () => null, length: 0 } as Storage
  const author = demoActorForRole("company_admin"), other = demoActorForRole("reviewer_1")
  const sent = submitForApproval(newLifecycle("f9", author.id), author, "note text", 0, CTX1)
  assert.equal(mockIndependentReviewers(), MOCK_INDEPENDENT_REVIEWERS_DEFAULT)
  smem.set("sentriq-demo-reviewers", "0")
  const blocked = tryApprove(sent, other, { independentReviewers: mockIndependentReviewers() })
  assert.equal(blocked.ok, false)
  assert.equal(!blocked.ok && blocked.code, "form_no_independent_reviewer")
  smem.set("sentriq-demo-reviewers", "2")
  assert.equal(tryApprove(sent, other, { independentReviewers: mockIndependentReviewers() }).ok, true)
  smem.set("sentriq-demo-reviewers", "junk")
  assert.equal(mockIndependentReviewers(), MOCK_INDEPENDENT_REVIEWERS_DEFAULT)
})

test("no independent reviewer: the send itself is refused, the template stays a draft", () => {
  const author = demoActorForRole("company_admin")
  const draft = newLifecycle("f10", author.id)
  const r = publishRequest(draft, author, 0, "a real change note", { independentReviewers: 0 })
  assert.equal(r.kind, "error")
  assert.equal(r.kind === "error" && r.code, "form_no_independent_reviewer")
  assert.equal(publishRequest(draft, author, 0, "a real change note", { independentReviewers: 1 }).kind, "sent")
  assert.equal(availableActions(draft, author, { independentReviewers: 0 }).submitBlocked, true)
  assert.equal(availableActions(draft, author, { independentReviewers: 1 }).submitBlocked, false)
})

import test from "node:test"
import assert from "node:assert/strict"
import { demoActorForRole, loadLifecycle, saveLifecycle, isInApproval, tryApprove } from "./lifecycle-store.ts"
import { newLifecycle, submitForApproval } from "./lifecycle.ts"
const mem = new Map<string, string>()
;(globalThis as unknown as { localStorage: Storage }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v) }, removeItem: (k: string) => { mem.delete(k) }, clear: () => mem.clear(), key: () => null, length: 0 } as Storage

test("inspector, employee and form_designer cannot approve; admin and reviewer can", () => {
  for (const r of ["inspector", "employee", "form_designer"]) assert.equal(demoActorForRole(r).canApprove, false)
  for (const r of ["company_admin", "reviewer_1"]) assert.equal(demoActorForRole(r).canApprove, true)
  assert.equal(demoActorForRole("reviewer_1").id, "demo-reviewer_1")
})

test("dry run: the author is blocked and nothing is approved", () => {
  const author = demoActorForRole("company_admin")
  const sent = submitForApproval(newLifecycle("f1", author.id), author, "note text", 0)
  const res = tryApprove(sent, author, { activeEligibleApprovers: 1 })
  assert.equal(res.ok, false)
  assert.equal(sent.state, "in_approval")
})

test("dry run: another role can approve", () => {
  const author = demoActorForRole("company_admin")
  const sent = submitForApproval(newLifecycle("f1", author.id), author, "note text", 0)
  const res = tryApprove(sent, demoActorForRole("reviewer_1"), { activeEligibleApprovers: 1 })
  assert.equal(res.ok, true)
  if (res.ok) assert.equal(res.next.state, "published")
})

test("in approval survives a reload (saved in the store, read again)", () => {
  const author = demoActorForRole("company_admin")
  saveLifecycle(submitForApproval(newLifecycle("f9", author.id), author, "note text", 0))
  assert.equal(isInApproval("f9"), true)
  assert.equal(loadLifecycle("f9")?.state, "in_approval")
  assert.equal(isInApproval("other"), false)
})

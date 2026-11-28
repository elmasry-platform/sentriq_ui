import test from "node:test"
import assert from "node:assert/strict"
import { criticalSendBlocked, minReviewStages, defaultReviewerValid, resubmitCheck } from "./policy.ts"
import { criticalBlockedText } from "./messages.ts"

const crit = [{ priority: "critical" }], low = [{ priority: "low" }]
test("critical flag + 0 stages + no valid default reviewer role blocks the send; nothing else does", () => {
  assert.equal(criticalSendBlocked({ templateStages: 0, defaultReviewerValid: false }, crit), true)
  assert.equal(criticalSendBlocked({ templateStages: 0, defaultReviewerValid: true }, crit), false) // routes to the default reviewer
  assert.equal(criticalSendBlocked({ templateStages: 2, defaultReviewerValid: false }, crit), false) // the template chain handles it
  assert.equal(criticalSendBlocked({ templateStages: 0, defaultReviewerValid: false }, low), false) // not critical
  assert.equal(criticalSendBlocked({ templateStages: 0, defaultReviewerValid: false }, []), false)
  assert.equal(criticalSendBlocked(undefined, crit), false) // company data not known yet: UI does not guess
  assert.equal(minReviewStages(0, crit), 1)
})
test("blocked text exists in EN and AR and says the answers are kept", () => {
  assert.match(criticalBlockedText("en"), /eligible reviewer/); assert.match(criticalBlockedText("en"), /preview only/i); assert.match(criticalBlockedText("en"), /saved on this phone/); assert.ok(criticalBlockedText("ar").length > 40)
})

test("Default Reviewer: final_reviewer permission, active, same company, site access, not the inspector, not the submitter", () => {
  const m = (o: object = {}) => ({ id: "u_r", companyId: "c1", active: true, permissions: ["final_reviewer"], siteIds: ["s1"], ...o })
  const ctx = { companyId: "c1", siteId: "s1", inspectorId: "u_insp" }
  assert.equal(defaultReviewerValid([m()], ctx), true)
  assert.equal(defaultReviewerValid([m({ id: "u_insp" })], ctx), false)
  assert.equal(defaultReviewerValid([m()], { ...ctx, submitterId: "u_r" }), false)
  assert.equal(defaultReviewerValid([m({ active: false })], ctx), false)
  assert.equal(defaultReviewerValid([m({ companyId: "c2" })], ctx), false)
  assert.equal(defaultReviewerValid([m({ siteIds: ["s2"] })], ctx), false)
  assert.equal(defaultReviewerValid([m({ permissions: ["reviewer_1"] })], ctx), false)
  assert.equal(defaultReviewerValid([], ctx), false)
})
test("resubmitCheck: flagged questions need a real change on one of them; no flags = any change; nothing = refused", () => {
  assert.equal(resubmitCheck(["q1"], []), "no_change")
  assert.equal(resubmitCheck(["q1"], ["q2"]), "only_unflagged")
  assert.equal(resubmitCheck(["q1"], ["q1"]), "ok")
  assert.equal(resubmitCheck(["q1"], ["q1", "q2"]), "ok") // the review then restarts at stage 1 (returnPath)
  assert.equal(resubmitCheck([], ["q2"]), "ok")
  assert.equal(resubmitCheck([], []), "no_change")
})

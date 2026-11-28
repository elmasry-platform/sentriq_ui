import test from "node:test"
import assert from "node:assert/strict"
import { criticalSendBlocked, minReviewStages, defaultReviewerValid } from "./policy.ts"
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
  assert.match(criticalBlockedText("en"), /Company HSE Manager/); assert.match(criticalBlockedText("en"), /preview only/i); assert.match(criticalBlockedText("en"), /saved on this phone/); assert.ok(criticalBlockedText("ar").length > 40)
})

test("Default Reviewer needs an independent, active, authorized Company HSE Manager", () => {
  const hse = (o: object = {}) => ({ id: "u_h", roleId: "company_hse_manager", active: true, canReview: true, ...o })
  assert.equal(defaultReviewerValid([hse()], "u_insp"), true)
  assert.equal(defaultReviewerValid([hse({ id: "u_insp" })], "u_insp"), false) // the inspector himself is not independent
  assert.equal(defaultReviewerValid([hse({ active: false })], "u_insp"), false)
  assert.equal(defaultReviewerValid([hse({ canReview: false })], "u_insp"), false)
  assert.equal(defaultReviewerValid([hse({ roleId: "site_manager" })], "u_insp"), false)
  assert.equal(defaultReviewerValid([], "u_insp"), false)
})

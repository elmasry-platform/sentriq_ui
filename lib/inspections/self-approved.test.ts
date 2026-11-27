import test from "node:test"
import assert from "node:assert/strict"
import { isSelfApproved, selfApprovedText } from "./self-approved.ts"
test("only an approval by the person who submitted is stamped self-approved", () => {
  assert.equal(isSelfApproved({ decision: "approved", actorId: "u1" }, "u1"), true)
  assert.equal(isSelfApproved({ decision: "approved", actorId: "u2" }, "u1"), false)
  assert.equal(isSelfApproved({ decision: "returned", actorId: "u1" }, "u1"), false)
  assert.equal(selfApprovedText("en"), "Self-approved"); assert.ok(selfApprovedText("ar").length > 0)
})

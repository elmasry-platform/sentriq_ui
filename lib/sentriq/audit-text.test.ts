import test from "node:test"
import assert from "node:assert/strict"
import { auditSummary } from "./audit-text.ts"
test("activity lines follow the display language; unknown code shows the stored text", () => {
  const e = { action: "inspection.returned", summary: "Returned an inspection with a correction request." }
  assert.equal(auditSummary(e, "en"), e.summary); assert.match(auditSummary(e, "ar"), /[\u0600-\u06FF]/)
  assert.equal(auditSummary({ action: "x.y", summary: "Stored" }, "ar"), "Stored")
})

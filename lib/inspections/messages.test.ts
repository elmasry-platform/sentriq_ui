import test from "node:test"
import assert from "node:assert/strict"
import { purgedNotice, signOutWarning } from "./messages.ts"
test("sign out warning names the count in both languages", () => {
  assert.match(signOutWarning(1, "en"), /^1 inspection has not been sent/)
  assert.match(signOutWarning(3, "en"), /^3 inspections have not been sent/)
  assert.match(signOutWarning(2, "ar"), /2/)
})
test("purge notice names the days and says the draft is kept, EN and AR", () => {
  assert.equal(purgedNotice(14, "en"), "Queued answers older than 14 days were removed from this phone. Your draft is kept.")
  assert.match(purgedNotice(14, "ar"), /14/)
})

import { blockedReason, blockedReasonText, photoStatusText } from "./messages.ts"
test("blocked reasons and photo status words exist in EN and AR; the stand-in codes map in one place", () => {
  assert.equal(blockedReason("NOT_FOUND"), "template_retired"); assert.equal(blockedReason("FORBIDDEN"), "access_revoked"); assert.equal(blockedReason("X"), "unknown"); assert.equal(blockedReason(undefined), "unknown")
  for (const r of ["access_revoked", "template_retired", "unknown"] as const) for (const l of ["en", "ar"] as const) assert.ok(blockedReasonText(r, l).includes(l === "en" ? "Save a copy" : "احفظ نسخة"))
  assert.equal(photoStatusText("processing", "en"), "Processing"); assert.equal(photoStatusText("processing", "ar"), "قيد الفحص")
  assert.equal(photoStatusText("blocked", "en"), "This file was blocked by security scanning."); assert.equal(photoStatusText("blocked", "ar"), "حُجب الملف بواسطة الفحص الأمني")
})

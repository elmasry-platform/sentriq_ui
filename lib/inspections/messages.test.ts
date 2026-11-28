import { localDigits } from "../sentriq/format.ts"
import test from "node:test"
import assert from "node:assert/strict"
import { purgedNotice, signOutWarning, evidenceLinkExpiredText } from "./messages.ts"
import { EVIDENCE_LINK_MINUTES } from "./policy.ts"
test("sign out warning names the count in both languages", () => {
  assert.match(signOutWarning(1, "en"), /^1 inspection has not been sent/)
  assert.match(signOutWarning(3, "en"), /^3 inspections have not been sent/)
  assert.match(signOutWarning(2, "ar"), new RegExp(localDigits("2", "ar")))
})
test("purge notice names the days and says the draft is kept, EN and AR", () => {
  assert.equal(purgedNotice(14, "en"), "Queued answers older than 14 days were removed from this phone. Your draft is kept.")
  assert.match(purgedNotice(14, "ar"), new RegExp(localDigits("14 يومًا", "ar"))); assert.match(purgedNotice(2, "ar"), /يومين/); assert.match(purgedNotice(5, "ar"), new RegExp(localDigits("5 أيام", "ar")))
})

import { blockedReason, blockedReasonText, photoStatusText } from "./messages.ts"
test("blocked reasons and photo status words exist in EN and AR; the stand-in codes map in one place", () => {
  assert.equal(blockedReason("NOT_FOUND"), "task_gone"); assert.equal(blockedReason("TEMPLATE_RETIRED"), "template_retired"); assert.equal(blockedReason("FORBIDDEN"), "access_revoked"); assert.equal(blockedReason("X"), "unknown"); assert.equal(blockedReason(undefined), "unknown")
  for (const r of ["access_revoked", "template_retired", "unknown"] as const) for (const l of ["en", "ar"] as const) assert.ok(blockedReasonText(r, l).includes(l === "en" ? "Save a copy" : "احفظ نسخة"))
  assert.equal(photoStatusText("processing", "en"), "Processing"); assert.equal(photoStatusText("processing", "ar"), "قيد الفحص")
  assert.equal(photoStatusText("blocked", "en"), "This file was blocked by security scanning."); assert.equal(photoStatusText("blocked", "ar"), "حُجب الملف بواسطة الفحص الأمني")
})

test("every server reason maps to a message in EN and AR; conflict only for revision_conflict", () => {
  for (const code of ["validation_failed", "site_access_lost", "assignment_revoked", "inspection_returned", "revision_conflict", "NOT_FOUND", "FORBIDDEN"]) for (const l of ["en", "ar"] as const) { const r = blockedReason(code); assert.notEqual(r, "unknown", code); assert.ok(blockedReasonText(r, l).length > 20) }
  assert.equal(blockedReason("site_access_lost"), "access_revoked"); assert.equal(blockedReason("assignment_revoked"), "task_gone"); assert.match(blockedReasonText("task_gone", "en"), /cancelled or moved.*still on this phone/); assert.match(blockedReasonText("task_gone", "ar"), /ألغاء|إلغاء/); assert.equal(blockedReason("revision_conflict"), "needs_refresh")
})

test("five photo states have EN and AR words; on device is never worded as uploaded", () => {
  for (const st of ["on_device", "uploading", "processing", "ready", "blocked"] as const) for (const l of ["en", "ar"] as const) assert.ok(photoStatusText(st, l).length > 3)
  assert.equal(photoStatusText("on_device", "en"), "On device"); assert.equal(photoStatusText("uploading", "ar"), "جارٍ الرفع"); assert.ok(!/upload(ed)?$/i.test(photoStatusText("on_device", "en")))
})

import { minReviewStages as minStages } from "./policy.ts"
import { criticalFlagNote } from "./messages.ts"
test("a critical flag forces at least one review stage; other severities do not; a flag is only a marker", () => {
  const f = (priority: string) => ({ priority })
  assert.equal(minStages(0, [f("critical")]), 1); assert.equal(minStages(0, [f("high"), f("low")]), 0); assert.equal(minStages(0, []), 0)
  assert.equal(minStages(2, [f("critical")]), 2); assert.equal(minStages(3, []), 3); assert.equal(minStages(1, [f("low"), f("critical")]), 1)
  for (const l of ["en", "ar"] as const) assert.ok(criticalFlagNote(l).length > 20)
})
test("expired evidence link message exists in both languages and the link lives 10 minutes", () => {
  assert.equal(EVIDENCE_LINK_MINUTES, 10)
  assert.equal(evidenceLinkExpiredText("en"), "This link expired. Open the record again to get a new one.")
  assert.match(evidenceLinkExpiredText("ar"), /انتهت صلاحية/)
})

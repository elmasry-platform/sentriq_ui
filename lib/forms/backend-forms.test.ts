import test from "node:test"
import assert from "node:assert/strict"
import { allowedActions, buildFormBody, checkNewForm, definitionSummary, isOutcomeUnknown, pickTitle, statusKnown, verifyAfterUnknown } from "./backend-forms.ts"
import { createBackendClient, type ClientFetch } from "../server/client.ts"
import { SERVER_ERROR_TEXT } from "../inspections/server-error-text.ts"

test("pickTitle: reader language first, then the other, then any, never empty", () => {
  assert.equal(pickTitle({ title: { en: "Fire", ar: "حريق" } }, "ar"), "حريق")
  assert.equal(pickTitle({ title: { en: "Fire" } }, "ar"), "Fire")
  assert.equal(pickTitle({ title: { fr: "Feu" } }, "en"), "Feu")
  assert.equal(pickTitle({ title: { en: "  ", ar: "" } }, "en"), "—")
  assert.equal(pickTitle({ title: undefined as never }, "en", "x"), "x")
})
test("definitionSummary reads any shape defensively", () => {
  assert.deepEqual(definitionSummary({ sections: [1, 2], questions: [1, 2, 3] }), { sections: 2, questions: 3 })
  for (const bad of [null, undefined, 5, "x", [], {}, { sections: "no" }]) assert.deepEqual(definitionSummary(bad), { sections: 0, questions: 0 })
})
test("allowedActions: edit and check on draft only, approve only when waiting; submit/return/status are not offered at all", () => {
  assert.deepEqual(allowedActions({ status: "draft" }), { edit: true, validate: true, approve: false })
  assert.deepEqual(allowedActions({ status: "in_approval" }), { edit: false, validate: false, approve: true })
  for (const s of ["published", "retired", "archived", "weird"]) assert.deepEqual(allowedActions({ status: s }), { edit: false, validate: false, approve: false })
  assert.deepEqual(Object.keys(allowedActions({ status: "draft" })), ["edit", "validate", "approve"])
  assert.ok(statusKnown("in_approval") && !statusKnown("weird"))
})
test("checkNewForm and buildFormBody", () => {
  assert.equal(checkNewForm({ titleEn: " ", titleAr: "", category: "x" }), "title_required")
  assert.equal(checkNewForm({ titleEn: "A", titleAr: "", category: "c".repeat(101) }), "category_too_long")
  assert.equal(checkNewForm({ titleEn: "A", titleAr: "", category: "c".repeat(100) }), null)
  const b = buildFormBody({ titleEn: " Fire drill ", titleAr: "", category: "" })
  assert.deepEqual(b.title, { en: "Fire drill" }); assert.deepEqual(b.languages, ["en"]); assert.equal(b.category, "Custom")
  const d = b.definition as Record<string, unknown>
  assert.ok(Array.isArray(d.sections) && (d.sections as unknown[]).length === 1 && Array.isArray(d.questions))
  for (const k of ["title", "category", "id", "draftId", "status", "revision", "modifiedAt", "publishedVersions"]) assert.ok(!(k in d), k)
  assert.deepEqual(buildFormBody({ titleEn: "A", titleAr: "ب", category: "C" }).languages, ["en", "ar"])
})

const ok = (data: unknown) => async () => ({ ok: true as const, status: 200, data: data as { revision?: number } })
test("verifyAfterUnknown: applied, not_applied, unknown", async () => {
  assert.equal(await verifyAfterUnknown(ok({ revision: 4 }), "f", 3, (r) => (r.revision ?? 0) > 3), "applied")
  assert.equal(await verifyAfterUnknown(ok({ revision: 3 }), "f", 3, (r) => (r.revision ?? 0) > 3), "not_applied")
  assert.equal(await verifyAfterUnknown(ok({ revision: 9, status: "x" }), "f", 3, () => false), "unknown") // changed, but not by this write as far as we can tell
  assert.equal(await verifyAfterUnknown(async () => ({ ok: false, kind: "timeout", status: 0, code: "timeout", retryAfterMs: 0 }), "f", 3, () => true), "unknown")
  assert.equal(await verifyAfterUnknown(ok(undefined), "f", 3, () => true), "unknown")
})
test("isOutcomeUnknown: timeout, offline write and 504 database_timeout; not a plain 4xx", () => {
  assert.equal(isOutcomeUnknown({ ok: false, kind: "timeout", status: 504, code: "database_timeout", retryAfterMs: 0, outcomeUnknown: true }), true)
  assert.equal(isOutcomeUnknown({ ok: false, kind: "rejected", status: 409, code: "form_revision_conflict", retryAfterMs: 0 }), false)
  assert.equal(isOutcomeUnknown({ ok: true, status: 200, data: 1 }), false)
})
test("every failure kind the screen can show has EN and AR text", () => {
  for (const code of ["timeout", "offline", "database_timeout", "http_401", "form_revision_conflict", "form_validation_failed", "invalid_tenant_id", "forbidden", "database_error"]) {
    assert.ok(SERVER_ERROR_TEXT[code]?.en && SERVER_ERROR_TEXT[code]?.ar, code)
  }
})

// Empty 2xx body (Backend: submit/return/status may answer 204 or 200 with no body). The client must treat both as success with no data.
function once(status: number, body?: string): ReturnType<typeof createBackendClient> {
  const fetchImpl: ClientFetch = async () => ({ status, headers: { get: () => null }, text: async () => body ?? "" })
  return createBackendClient({ baseUrl: "https://be.test", getToken: () => "t", fetchImpl })
}
test("empty 2xx: 204, 200 with empty text, and 200 with whitespace are all ok with data undefined", async () => {
  for (const [st, body] of [[204, undefined], [200, ""], [200, "  \n"], [202, undefined]] as const) {
    const r = await once(st, body).submitForm("f", { expectedRevision: 1, changeNote: "x" })
    assert.ok(r.ok, `${st}`); if (r.ok) assert.equal(r.data, undefined)
  }
})

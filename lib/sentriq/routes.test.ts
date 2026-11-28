import test from "node:test"
import assert from "node:assert/strict"
import { inspectionHref, runHref, reviewHref, actionHref, normalizeDetailRoute, isDetailShell, DETAIL_SHELLS, legacyDetailTarget } from "./routes.ts"
test("links point at the four fixed shell pages with the id in the query", () => {
  assert.equal(inspectionHref("INS-2026-0148"), "/app/inspections/view?id=INS-2026-0148"); assert.equal(inspectionHref("INS-1", "#findings"), "/app/inspections/view?id=INS-1#findings")
  assert.equal(runHref("INS-1"), "/app/inspections/run?id=INS-1"); assert.equal(reviewHref("INS-1"), "/app/reviews/view?id=INS-1"); assert.equal(actionHref("ACT-9"), "/app/actions/view?id=ACT-9")
  assert.equal(inspectionHref("a b/c"), "/app/inspections/view?id=a%20b%2Fc")
})
test("shell route plus query gives the internal route; no id or a path trick goes back to the list", () => {
  assert.equal(normalizeDetailRoute("/app/inspections/view", "?id=INS-1"), "/app/inspections/INS-1"); assert.equal(normalizeDetailRoute("/app/inspections/run", "?id=INS-1"), "/app/inspections/INS-1/run")
  assert.equal(normalizeDetailRoute("/app/reviews/view", "?id=INS-1"), "/app/reviews/INS-1"); assert.equal(normalizeDetailRoute("/app/actions/view", "?id=ACT-9"), "/app/actions/ACT-9")
  assert.equal(normalizeDetailRoute("/app/inspections/view", ""), "/app/inspections"); assert.equal(normalizeDetailRoute("/app/inspections/view", "?id=../x"), "/app/inspections")
  for (const bad of [".", "..", "a\\b", "%2e%2e"]) assert.equal(normalizeDetailRoute("/app/inspections/view", `?id=${bad}`), "/app/inspections")
  assert.equal(normalizeDetailRoute("/app/inspections", "?id=INS-1"), "/app/inspections"); assert.equal(normalizeDetailRoute("/app/forms", ""), "/app/forms"); assert.ok(!isDetailShell("/app/inspections")); assert.ok(isDetailShell("/app/inspections/run"))
  assert.equal(DETAIL_SHELLS.length, 4)
})

test("old detail paths are sent to the fixed shell pages; anything else is a real 404", () => {
  assert.equal(legacyDetailTarget("/app/inspections/INS-2026-0148"), "/app/inspections/view?id=INS-2026-0148")
  assert.equal(legacyDetailTarget("/app/inspections/INS-2026-0148/"), "/app/inspections/view?id=INS-2026-0148")
  assert.equal(legacyDetailTarget("/app/inspections/INS-1/run"), "/app/inspections/run?id=INS-1")
  assert.equal(legacyDetailTarget("/app/reviews/INS-1"), "/app/reviews/view?id=INS-1")
  assert.equal(legacyDetailTarget("/app/actions/A%201"), "/app/actions/view?id=A%201")
  for (const bad of ["/app/inspections/view", "/app/inspections/run", "/app/inspections/..", "/app/inspections/a/b/c", "/app/reviews/INS-1/run", "/app/people/x", "/other", "/app/inspections/%E0%A4%A"]) assert.equal(legacyDetailTarget(bad), undefined, bad)
})

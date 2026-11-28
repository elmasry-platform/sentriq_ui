import test from "node:test"
import assert from "node:assert/strict"
import { DEMO_BANNER, DEMO_ENTRY_ROLES, demoEntryPath, resetDemoStorage } from "./demo-entry.ts"
import { demoRoles } from "./dashboard-service.ts"

test("demo entry: banner text, roles exist, paths stay under /app list pages", () => {
  assert.equal(DEMO_BANNER.en, "Demo Mode - Sample Data"); assert.ok(DEMO_BANNER.ar.length > 10)
  for (const r of DEMO_ENTRY_ROLES) { assert.ok(demoRoles.some((d) => d.value === r.value)); assert.match(r.path, /^\/app\/(my-work|reviews|inspections|forms)$/) }
  assert.equal(demoEntryPath("nope"), "/app/inspections")
})
function fake(init: Record<string, string>) { const m = new Map(Object.entries(init)); return { m, get length() { return m.size }, key: (i: number) => [...m.keys()][i] ?? null, removeItem: (k: string) => { m.delete(k) } } }
test("reset removes only sentriq-prefixed keys in both stores, never other keys", () => {
  const l = fake({ "sentriq.forms.repository.v2": "x", "sentriq-demo-language": "ar", other: "keep" }), s = fake({ "sentriq-demo-role": "inspector", keep2: "1" })
  resetDemoStorage(l, s); assert.deepEqual([...l.m.keys()], ["sentriq-demo-language", "other"]) // language is kept; assert.deepEqual([...s.m.keys()], ["keep2"])
})
test("demo entry makes no network call", async () => {
  const { readFileSync } = await import("node:fs")
  for (const f of ["../../components/sentriq/demo-entry.tsx", "./demo-entry.ts"]) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), "utf8"), /fetch\(|XMLHttpRequest|sendBeacon|WebSocket/)
})

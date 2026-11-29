import test from "node:test"
import assert from "node:assert/strict"
import { DEMO_BANNER, DEMO_ENTRY_ROLES, demoEntryPath, resetDemoStorage } from "./demo-entry.ts"
import { demoRoles } from "./dashboard-service.ts"

test("demo entry: banner text, roles exist, paths stay under /app list pages", () => {
  assert.equal(DEMO_BANNER.en, "Demo Mode - Sample Data"); assert.ok(DEMO_BANNER.ar.length > 10)
  for (const r of DEMO_ENTRY_ROLES) { assert.ok(demoRoles.some((d) => d.value === r.value)); assert.match(r.path, /^\/demo\/(my-work|reviews|inspections|forms)$/) }
  assert.equal(demoEntryPath("nope"), "/demo/inspections")
})
function fake(init: Record<string, string>) { const m = new Map(Object.entries(init)); return { m, get length() { return m.size }, key: (i: number) => [...m.keys()][i] ?? null, removeItem: (k: string) => { m.delete(k) } } }
test("reset removes only demo-prefixed keys (language kept); the real outbox and wipe keys survive", () => {
  const l = fake({ "sentriq-demo:sentriq.inspections.repository.v1": "x", "sentriq-demo:sentriq.inspections.outbox.v2:u1": "q", "sentriq-demo:sentriq-demo-language": "ar", "sentriq.inspections.outbox.v2:u1": "REAL", "sentriq.wipe-files-on-next-sign-in": "1", "sentriq.forms.repository.v2": "REAL", other: "keep" }), s = fake({ "sentriq-demo:x": "1", keep2: "1" })
  resetDemoStorage(l, s)
  assert.deepEqual([...l.m.keys()].sort(), ["other", "sentriq-demo:sentriq-demo-language", "sentriq.forms.repository.v2", "sentriq.inspections.outbox.v2:u1", "sentriq.wipe-files-on-next-sign-in"].sort()); assert.deepEqual([...s.m.keys()], ["keep2"])
})
test("demo entry makes no network call", async () => {
  const { readFileSync } = await import("node:fs")
  for (const f of ["../../components/sentriq/demo-entry.tsx", "./demo-entry.ts"]) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), "utf8"), /fetch\(|XMLHttpRequest|sendBeacon|WebSocket/)
})

test("F99.42: every /app page carries the sample-data banner (QA finding), in EN and AR, with a link to the real forms", async () => {
  const { readFileSync } = await import("node:fs")
  const { APP_SAMPLE_BANNER } = await import("./demo-entry.ts")
  assert.match(readFileSync(new URL("../../app/app/layout.tsx", import.meta.url), "utf8"), /<DemoBanner variant="app"/)
  assert.match(readFileSync(new URL("../../components/sentriq/demo-banner.tsx", import.meta.url), "utf8"), /\/portal\/forms/)
  assert.match(APP_SAMPLE_BANNER.en, /Sample data only/); assert.match(APP_SAMPLE_BANNER.ar, /[\u0600-\u06FF]/)
})

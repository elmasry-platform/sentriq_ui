import test from "node:test"
import assert from "node:assert/strict"
import { DEMO_PREFIX, isDemoPath, prefixed } from "./storage-ns.ts"
const mem = () => { const m = new Map<string, string>(); return { m, get length() { return m.size }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) }, clear: () => m.clear() } as unknown as Storage & { m: Map<string, string> } }
test("/demo paths are demo; /app, /demo-fixture, /demonstration and others are not", () => {
  for (const p of ["/demo", "/demo/", "/demo/inspections"]) assert.equal(isDemoPath(p), true)
  for (const p of ["/app/inspections", "/demo-fixture", "/demonstration", "/", "/portal", ""]) assert.equal(isDemoPath(p), false)
})
test("demo writes land only under the prefix and never touch real keys; reads never see real keys", () => {
  const base = mem(); base.setItem("sentriq.inspections.outbox.v2:u1", "REAL"); base.setItem("sentriq.inspections.repository.v1", "REAL")
  const demo = prefixed(base)
  assert.equal(demo.getItem("sentriq.inspections.repository.v1"), null, "demo cannot read the real key")
  demo.setItem("sentriq.inspections.repository.v1", "DEMO"); demo.setItem("sentriq.inspections.outbox.v2:u1", "DEMO")
  assert.equal(base.getItem("sentriq.inspections.repository.v1"), "REAL"); assert.equal(base.getItem("sentriq.inspections.outbox.v2:u1"), "REAL")
  assert.equal(base.getItem(DEMO_PREFIX + "sentriq.inspections.repository.v1"), "DEMO")
  assert.equal(demo.length, 2); assert.deepEqual([0, 1].map((i) => demo.key(i)).sort(), ["sentriq.inspections.outbox.v2:u1", "sentriq.inspections.repository.v1"])
  demo.removeItem("sentriq.inspections.outbox.v2:u1"); assert.equal(base.getItem("sentriq.inspections.outbox.v2:u1"), "REAL")
  demo.clear(); assert.equal(base.getItem("sentriq.inspections.repository.v1"), "REAL"); assert.equal(base.length, 2)
})
test("repositories under /demo write to prefixed keys only (real repository untouched)", async () => {
  const store = mem(); Object.assign(globalThis, { localStorage: store, location: { pathname: "/demo/inspections" } })
  const { LocalInspectionRepository } = await import("./inspections/repository.ts")
  const repo = new LocalInspectionRepository(); repo.create({ workspaceId: "ws_northstar", siteId: "site_central", templateId: "form_safety_walk", templateVersion: 3, title: "demo write", inspectorId: "u_inspector" } as never)
  const keys = [...store.m.keys()]; assert.ok(keys.length > 0); assert.ok(keys.every((k) => k.startsWith(DEMO_PREFIX)), keys.join(","))
  Object.assign(globalThis, { location: { pathname: "/app/inspections" } }); const before = keys.length
  new LocalInspectionRepository().create({ workspaceId: "ws_northstar", siteId: "site_central", templateId: "form_safety_walk", templateVersion: 3, title: "real write", inspectorId: "u_inspector" } as never)
  assert.ok([...store.m.keys()].some((k) => !k.startsWith(DEMO_PREFIX))); assert.equal([...store.m.keys()].filter((k) => k.startsWith(DEMO_PREFIX)).length, before)
})
test("no external font host anywhere: fonts are self-hosted, CSP does not allow Google font hosts", async () => {
  const { readFileSync, existsSync } = await import("node:fs")
  const css = readFileSync(new URL("../app/sentriq.css", import.meta.url), "utf8"), headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8")
  assert.doesNotMatch(css, /googleapis|gstatic/); assert.doesNotMatch(headers, /googleapis|gstatic/)
  for (const f of ["ibm-plex-sans-latin-400-normal.woff2", "ibm-plex-sans-arabic-arabic-700-normal.woff2", "OFL-LICENSE-ibm-plex.txt"]) assert.ok(existsSync(new URL("../public/fonts/" + f, import.meta.url)), f)
})
test("soft navigation: data written under /demo is not served at /app, and /app data is not served at /demo (same repository object, no cache)", async () => {
  const mk = () => { const m = new Map<string, string>(); return { m, get length() { return m.size }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() } }
  Object.assign(globalThis, { localStorage: mk(), sessionStorage: mk(), location: { pathname: "/demo/inspections" } })
  const { LocalInspectionRepository } = await import("./inspections/repository.ts")
  const repo = new LocalInspectionRepository(), base = repo.list().length
  repo.create({ workspaceId: "ws_northstar", siteId: "site_central", templateId: "form_safety_walk", templateVersion: 3, title: "DEMO-ONLY", inspectorId: "u_inspector" } as never)
  assert.equal(repo.list().length, base + 1)
  Object.assign(globalThis, { location: { pathname: "/app/inspections" } })
  assert.equal(repo.list().length, base); assert.ok(!repo.list().some((r) => r.title === "DEMO-ONLY"))
  repo.create({ workspaceId: "ws_northstar", siteId: "site_central", templateId: "form_safety_walk", templateVersion: 3, title: "REAL-ONLY", inspectorId: "u_inspector" } as never)
  Object.assign(globalThis, { location: { pathname: "/demo/inspections" } })
  assert.ok(!repo.list().some((r) => r.title === "REAL-ONLY")); assert.ok(repo.list().some((r) => r.title === "DEMO-ONLY"))
})
test("demo role, people and reviewer-count session keys live under the demo prefix and reset clears them; the shell's raw keys are untouched", async () => {
  const { appSession, resetDemoPrefix } = await import("./storage-ns.ts")
  const mk = () => { const m = new Map<string, string>(); return { m, get length() { return m.size }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() } }
  const ss = mk(), ls = mk(); Object.assign(globalThis, { sessionStorage: ss, localStorage: ls, location: { pathname: "/demo/forms" } })
  ss.setItem("sentriq-demo-role", "REAL_SHELL_ROLE")
  for (const k of ["sentriq-demo-role", "sentriq-demo-people", "sentriq-demo-reviewers"]) appSession()!.setItem(k, "x")
  assert.equal(ss.getItem("sentriq-demo-role"), "REAL_SHELL_ROLE")
  assert.equal(ss.getItem(DEMO_PREFIX + "sentriq-demo-reviewers"), "x")
  resetDemoPrefix(ls, ss)
  assert.equal(ss.getItem(DEMO_PREFIX + "sentriq-demo-role"), null); assert.equal(ss.getItem(DEMO_PREFIX + "sentriq-demo-people"), null); assert.equal(ss.getItem(DEMO_PREFIX + "sentriq-demo-reviewers"), null)
  assert.equal(ss.getItem("sentriq-demo-role"), "REAL_SHELL_ROLE")
})
test("Reset demo data keeps the one language key; /demo and /app both read sentriq-lang (unprefixed)", async () => {
  const { resetDemoPrefix, appLocal } = await import("./storage-ns.ts"); const { writeLanguage, readLanguage } = await import("./sentriq/language.ts")
  const mk = () => { const m = new Map<string, string>(); return { m, get length() { return m.size }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() } }
  const ls = mk(), ss = mk(); Object.assign(globalThis, { localStorage: ls, sessionStorage: ss, location: { pathname: "/demo/forms" } })
  writeLanguage("ar", ls, ss); appLocal()!.setItem("x", "1")
  resetDemoPrefix(ls, ss)
  assert.equal(ls.getItem("sentriq-lang"), "ar"); assert.equal(ls.getItem(DEMO_PREFIX + "x"), null)
  Object.assign(globalThis, { location: { pathname: "/app/inspections" } }); assert.equal(readLanguage(ls, ss), "ar")
  Object.assign(globalThis, { location: { pathname: "/demo" } }); assert.equal(readLanguage(ls, ss), "ar")
})

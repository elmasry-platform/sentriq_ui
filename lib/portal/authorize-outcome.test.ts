import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { authorizeOutcome } from "./api.ts"
import { COPY } from "./copy.ts"

const realFetch = globalThis.fetch
const reply = (status: number, body: unknown) => { globalThis.fetch = (async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })) as typeof fetch }
test("only allowed:true is allowed and only allowed:false is denied (mock only)", async () => {
  try {
    reply(200, { allowed: true }); assert.deepEqual(await authorizeOutcome("t", "x", "hse.inspections.read", "read"), { state: "allowed" })
    reply(200, { allowed: false }); assert.deepEqual(await authorizeOutcome("t", "x", "hse.inspections.read", "read"), { state: "denied" })
  } finally { globalThis.fetch = realFetch }
})
test("a failed call is an error, never a denial: 401, 403, 500, 504, a body without a boolean, a network error", async () => {
  try {
    for (const [st, body] of [[401, {}], [403, { code: "forbidden" }], [500, { code: "internal" }], [504, { code: "database_timeout" }]] as const) {
      reply(st, body); const r = await authorizeOutcome("t", "x", "k", "read")
      assert.equal(r.state, "error"); assert.equal(r.state === "error" && r.status, st)
    }
    reply(200, {}); assert.deepEqual(await authorizeOutcome("t", "x", "k", "read"), { state: "error", status: 200, code: "unexpected_answer" })
    reply(200, { allowed: "yes" }); assert.equal((await authorizeOutcome("t", "x", "k", "read")).state, "error")
    globalThis.fetch = (async () => { throw new TypeError("net") }) as typeof fetch
    const n = await authorizeOutcome("t", "x", "k", "read"); assert.equal(n.state, "error"); assert.equal(n.state === "error" && n.code, "request_offline")
  } finally { globalThis.fetch = realFetch }
})
test("the matrix has no silent catch-to-false and shows a could-not-check state with retry (source check)", () => {
  const src = readFileSync(new URL("../../components/portal/capabilities.tsx", import.meta.url), "utf8")
  assert.ok(!/\.catch\(\(\) => false\)/.test(src)); assert.match(src, /authorizeOutcome/); assert.match(src, /caps\.couldNotCheck/); assert.match(src, /caps\.matrix\.someFailed/); assert.match(src, /role="alert"/); assert.match(src, /<span>\{t\("caps\.matrix\.someFailed", \{ count: failed \}\)\}<\/span>/); assert.ok(src.includes('<button type="button" className="button-outline" onClick={() => { setResults(null); setTick((v) => v + 1) }}>{t("generic.retry")}</button>'))
})
test("no assigned-only claim is derived in the matrix (source check)", () => {
  const src = readFileSync(new URL("../../components/portal/capabilities.tsx", import.meta.url), "utf8")
  assert.ok(!/assigned/i.test(src))
})
test("new My Access texts exist in EN and AR", () => {
  for (const k of ["caps.couldNotCheck", "caps.matrix.someFailed"]) {
    assert.ok((COPY.en as Record<string, string>)[k]?.length > 0, `en ${k}`); assert.ok((COPY.ar as Record<string, string>)[k]?.length > 0, `ar ${k}`)
  }
})
test("someFailed carries {count} in EN and AR and t() fills it (source check, i18n.tsx cannot load in the node runner)", () => {
  assert.ok((COPY.en as Record<string, string>)["caps.matrix.someFailed"].includes("{count}")); assert.ok((COPY.ar as Record<string, string>)["caps.matrix.someFailed"].includes("{count}"))
  const src = readFileSync(new URL("./i18n.tsx", import.meta.url), "utf8")
  assert.match(src, /for \(const \[k, v\] of Object\.entries\(vars\)\) s = s\.replaceAll\(`\{\$\{k\}\}`, String\(v\)\)/)
  // same replace as t(): the placeholder is gone and the number is in
  const fill = (s0: string, vars: Record<string, number>) => { let s = s0; for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v)); return s }
  for (const lang of ["en", "ar"] as const) { const out = fill((COPY[lang] as Record<string, string>)["caps.matrix.someFailed"], { count: 3 }); assert.ok(out.includes("3") && !out.includes("{count}")) }
})

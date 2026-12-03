import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { assignedOnlyState, authorizeOutcome } from "./api.ts"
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
  assert.ok(!/\.catch\(\(\) => false\)/.test(src)); assert.match(src, /authorizeOutcome/); assert.match(src, /caps\.couldNotCheck/); assert.match(src, /caps\.matrix\.someFailed/); assert.match(src, /role="alert"/); assert.match(src, /<span>\{t\("caps\.matrix\.someFailed", \{ count: failed \}\)\}<\/span>/); assert.ok(src.includes('<button type="button" className="button-outline" onClick={retry}>{t("generic.retry")}</button>'))
})
test("assigned-only copy and logic only come from the database signal, gated in one block (source check)", () => {
  const src = readFileSync(new URL("../../components/portal/capabilities.tsx", import.meta.url), "utf8")
  // every "assigned" word in the matrix file is assignedOnly state, or a caps.assignedOnly.* key
  const words = src.match(/\w*assigned\w*/gi) ?? []
  for (const w of words) assert.ok(/assignedOnly|AssignedOnly|setAssigned|^assigned$|assignedUnknown/i.test(w) || w === "assigned", `unexpected word ${w}`)
  assert.match(src, /const assignedOnly = assigned === "yes" && failed === 0 && anyDenied/)
  assert.ok(!/mine=true|rowCount|\.length === 0 \? .*assigned/i.test(src))
  assert.equal((src.match(/caps\.assignedOnly\.title/g) ?? []).length, 1)
})
test("individual results keep their real meaning: denied stays Not allowed, assigned-only is a separate banner (source check)", () => {
  const src = readFileSync(new URL("../../components/portal/capabilities.tsx", import.meta.url), "utf8")
  // site-scope change (3 Dec): "Not allowed" now reads as "Not allowed on any of your N site(s)" and only when every site answered allowed:false
  assert.match(src, /<span className="ux-badge ux-badge-returned"><XCircle size=\{13\} \/> \{t\("caps\.deniedAllSites", \{ count: sc\.total \}\)\}<\/span>/)
  assert.ok(!/caps\.assignedOnly\.badge/.test(src))
  assert.match(src, /caps\.matrix\.scopeNote/)
  // the banner never claims visibility of assigned inspections (owner 1 Dec, Not Proven on TEST)
  for (const lang of ["en", "ar"] as const) {
    const c = COPY[lang] as Record<string, string>
    assert.ok(!/you see|ترى الفحوصات/i.test(c["caps.assignedOnly.body"]) && !/you see|ترى الفحوصات/i.test(c["caps.assignedOnly.title"]))
  }
  assert.equal((COPY.en as Record<string, string>)["caps.assignedOnly.title"], "Limited HSE access")
  assert.equal((COPY.en as Record<string, string>)["caps.assignedOnly.body"], "You don't have company-wide HSE permissions. Inspection visibility is evaluated separately based on assignments and access rules.")
  assert.equal((COPY.ar as Record<string, string>)["caps.assignedOnly.title"], "وصول HSE محدود")
  assert.equal((COPY.ar as Record<string, string>)["caps.assignedOnly.body"], "لا تملك صلاحيات HSE على مستوى الشركة. ويُحدد ظهور كل فحص بشكل منفصل وفق التعيينات وقواعد الوصول.")
})
test("an rpc failure never shows a banner claim or a Denied result (source check)", () => {
  const src = readFileSync(new URL("../../components/portal/capabilities.tsx", import.meta.url), "utf8")
  assert.match(src, /const assignedUnknown = assigned === "unknown" && failed === 0 && anyDenied/)
  assert.match(src, /assignedOnly = assigned === "yes"/)
  assert.ok(!/assigned === "unknown"[^\n]*caps\.denied/.test(src))
})
test("assignedOnlyState: only an exact true is yes; false is no; any failure or odd answer is unknown, never no", async () => {
  const realFetch = globalThis.fetch
  const answer = (status: number, body: unknown) => { globalThis.fetch = (async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })) as typeof fetch }
  try {
    answer(200, true); assert.equal(await assignedOnlyState("t", "tenant"), "yes")
    answer(200, false); assert.equal(await assignedOnlyState("t", "tenant"), "no")
    answer(200, "true"); assert.equal(await assignedOnlyState("t", "tenant"), "unknown")
    answer(200, [true]); assert.equal(await assignedOnlyState("t", "tenant"), "unknown")
    answer(404, { code: "not_found" }); assert.equal(await assignedOnlyState("t", "tenant"), "unknown")
    answer(500, { message: "x" }); assert.equal(await assignedOnlyState("t", "tenant"), "unknown")
    globalThis.fetch = (async () => { throw new Error("net") }) as typeof fetch; assert.equal(await assignedOnlyState("t", "tenant"), "unknown")
  } finally { globalThis.fetch = realFetch }
})
test("assignedOnlyState sends one POST with the rpc shape and body p_tenant_id", async () => {
  const realFetch = globalThis.fetch; const calls: { url: string; init: RequestInit }[] = []
  globalThis.fetch = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response("true", { status: 200, headers: { "content-type": "application/json" } }) }) as typeof fetch
  try {
    await assignedOnlyState("tok", "tenant-1")
    assert.equal(calls.length, 1); assert.match(calls[0].url, /\/rest\/v1\/rpc\/is_assigned_only_inspection_reader$/)
    assert.equal(calls[0].init.method, "POST"); assert.equal(calls[0].init.body, JSON.stringify({ p_tenant_id: "tenant-1" }))
    const h = calls[0].init.headers as Record<string, string>; assert.equal(h["Content-Profile"], "api"); assert.equal(h["Accept-Profile"], "api"); assert.equal(h.authorization, "Bearer tok")
  } finally { globalThis.fetch = realFetch }
})
test("retry keeps the panel mounted and moves focus to its heading (source check)", () => {
  const src = readFileSync(new URL("../../components/portal/capabilities.tsx", import.meta.url), "utf8")
  assert.match(src, /summaryRef\.current\?\.focus\(\)/); assert.match(src, /<summary ref=\{summaryRef\} tabIndex=\{-1\}>/)
  assert.match(src, /const retry = \(\) => \{ setReloading\(true\); setAssigned\(null\); summaryRef/)
})
test("the EN/AR switch is visible on phones in the portal shell only (css source check)", () => {
  const css = readFileSync(new URL("../../app/sentriq-polish.css", import.meta.url), "utf8")
  assert.match(css, /\.platform-topbar-actions > \.language-button \{ display: inline-flex; \}/)
  assert.match(css, /@media \(max-width: 720px\) \{ \.platform-topbar-actions > \.language-button \{ min-width: 44px; min-height: 44px;/)
  assert.ok(css.indexOf(".platform-topbar-actions > .language-button") > css.indexOf(".topbar-actions > .language-button, "), "must come after the hiding rule")
  const shell = readFileSync(new URL("../../components/platform/shell.tsx", import.meta.url), "utf8")
  assert.match(shell, /className="topbar-actions platform-topbar-actions"/); assert.match(shell, /onLangChange\(rtl \? "en" : "ar"\)/)
})
test("new My Access texts exist in EN and AR", () => {
  for (const k of ["caps.couldNotCheck", "caps.matrix.someFailed", "caps.matrix.scopeNote", "caps.assignedOnly.title", "caps.assignedOnly.body", "caps.assignedOnly.unknown"]) {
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

test("F3: the fold summary draws its focus ring inside the clipped panel (source check; the real ring was checked in a browser)", () => {
  const css = readFileSync(new URL("../../app/sentriq-polish.css", import.meta.url), "utf8")
  assert.match(css, /\.platform-fold > summary:focus-visible \{ outline-offset: -2px; \}/)
  assert.match(css, /\.platform-fold > summary \{ padding-inline: 8px; \}/)
})

import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { authorizeOutcome, type AuthorizeOutcome } from "./api.ts"
import { summarizeScope } from "./site-scope.ts"
import { COPY } from "./copy.ts"

const A: AuthorizeOutcome = { state: "allowed" }, D: AuthorizeOutcome = { state: "denied" }, E: AuthorizeOutcome = { state: "error", status: 500, code: "x" }
const S1 = "11111111-1111-4111-8111-111111111111", S2 = "22222222-2222-4222-8222-222222222222", S3 = "33333333-3333-4333-8333-333333333333"

test("allowed on all sites", () => assert.deepEqual(summarizeScope({ [S1]: A, [S2]: A, [S3]: A }), { kind: "all", total: 3 }))
test("allowed on some sites: lists allowed, denied, failed apart", () => {
  assert.deepEqual(summarizeScope({ [S1]: A, [S2]: D, [S3]: E }), { kind: "some", allowed: [S1], denied: [S2], failed: [S3] })
})
test("denied on every site is none; a failed call is never counted as denied", () => {
  assert.deepEqual(summarizeScope({ [S1]: D, [S2]: D }), { kind: "none", total: 2 })
  assert.deepEqual(summarizeScope({ [S1]: E, [S2]: E }), { kind: "error", total: 2 })
  assert.deepEqual(summarizeScope({ [S1]: D, [S2]: E }), { kind: "some", allowed: [], denied: [S1], failed: [S2] })
})
test("no site given: a siteless allowed:false is needsSite, not Not allowed; siteless error stays error", () => {
  assert.deepEqual(summarizeScope({}, D), { kind: "needsSite" })
  assert.deepEqual(summarizeScope(null), { kind: "needsSite" })
  assert.deepEqual(summarizeScope({}, A), { kind: "all", total: 0 })
  assert.deepEqual(summarizeScope({}, E), { kind: "error", total: 0 })
})
test("request shape (mock only): siteId is in the body only when given; tenantId, permissionKey, action unchanged", async () => {
  const real = globalThis.fetch; const bodies: unknown[] = []
  globalThis.fetch = (async (_u: unknown, init: RequestInit) => { bodies.push(JSON.parse(String(init.body))); return new Response(JSON.stringify({ allowed: true }), { status: 200 }) }) as typeof fetch
  try {
    await authorizeOutcome("t", "ten", "hse.forms.read", "read")
    await authorizeOutcome("t", "ten", "hse.forms.read", "read", S1)
  } finally { globalThis.fetch = real }
  assert.deepEqual(bodies, [{ tenantId: "ten", permissionKey: "hse.forms.read", action: "read" }, { tenantId: "ten", permissionKey: "hse.forms.read", action: "read", siteId: S1 }])
})
test("screen makes one call per permission per listed site, and no siteless call when sites are listed (source check)", () => {
  const src = readFileSync(new URL("../../components/portal/capabilities.tsx", import.meta.url), "utf8")
  assert.match(src, /sites\.length === 0\) return/)
  assert.match(src, /authorizeOutcome\(accessToken, tenantId, p\.key, p\.action, sid\)/)
})
test("EN and AR have every site-scope key", () => {
  for (const k of ["caps.matrix.scopeNoteSites", "caps.allowedAllSites", "caps.deniedAllSites", "caps.allowedSomeSites", "caps.needsSite", "caps.sitesAllowed", "caps.sitesDenied", "caps.sitesFailed"]) {
    assert.ok((COPY as any).en[k], `en ${k}`); assert.ok((COPY as any).ar[k], `ar ${k}`)
  }
})
test("one capabilities read per screen: provider reads it, card and matrix use it (source check)", () => {
  const src = readFileSync(new URL("../../components/portal/capabilities.tsx", import.meta.url), "utf8")
  assert.equal((src.match(/getCapabilities\(/g) ?? []).length, 1)
  for (const f of ["../../app/portal/employee/page.tsx", "../../app/portal/admin/page.tsx"]) {
    const page = readFileSync(new URL(f, import.meta.url), "utf8")
    assert.match(page, /<CapabilitiesProvider/); assert.equal((page.match(/<CapabilitiesCard/g) ?? []).length, 1)
  }
})
test("site names (mock only): exactly one request, v_sites, tenant filter AND id=in.(listed uuids), user token; failure or odd rows give no names", async () => {
  const { loadSiteNames } = await import("./api.ts")
  const real = globalThis.fetch; const calls: { url: string; auth: string | null }[] = []
  const reply = (status: number, body: unknown) => { globalThis.fetch = (async (u: unknown, init: RequestInit) => { calls.push({ url: String(u), auth: (init.headers as Record<string, string>).authorization }); return new Response(JSON.stringify(body), { status }) }) as typeof fetch }
  try {
    reply(200, [{ id: S1, name: " North plant " }, { id: S2, name: null }, { id: S3 }, { name: "x" }, { id: "99999999-9999-4999-8999-999999999999", name: "Not listed" }])
    assert.deepEqual(await loadSiteNames("tok", "ten-1", [S1, S2, S3, S1, "not-a-uuid", "1);drop"]), { [S1]: "North plant" })
    assert.equal(calls.length, 1)
    const u = new URL(calls[0].url, "http://test.invalid")
    assert.equal(u.pathname, "/rest/v1/v_sites")
    assert.equal(u.searchParams.get("workspaceId"), "eq.ten-1")
    assert.equal(u.searchParams.get("id"), `in.(${S1},${S2},${S3})`)
    assert.equal(u.searchParams.get("select"), "id,name")
    assert.equal([...u.searchParams.keys()].length, 3)
    assert.equal(calls[0].auth, "Bearer tok")
    reply(403, { code: "forbidden" }); assert.deepEqual(await loadSiteNames("tok", "ten-1", [S1]), {})
    reply(200, { not: "an array" }); assert.deepEqual(await loadSiteNames("tok", "ten-1", [S1]), {})
    globalThis.fetch = (async () => { throw new TypeError("net") }) as typeof fetch; assert.deepEqual(await loadSiteNames("tok", "ten-1", [S1]), {})
    const n = calls.length; reply(200, []); assert.deepEqual(await loadSiteNames("tok", "ten-1", []), {}); assert.deepEqual(await loadSiteNames("tok", "ten-1", ["x"]), {}); assert.equal(calls.length, n, "no request without valid ids")
  } finally { globalThis.fetch = real }
})
test("matrix reads names once per load, only with listed sites, falls back to short id (source check)", () => {
  const src = readFileSync(new URL("../../components/portal/capabilities.tsx", import.meta.url), "utf8")
  assert.equal((src.match(/loadSiteNames\(/g) ?? []).length, 1); assert.match(src, /if \(sites\.length > 0\) loadSiteNames\(accessToken, tenantId, sites\)/); assert.match(src, /setNames\(\{\}\)/); assert.match(src, /names\[id\] \?\? shortId\(id\)/)
})

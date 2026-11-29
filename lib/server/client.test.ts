import test from "node:test"
import assert from "node:assert/strict"
import { createBackendClient, type ClientFetch } from "./client.ts"

type Step = { status: number; body?: unknown; headers?: Record<string, string> } | "throw"
function mk(steps: Step[], token: string | null = "tok") {
  const calls: { url: string; init: Parameters<ClientFetch>[1] }[] = [], sleeps: number[] = []
  const fetchImpl: ClientFetch = async (url, init) => {
    calls.push({ url, init }); const s = steps.shift()!
    if (s === "throw") throw new Error("network")
    return { status: s.status, headers: { get: (n) => s.headers?.[n.toLowerCase()] ?? null }, text: async () => (s.body === undefined ? "" : JSON.stringify(s.body)) }
  }
  return { client: createBackendClient({ baseUrl: "https://be.test/", getToken: () => token, fetchImpl, sleep: async (ms) => { sleeps.push(ms) } }), calls, sleeps }
}

test("sends the bearer token, JSON, no cookies; health sends no token", async () => {
  const m = mk([{ status: 200, body: [] }, { status: 200, body: { ok: true } }])
  const r = await m.client.listInspections({ status: "draft", empty: "" })
  assert.equal(r.ok, true)
  assert.equal(m.calls[0].url, "https://be.test/v1/inspections?status=draft")
  assert.equal(m.calls[0].init.headers.authorization, "Bearer tok")
  await m.client.health()
  assert.equal(m.calls[1].init.headers.authorization, undefined)
})
test("no token: stops as auth, makes no call", async () => {
  const m = mk([], null); const r = await m.client.getInspection("a")
  assert.deepEqual(r, { ok: false, kind: "auth", status: 401, code: "http_401", retryAfterMs: 0 }); assert.equal(m.calls.length, 0)
})
test("401 has no code: key on the status", async () => {
  const m = mk([{ status: 401, body: { statusCode: 401, message: "invalid_or_expired_token" } }]); const r = await m.client.getInspection("a")
  assert.ok(!r.ok && r.kind === "auth" && r.code === "http_401")
})
test("409 is rejected with its code and never retried", async () => {
  const m = mk([{ status: 409, body: { statusCode: 409, code: "inspection_revision_conflict" } }]); const r = await m.client.review("i", { expectedRevision: 1, decision: "approve" })
  assert.ok(!r.ok && r.kind === "rejected" && r.code === "inspection_revision_conflict"); assert.equal(m.calls.length, 1)
})
test("503 busy_retry waits Retry-After and tries ONCE more; second answer is returned", async () => {
  const m = mk([{ status: 503, body: { code: "busy_retry" }, headers: { "retry-after": "1" } }, { status: 200, body: [] }]); const r = await m.client.listInspections()
  assert.equal(r.ok, true); assert.deepEqual(m.sleeps, [1000]); assert.equal(m.calls.length, 2)
  const n = mk([{ status: 503, body: { code: "busy_retry" } }, { status: 503, body: { code: "busy_retry" } }]); const r2 = await n.client.listInspections()
  assert.ok(!r2.ok && r2.kind === "retry_later"); assert.equal(n.calls.length, 2)
})
test("429 is retry_later (never auto-retried); sync_log_cap_reached keeps its code and 60 s", async () => {
  const m = mk([{ status: 429, body: { code: "sync_log_cap_reached" }, headers: { "retry-after": "60" } }]); const r = await m.client.sync({ tenantId: "t", ops: [] })
  assert.ok(!r.ok && r.kind === "retry_later" && r.code === "sync_log_cap_reached" && r.retryAfterMs === 60000 && m.calls.length === 1)
  const n = mk([{ status: 429 }]); const r2 = await n.client.listInspections(); assert.ok(!r2.ok && r2.code === "rate_limited")
})
test("413 payload_too_large, 422 evidence code, 502 database_error", async () => {
  assert.ok(await (async () => { const r = await mk([{ status: 413, body: { code: "payload_too_large" } }]).client.sync({ tenantId: "t", ops: [] }); return !r.ok && r.kind === "rejected" && r.code === "payload_too_large" })())
  assert.ok(await (async () => { const r = await mk([{ status: 422, body: { code: "evidence_inspection_full" } }]).client.discardEvidence("e", { tenantId: "t" }); return !r.ok && r.code === "evidence_inspection_full" })())
  assert.ok(await (async () => { const r = await mk([{ status: 502, body: { statusCode: 502 } }]).client.getInspection("a"); return !r.ok && r.kind === "server" && r.code === "database_error" })())
})
test("network failure is offline (stay queued), not a rejection", async () => {
  const r = await mk(["throw"]).client.listInspections(); assert.ok(!r.ok && r.kind === "offline" && r.status === 0)
})
test("204 with no body is success; ids are URL-encoded", async () => {
  const m = mk([{ status: 204 }]); const r = await m.client.discardEvidence("a/b", { tenantId: "t" })
  assert.ok(r.ok && r.status === 204); assert.equal(m.calls[0].url, "https://be.test/v1/evidence/a%2Fb/discard")
})

test("forms wrappers use the doc's verbs and paths", async () => {
  const m = mk(Array.from({ length: 6 }, () => ({ status: 200, body: {} })))
  await m.client.createForm({ tenantId: "t", title: { en: "x" }, category: "c", definition: {} })
  await m.client.saveForm("f1", { title: { en: "x" }, category: "c", definition: {}, expectedRevision: 2 })
  await m.client.approveForm("f1", { expectedRevision: 3 })
  await m.client.setFormStatus("f1", { expectedRevision: 4, status: "retired" })
  await m.client.getFormVersion("f1", 2)
  await m.client.reviewQueue({ limit: "5" })
  assert.deepEqual(m.calls.map((c) => `${c.init.method} ${c.url.replace("https://be.test", "")}`), ["POST /v1/forms", "PUT /v1/forms/f1", "POST /v1/forms/f1/approve", "POST /v1/forms/f1/status", "GET /v1/forms/f1/versions/2", "GET /v1/inspections/review-queue?limit=5"])
  assert.equal(JSON.parse(m.calls[1].init.body!).expectedRevision, 2)
})

import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createBackendClient, type ClientFetch } from "../server/client.ts"
import { loadMyWork, keepMyWorkStatus } from "./my-work-load.ts"
import { buildMyWork } from "./my-work.ts"

// Mock pages only. The Backend keyset branch is not deployed.
type Step = { status: number; body?: unknown; headers?: Record<string, string> }
function mk(page: (n: number, url: string) => Step) {
  const calls: string[] = []
  const fetchImpl: ClientFetch = async (url) => { const s = page(calls.length + 1, url); calls.push(url); return { status: s.status, headers: { get: (n) => s.headers?.[n.toLowerCase()] ?? null }, text: async () => (s.body === undefined ? "" : JSON.stringify(s.body)) } }
  return { client: createBackendClient({ baseUrl: "https://be.test", getToken: () => "tok", fetchImpl, sleep: async () => {} }), calls }
}
const view = (id: string | null, status = "draft", inspectorId: string | null = null) => ({ id, workspaceId: "w", siteId: "s", templateId: "t", templateVersion: 1, title: "Walk " + id, inspectorId, status, revision: 1, createdAt: "2026-11-01T10:00:00Z", updatedAt: "2026-11-20T10:00:00Z" })

test("40 pages deep: no duplicates, each cursor used once, stops only when the header is absent", async () => {
  const m = mk((n) => ({ status: 200, body: [view(`p${n}-a`), view(`p${n}-b`)], headers: (n < 40 ? { "x-next-cursor": `c${n}` } : {}) as Record<string, string> }))
  const r = await loadMyWork(m.client, "t1", "Site")
  assert.equal(r.phase, "done"); assert.equal(r.pages, 40); assert.equal(m.calls.length, 40)
  assert.equal(r.rows.length, 80); assert.equal(new Set(r.rows.map((x) => x.id)).size, 80)
  const cursors = m.calls.map((u) => new URL(u).searchParams.get("cursor")).filter(Boolean)
  assert.equal(cursors.length, 39); assert.equal(new Set(cursors).size, 39)
  assert.ok(m.calls.every((u) => { const p = new URL(u).searchParams; return p.get("tenantId") === "t1" && p.get("mine") === "true" && p.get("limit") === "50" && !p.has("status") && !p.has("siteId") && !p.has("offset") && [...p.keys()].every((k) => ["tenantId", "mine", "limit", "cursor"].includes(k)) }))
})
test("an empty page that carries a cursor continues; progress is cumulative", async () => {
  const m = mk((n) => n === 1 ? { status: 200, body: [view("a")], headers: { "x-next-cursor": "c1" } } : n === 2 ? { status: 200, body: [], headers: { "x-next-cursor": "c2" } } : { status: 200, body: [view("b")] })
  const seen: number[] = []
  const r = await loadMyWork(m.client, "t1", "Site", (rows) => seen.push(rows.length))
  assert.equal(r.phase, "done"); assert.deepEqual(r.rows.map((x) => x.id), ["a", "b"]); assert.deepEqual(seen, [1, 1, 2])
})
test("an error on page N keeps pages 1..N-1, reports the failure and is NOT an empty list", async () => {
  const m = mk((n) => n < 7 ? { status: 200, body: [view(`p${n}`)], headers: { "x-next-cursor": `c${n}` } } : { status: 500, body: { code: "database_error" } })
  const r = await loadMyWork(m.client, "t1", "Site")
  assert.equal(r.phase, "error"); assert.equal(r.pages, 6); assert.deepEqual(r.rows.map((x) => x.id), ["p1", "p2", "p3", "p4", "p5", "p6"])
  assert.ok(r.failure && r.failure.ok === false)
  const first = mk(() => ({ status: 500, body: { code: "database_error" } }))
  const none = await loadMyWork(first.client, "t1", "Site")
  assert.equal(none.phase, "error"); assert.equal(none.rows.length, 0); assert.ok(none.failure)
})
test("a row with id null is never a record; a null inspectorId row is shown (server filter is trusted)", async () => {
  const m = mk(() => ({ status: 200, body: [view(null), view("x", "draft", null), view("y", "returned", "someone-else")] }))
  const r = await loadMyWork(m.client, "t1", "Site")
  assert.deepEqual(r.rows.map((x) => x.id), ["x", "y"])
  assert.deepEqual(buildMyWork(r.rows, new Date(2026, 10, 28), false).flatMap((g) => g.items.map((i) => i.id)).sort(), ["x", "y"])
})
test("the screen shows the loading line, a partial-list warning with retry, and hides the empty text on a full failure (source check)", () => {
  const src = readFileSync(new URL("../../components/portal/my-work-real.tsx", import.meta.url), "utf8")
  assert.match(src, /t\.loading\.replace/); assert.match(src, /t\.loadFailed\.replace/); assert.match(src, /t\.retry/); assert.match(src, /setTick/)
  assert.match(src, /!\(load\?\.phase === "error" && rows\.length === 0\)/)
  const words = readFileSync(new URL("../sentriq/my-work-i18n.ts", import.meta.url), "utf8")
  assert.equal((words.match(/loadFailed:/g) ?? []).length, 2); assert.ok(!/inspectorId/.test(readFileSync(new URL("./my-work.ts", import.meta.url), "utf8").split("buildMyWork")[1].split("return order")[0]))
})
test("the request has no status param; statuses are filtered on the client after paging", async () => {
  const m = mk((n) => n === 1 ? { status: 200, body: [view("d", "draft"), view("ap", "approved"), view("r", "returned")], headers: { "x-next-cursor": "c1" } } : { status: 200, body: [view("c", "cancelled"), view("s", "submitted"), view("q", "in_review"), view("x", "rejected")] })
  const r = await loadMyWork(m.client, "t1", "Site")
  assert.equal(r.phase, "done"); assert.deepEqual(r.rows.map((x) => x.id), ["d", "r", "s", "q"])
  assert.ok(m.calls.every((u) => !new URL(u).searchParams.has("status")))
  assert.equal(new URL(m.calls[0]).search, "?tenantId=t1&mine=true&limit=50")
  assert.equal(new URL(m.calls[1]).search, "?tenantId=t1&mine=true&limit=50&cursor=c1")
  assert.deepEqual(["draft", "returned", "submitted", "in_review", "approved", "cancelled"].map((s) => keepMyWorkStatus({ status: s })), [true, true, true, true, false, false])
})
test("filtered-out rows do not count as loaded in progress", async () => {
  const m = mk(() => ({ status: 200, body: [view("ap", "approved"), view("d", "draft")] }))
  const seen: number[] = []; await loadMyWork(m.client, "t1", "Site", (rows) => seen.push(rows.length))
  assert.deepEqual(seen, [1])
})
test("a 502 mid-walk (cursor kind flipped) keeps the loaded pages, is an error (never an empty list) and is not retried by the loop", async () => {
  const m = mk((n) => n < 3 ? { status: 200, body: [view(`p${n}`)], headers: { "x-next-cursor": `c${n}` } } : { status: 502, body: { code: "cursor_kind_changed" } })
  const r = await loadMyWork(m.client, "t1", "Site")
  assert.equal(r.phase, "error"); assert.deepEqual(r.rows.map((x) => x.id), ["p1", "p2"]); assert.equal(r.pages, 2)
  assert.ok(r.failure && r.failure.ok === false && r.failure.status === 502 && r.failure.kind === "server")
  assert.equal(m.calls.length, 3)
  // the screen: partial rows + "not the full list" + Try again (source check), and Try again starts from page 1 without a cursor
  const src = readFileSync(new URL("../../components/portal/my-work-real.tsx", import.meta.url), "utf8")
  assert.match(src, /load\?\.phase === "error"/); assert.match(src, /setLoad\(null\); setRows\(\[\]\)/)
  const again = mk(() => ({ status: 200, body: [view("a")] })); await loadMyWork(again.client, "t1", "Site")
  assert.ok(!new URL(again.calls[0]).searchParams.has("cursor"))
})
test("unknown site: no placeholder word, the card hides the label; the page title is not repeated as a section title", async () => {
  const m = mk(() => ({ status: 200, body: [view("a", "draft")] }))
  const r = await loadMyWork(m.client, "t1", "")
  assert.equal(r.rows[0].siteName, "")
  const card = readFileSync(new URL("../../components/sentriq/my-work-inspections.tsx", import.meta.url), "utf8")
  assert.match(card, /\{item\.siteName && <span>\{item\.siteName\}<\/span>\}/)
  assert.match(card, /!hideHeading && <h2>/)
  const real = readFileSync(new URL("../../components/portal/my-work-real.tsx", import.meta.url), "utf8")
  assert.match(real, /hideHeading/); assert.doesNotMatch(real, /myWorkWords\[langRef\.current\]\.site/)
})
test("temporary title fallback: only objects keyed by language codes with text values; everything else unchanged", async () => {
  const { plainTitle } = await import("./my-work.ts")
  assert.equal(plainTitle('{"en": "QA proof 2 inspection I2"}', "en"), "QA proof 2 inspection I2")
  assert.equal(plainTitle('{"en":"A","ar":"ب"}', "ar"), "ب")
  assert.equal(plainTitle('{"ar":"ب"}', "en"), "ب")
  for (const keep of ['{"a":"b"}', '{"title":"x"}', '{"en":1}', '{"en":""}', '{"en":"A","x":"B"}', "{}", "[]", "{broken", "Walk {north}", '{"en":{"x":"y"}}']) assert.equal(plainTitle(keep, "en"), keep, keep)
})
test("language switch after load: state keeps the raw title and the shown title follows the current language", async () => {
  const { resolveMyWorkTitles } = await import("./my-work.ts")
  const m = mk(() => ({ status: 200, body: [{ ...view("a", "submitted"), title: '{"en":"Plain EN","ar":"عنوان"}' }, { ...view("b", "draft"), title: "Plain text" }] }))
  const r = await loadMyWork(m.client, "t1", "")
  assert.equal(r.rows[0].templateTitle, '{"en":"Plain EN","ar":"عنوان"}')
  assert.deepEqual(resolveMyWorkTitles(r.rows, "en").map((x) => x.templateTitle), ["Plain EN", "Plain text"])
  assert.deepEqual(resolveMyWorkTitles(r.rows, "ar").map((x) => x.templateTitle), ["عنوان", "Plain text"])
  assert.deepEqual(resolveMyWorkTitles(r.rows, "en").map((x) => x.templateTitle), ["Plain EN", "Plain text"])
  assert.equal(r.rows[0].templateTitle, '{"en":"Plain EN","ar":"عنوان"}')
  const real = readFileSync(new URL("../../components/portal/my-work-real.tsx", import.meta.url), "utf8")
  assert.match(real, /useMemo\(\(\) => resolveMyWorkTitles\(rows, lang\), \[rows, lang\]\)/); assert.doesNotMatch(real, /langRef\.current\)\.then/)
})

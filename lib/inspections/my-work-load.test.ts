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
// ---- Review tasks (review-queue assignedToMe) and list error text. Mock pages only.
const rq = (id: string, status = "submitted", extra: Record<string, unknown> = {}) => ({ id, workspaceId: "w", siteId: "s", templateId: "t", templateTitle: { en: "x" }, title: "Review " + id, status, currentStage: "supervisor", inspectorMembershipId: "m", revision: 1, submittedAt: "2026-11-20T10:00:00Z", waitingHours: 5, assignedToMe: true, ...extra })
test("review tasks: walk review-queue until the header is missing; only assignedToMe, tenantId, limit, cursor are sent; own work is a separate call", async () => {
  const { loadReviewTasks } = await import("./my-work-load.ts")
  const m = mk((n) => n < 3 ? { status: 200, body: [rq(`a${n}`), rq(`b${n}`, "in_review")], headers: { "x-next-cursor": `c${n}` } } : n === 3 ? { status: 200, body: [], headers: { "x-next-cursor": "c3" } } : { status: 200, body: [rq("z"), rq("approved-one", "approved")] })
  const r = await loadReviewTasks(m.client as never, "t1")
  assert.equal(r.phase, "done"); assert.equal(r.pages, 4); assert.deepEqual(r.rows.map((x) => x.id), ["a1", "b1", "a2", "b2", "z"])
  assert.ok(m.calls.every((u) => { const x = new URL(u); return x.pathname === "/v1/inspections/review-queue" && [...x.searchParams.keys()].every((k) => ["tenantId", "assignedToMe", "limit", "cursor"].includes(k)) && x.searchParams.get("assignedToMe") === "true" && !x.searchParams.has("mine") && !x.searchParams.has("offset") }))
})
test("review tasks: an error keeps the pages read and is not an empty list; a missing client method is an error too", async () => {
  const { loadReviewTasks } = await import("./my-work-load.ts")
  const m = mk((n) => n === 1 ? { status: 200, body: [rq("a")], headers: { "x-next-cursor": "c1" } } : { status: 502, body: { code: "database_error" } })
  const r = await loadReviewTasks(m.client as never, "t1")
  assert.equal(r.phase, "error"); assert.deepEqual(r.rows.map((x) => x.id), ["a"]); assert.ok(r.failure)
  const none = await loadReviewTasks({ listAllInspections: m.client.listAllInspections } as never, "t1")
  assert.equal(none.phase, "error")
})
test("own submissions in the review queue are left out of the review-stage section (the DB refuses own decisions); own work is untouched", async () => {
  const { withoutOwn } = await import("./my-work-load.ts")
  const t = (id: string) => ({ id, title: id, status: "submitted", currentStage: null, waitingHours: 1, submittedAt: null })
  assert.deepEqual(withoutOwn([t("a"), t("mine1"), t("b")], ["mine1", "x"]).map((x) => x.id), ["a", "b"])
  assert.equal(withoutOwn([t("a")], []).length, 1)
})
test("list error text: a read timeout does not say a change may have been saved; cursor errors have their own text; EN and AR keys match", async () => {
  const { listErrorText, myWorkWords } = await import("../sentriq/my-work-i18n.ts")
  const { waitingText } = await import("../../components/portal/review-tasks.tsx").catch(() => ({ waitingText: null }))
  for (const lang of ["en", "ar"] as const) {
    assert.doesNotMatch(listErrorText({ code: "database_timeout" }, lang, "G"), /may or may not|saved|ربما|حفظ/)
    for (const c of ["invalid_cursor", "cursor_loop", "too_many_pages", "cursor_with_offset"]) assert.equal(listErrorText({ code: c }, lang, "G"), myWorkWords[lang].listCursor)
    assert.equal(listErrorText({ code: "database_error" }, lang, "G"), "G")
  }
  assert.deepEqual(Object.keys(myWorkWords.en).sort(), Object.keys(myWorkWords.ar).sort())
  for (const k of Object.keys(myWorkWords.en) as (keyof typeof myWorkWords.en)[]) assert.equal((myWorkWords.en[k].match(/\{\w+\}/g) ?? []).join(), (myWorkWords.ar[k].match(/\{\w+\}/g) ?? []).join(), k)
  void waitingText
})
test("My Work page source: review section is separate, errors there never hide own work, no nav item", () => {
  const real = readFileSync(new URL("../../components/portal/my-work-real.tsx", import.meta.url), "utf8")
  assert.match(real, /loadReviewTasks\(client, tenantId/); assert.match(real, /withoutOwn\(tasks, rows\.map/)
  assert.match(real, /rload\?\.phase === "error"/)
})
test("loading time of the whole walk is reported; the action buttons are disabled (not links to mock pages) on the real My Work and review section", async () => {
  const m = mk((n) => ({ status: 200, body: [view(`p${n}`)], headers: (n < 3 ? { "x-next-cursor": `c${n}` } : {}) as Record<string, string> }))
  const r = await loadMyWork(m.client, "t1", "")
  assert.equal(r.pages, 3); assert.equal(typeof r.elapsedMs, "number"); assert.ok((r.elapsedMs ?? -1) >= 0)
  const real = readFileSync(new URL("../../components/portal/my-work-real.tsx", import.meta.url), "utf8")
  assert.match(real, /disableActions/)
  const card = readFileSync(new URL("../../components/sentriq/my-work-inspections.tsx", import.meta.url), "utf8")
  assert.match(card, /disableActions\s*\n?\s*\? <button type="button"[^>]*disabled aria-disabled="true"/)
  const rev = readFileSync(new URL("../../components/portal/review-tasks.tsx", import.meta.url), "utf8")
  assert.match(rev, /disabled aria-disabled="true"/); assert.doesNotMatch(rev, /<Link|reviewHref/)
})
test("review stage codes have EN and AR text; an unknown code is shown as it is", async () => {
  const { stageText } = await import("../sentriq/my-work-i18n.ts")
  assert.deepEqual(["reviewer_1", "reviewer_2", "final_reviewer"].map((c) => stageText(c, "ar")), ["المراجعة الأولى", "المراجعة الثانية", "المراجعة النهائية"])
  assert.deepEqual(["reviewer_1", "reviewer_2", "final_reviewer"].map((c) => stageText(c, "en")), ["First review", "Second review", "Final review"])
  assert.equal(stageText("other_stage", "ar"), "other_stage")
})

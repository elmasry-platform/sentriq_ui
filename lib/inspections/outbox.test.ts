import test from "node:test"
import assert from "node:assert/strict"
import { createOutbox, planOps, opClientId, toServerOp, firstRejection, type BatchOp, type OpResult, pendingCount, wipeAllOutboxes, wipeOtherUsers } from "./outbox.ts"
import { LocalInspectionRepository, InspectionError } from "./repository.ts"
import { expiringNotice } from "./messages.ts"

function memoryStore() { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) }, key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size } } }
const A = { userId: "u_a", workspaceId: "ws_1" }
function setup() {
  const store = memoryStore()
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: store })
  const repository = new LocalInspectionRepository()
  const record = repository.create({ workspaceId: "ws_1", siteId: "site_central", templateId: "form_safety_walk", templateVersion: 3, title: "Walk", inspectorId: "u_a" })
  return { store, repository, record, outbox: createOutbox(A, store) }
}
const rows = (value: unknown) => [{ questionId: "q1", value }]
const input = (record: { id: string; revision: number }, value: unknown) => ({ inspectionId: record.id, expectedRevision: record.revision, answers: rows(value), findings: [] })

test("offline: submission is queued, not submitted, and the record stays out of review", () => {
  const { repository, record, outbox } = setup()
  outbox.enqueue(input(record, "yes"))
  assert.equal(outbox.flush(repository, false)[0].outcome, "offline")
  assert.equal(repository.get(record.id)?.status, "draft"); assert.equal(outbox.read().length, 1)
})
test("back online: the queue sends once and empties", () => {
  const { repository, record, outbox } = setup()
  outbox.enqueue(input(record, "yes"))
  assert.equal(outbox.flush(repository, true)[0].outcome, "submitted")
  assert.equal(repository.get(record.id)?.status, "submitted"); assert.equal(outbox.read().length, 0)
})
test("double tap or restart with the same answers reuses one entry and one client id", () => {
  const { record, outbox } = setup()
  const a = outbox.enqueue(input(record, "yes")), b = outbox.enqueue(input(record, "yes"))
  assert.equal(a.clientId, b.clientId); assert.equal(outbox.read().length, 1)
})
test("edits made while queued are kept: changed answers replace the entry and get a new client id", () => {
  const { record, outbox } = setup()
  const first = outbox.enqueue(input(record, "yes")), second = outbox.enqueue(input(record, "no"))
  assert.notEqual(first.clientId, second.clientId)
  assert.equal(outbox.read().length, 1); assert.deepEqual(outbox.entry(record.id)?.answers, rows("no"))
})
test("five forced retries with the same client id give one submission", () => {
  const { repository, record, outbox } = setup()
  const entry = outbox.enqueue(input(record, "yes"))
  const first = repository.submit(record.id, entry.answers, entry.expectedRevision, entry.findings, entry.clientId)
  for (let i = 0; i < 5; i++) { const again = repository.submit(record.id, entry.answers, entry.expectedRevision, entry.findings, entry.clientId); assert.equal(again.revision, first.revision); assert.equal(again.cycle, first.cycle) }
  assert.equal(repository.get(record.id)?.cycle, 1)
})
test("same client id with different answers is refused and nothing is overwritten", () => {
  const { repository, record, outbox } = setup()
  const entry = outbox.enqueue(input(record, "yes"))
  repository.submit(record.id, entry.answers, entry.expectedRevision, entry.findings, entry.clientId)
  assert.throws(() => repository.submit(record.id, rows("no"), entry.expectedRevision, [], entry.clientId), (e: unknown) => e instanceof InspectionError && e.code === "CLIENT_ID_PAYLOAD_MISMATCH")
  assert.deepEqual(repository.get(record.id)?.answers, rows("yes"))
})
test("server conflict keeps the unsent answers, stops retrying, and a revised payload can be sent", () => {
  const { repository, record, outbox } = setup()
  repository.saveDraft(record.id, rows("server"), record.revision)
  outbox.enqueue(input(record, "mine"))
  assert.equal(outbox.flush(repository, true)[0].outcome, "conflict")
  assert.equal(outbox.entry(record.id)?.state, "conflict"); assert.deepEqual(outbox.entry(record.id)?.answers, rows("mine"))
  assert.equal(outbox.flush(repository, true).length, 0)
  const latest = repository.get(record.id)!
  outbox.enqueue({ inspectionId: record.id, expectedRevision: latest.revision, answers: rows("mine"), findings: [] })
  assert.equal(outbox.flush(repository, true)[0].outcome, "submitted")
})
test("blocked entry keeps the answers, can be exported, and can be dismissed", () => {
  const { repository, record, outbox } = setup()
  outbox.enqueue(input(record, "mine"))
  repository.submit(record.id, rows("other device"), record.revision)
  const result = outbox.flush(repository, true)[0]
  assert.ok(["blocked", "conflict"].includes(result.outcome))
  assert.match(outbox.exportBlocked(record.id) ?? "", /mine/)
  outbox.discard(record.id); assert.equal(outbox.read().length, 0)
})
test("OF-07: a second user or another company never sees or sends the queue", () => {
  const { store, repository, record, outbox } = setup()
  outbox.enqueue(input(record, "mine"))
  const otherUser = createOutbox({ userId: "u_b", workspaceId: "ws_1" }, store)
  const otherCompany = createOutbox({ userId: "u_a", workspaceId: "ws_2" }, store)
  assert.equal(otherUser.read().length, 0); assert.equal(otherCompany.read().length, 0)
  assert.equal(otherUser.flush(repository, true).length, 0)
  assert.equal(repository.get(record.id)?.status, "draft")
})
test("OF-07: sign out wipes every queue on the device, including the old shared key", () => {
  const { store, record, outbox } = setup()
  outbox.enqueue(input(record, "mine")); createOutbox({ userId: "u_b", workspaceId: "ws_2" }, store).enqueue(input(record, "x"))
  store.setItem("sentriq.inspections.outbox.v1", "[]"); store.setItem("unrelated", "keep")
  wipeAllOutboxes(store)
  assert.equal(outbox.read().length, 0); assert.equal(store.getItem("sentriq.inspections.outbox.v1"), null); assert.equal(store.getItem("unrelated"), "keep")
})
test("an outbox needs a user and a company", () => { assert.throws(() => createOutbox({ userId: "", workspaceId: "w" }, memoryStore())) })

test("sign out warning: pendingCount counts every queue on the device, zero when empty", () => {
  const { store, record, outbox } = setup()
  assert.equal(pendingCount(store), 0)
  outbox.enqueue(input(record, "yes"))
  assert.equal(pendingCount(store), 1)
  wipeAllOutboxes(store); assert.equal(pendingCount(store), 0)
})
test("entries older than the purge age are dropped; fresh ones stay", () => {
  const { store, record, outbox } = setup()
  outbox.enqueue(input(record, "yes"))
  const key = [...store.m.keys()].find((k) => k.includes("outbox.v2"))!
  const rows = JSON.parse(store.m.get(key)!); rows[0].queuedAt = new Date(Date.now() - 15 * 86_400_000).toISOString(); rows[0].warnedAt = new Date(Date.now() - 48 * 3_600_000).toISOString(); store.m.set(key, JSON.stringify(rows))
  assert.equal(outbox.read().length, 0)
  outbox.enqueue(input(record, "no")); assert.equal(outbox.read().length, 1)
})
test("signing in as someone else removes the old user's queue, keeps your own", () => {
  const { store, record, outbox } = setup()
  outbox.enqueue(input(record, "yes"))
  const other = createOutbox({ userId: "u_b", workspaceId: "ws_1" }, store); other.enqueue(input(record, "no"))
  wipeOtherUsers("u_b", store)
  assert.equal(outbox.read().length, 0); assert.equal(other.read().length, 1)
})

test("signing in as someone else also removes their confirmed-hidden keys, keeps your own", () => {
  const { store } = setup()
  const mine = "sentriq.inspections.confirmed.v1:ws_1:u_b:INS-1", theirs = "sentriq.inspections.confirmed.v1:ws_1:u_a:INS-1"
  store.setItem(mine, '["q1"]'); store.setItem(theirs, '["q1"]')
  wipeOtherUsers("u_b", store)
  assert.equal(store.getItem(theirs), null); assert.equal(store.getItem(mine), '["q1"]')
})

test("signing in as someone else also removes their outbox notice key, keeps your own", () => {
  const { store } = setup()
  store.setItem("sentriq.inspections.outbox.notice:ws_1:u_a", "1"); store.setItem("sentriq.inspections.outbox.notice:ws_1:u_b", "1")
  wipeOtherUsers("u_b", store)
  assert.equal(store.getItem("sentriq.inspections.outbox.notice:ws_1:u_a"), null); assert.equal(store.getItem("sentriq.inspections.outbox.notice:ws_1:u_b"), "1")
})

test("purge is never silent: takePurged reports how many were removed once, then zero", () => {
  const { store, record, outbox } = setup()
  outbox.enqueue(input(record, "yes"))
  const key = [...store.m.keys()].find((k) => k.includes("outbox.v2"))!
  const rows = JSON.parse(store.m.get(key)!); rows[0].queuedAt = new Date(Date.now() - 20 * 86_400_000).toISOString(); rows[0].warnedAt = new Date(Date.now() - 48 * 3_600_000).toISOString(); store.m.set(key, JSON.stringify(rows))
  assert.equal(outbox.takePurged(), 1); assert.equal(outbox.takePurged(), 0)
  assert.equal(outbox.takePurged(), 0)
})
test("nothing purged: no message", () => { const { record, outbox } = setup(); outbox.enqueue(input(record, "yes")); assert.equal(outbox.takePurged(), 0) })

for (const code of ["revision_conflict"]) test(`server code ${code} is "needs refresh": answers kept, not dropped, not retried`, () => {
  const { repository, record, outbox } = setup()
  outbox.enqueue(input(record, "mine"))
  const failing = { submit: () => { throw Object.assign(new Error(code), { code }) } } as unknown as typeof repository
  assert.equal(outbox.flush(failing, true)[0].outcome, "conflict")
  assert.equal(outbox.entry(record.id)?.state, "conflict"); assert.deepEqual(outbox.entry(record.id)?.answers, rows("mine"))
  assert.equal(outbox.flush(failing, true).length, 0)
})

/** Fake server for the 061 amend: each applied op raises the revision by 1; after any rejection, later ops answer previous_op_rejected. */
function fakeServer(rev: number, reject?: { at: number; code: string }) {
  const seen: { kind: string; expectedRevision: number }[] = []
  return { seen, applyOps(_id: string, ops: BatchOp[]): OpResult[] {
    let current = rev, failed = false
    return ops.map((op, i) => {
      seen.push({ kind: op.kind, expectedRevision: op.expectedRevision ?? -1 })
      if (failed) return { ok: false as const, code: "previous_op_rejected" }
      if (reject && reject.at === i) { failed = true; return { ok: false as const, code: reject.code } }
      if (op.expectedRevision !== current) { failed = true; return { ok: false as const, code: "revision_conflict" } }
      current += 1; return { ok: true as const }
    })
  } }
}
test("batch: answers then submit go in ONE flush as rev, rev+1 (based on the stored revision)", () => {
  const { record, outbox } = setup()
  outbox.enqueue(input(record, "mine"))
  const server = fakeServer(record.revision)
  assert.deepEqual(planOps(outbox.entry(record.id)!).map((o) => [o.kind, o.expectedRevision]), [["answers", record.revision], ["submit", record.revision + 1]])
  assert.equal(outbox.flush(server as never, true)[0].outcome, "submitted")
  assert.deepEqual(server.seen, [{ kind: "answers", expectedRevision: record.revision }, { kind: "submit", expectedRevision: record.revision + 1 }])
  assert.equal(outbox.entry(record.id), undefined)
})
test("batch: someone wrote first -> first op revision_conflict, later op previous_op_rejected -> needs refresh, answers kept", () => {
  const { record, outbox } = setup()
  outbox.enqueue(input(record, "mine"))
  assert.equal(outbox.flush(fakeServer(record.revision + 1) as never, true)[0].outcome, "conflict")
  assert.equal(outbox.entry(record.id)?.lastError, "revision_conflict"); assert.deepEqual(outbox.entry(record.id)?.answers, rows("mine"))
})
for (const code of ["validation_failed", "site_access_lost", "assignment_revoked", "inspection_returned", "NOT_FOUND"]) test(`batch: first rejection ${code} is the reason shown, not previous_op_rejected; blocked, answers kept`, () => {
  const { record, outbox } = setup()
  outbox.enqueue(input(record, "mine"))
  const r = outbox.flush(fakeServer(record.revision, { at: 0, code }) as never, true)[0]
  assert.equal(r.outcome, "blocked"); assert.equal(r.code, code); assert.equal(outbox.entry(record.id)?.lastError, code); assert.deepEqual(outbox.entry(record.id)?.answers, rows("mine"))
})
test("firstRejection ignores previous_op_rejected when an earlier reason exists", () => {
  assert.equal(firstRejection([{ ok: false, code: "previous_op_rejected" }, { ok: false, code: "validation_failed" }]), "validation_failed")
  assert.equal(firstRejection([{ ok: true }, { ok: false, code: "previous_op_rejected" }]), "previous_op_rejected"); assert.equal(firstRejection([{ ok: true }]), undefined)
})

test("each op has its own client id, stable on retry, different per entry", () => {
  const { record, outbox } = setup()
  const e = outbox.enqueue(input(record, "mine"))
  const [a, b] = planOps(e); const [a2, b2] = planOps(e)
  assert.notEqual(a.clientId, b.clientId); assert.equal(a.clientId, a2.clientId); assert.equal(b.clientId, b2.clientId)
  assert.match(a.clientId, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.notEqual(opClientId("one", "answers"), opClientId("two", "answers"))
})
test("UI op maps to the server field names; findings and the reply are not sent (no field until DE 062)", () => {
  const { record, outbox } = setup()
  const e = outbox.enqueue({ ...input(record, "mine"), findings: [{ id: "F1", questionId: "q", title: "t", description: "", priority: "high" }], meta: { reply: "I checked again and nothing changed." } })
  const [a, b] = planOps(e).map((o) => toServerOp(o, { tenantId: "ws_1", inspectionId: record.id }))
  assert.deepEqual(Object.keys(a).sort(), ["answers", "clientOpId", "deviceNowAtSend", "expectedRevision", "inspectionId", "op", "tenantId"])
  assert.deepEqual(Object.keys(b).sort(), ["clientOpId", "confirmHiddenQuestionIds", "deviceNowAtSend", "expectedRevision", "inspectionId", "op", "tenantId"])
  assert.equal(a.op, "answers"); assert.equal(b.op, "submit"); assert.equal(b.expectedRevision, a.expectedRevision + 1); assert.deepEqual(b.confirmHiddenQuestionIds, [])
  assert.ok(!JSON.stringify([a, b]).includes("findings") && !JSON.stringify([a, b]).includes("nothing changed"))
})

test("an entry with findings or a reply is held (not sent, not removed) while the server cannot take them", () => {
  for (const extra of [{ findings: [{ id: "F1", questionId: "q", title: "t", description: "", priority: "high" as const }] }, { meta: { reply: "I checked again and nothing changed." } }]) {
    const { record, outbox } = setup()
    outbox.enqueue({ ...input(record, "mine"), ...extra })
    const server = fakeServer(record.revision)
    const r = outbox.flush(server as never, true)[0]
    assert.equal(server.seen.length, 0); assert.equal(r.outcome, "offline"); assert.equal(r.code, "waiting_for_server_support")
    const kept = outbox.entry(record.id)!; assert.equal(kept.state, "queued"); assert.equal(kept.lastError, "waiting_for_server_support"); assert.deepEqual(kept.answers, rows("mine"))
    assert.equal(outbox.flush(server as never, true)[0].outcome, "offline") // still held on the next flush
  }
})

test("offline for 3 hours with a correct clock: the device time sent is the send time, so no skew flag", async () => {
  const { skewMinutes, isSkewed } = await import("./clock.ts")
  const { repository, record, outbox } = setup()
  const entry = outbox.enqueue({ inspectionId: record.id, expectedRevision: record.revision, answers: [], findings: [] })
  const key = [...(globalThis.localStorage as unknown as { m: Map<string, string> }).m.keys()].find((k) => k.includes("outbox.v2"))!
  const rows = JSON.parse(localStorage.getItem(key)!); rows[0].queuedAt = new Date(Date.now() - 3 * 3600 * 1000).toISOString(); localStorage.setItem(key, JSON.stringify(rows))
  void entry; void repository
  let sentMeta: { deviceAt?: string } | undefined
  const stub = { submit: (_id: string, _a: unknown, _r: number, _f: unknown, _c: unknown, meta: { deviceAt?: string }) => { sentMeta = meta; return { ...record, submittedAt: new Date().toISOString() } } }
  outbox.flush(stub as never, true)
  assert.ok(sentMeta?.deviceAt)
  assert.equal(isSkewed(skewMinutes(sentMeta!.deviceAt, new Date().toISOString())), false)
})

test("toServerOp puts deviceNowAtSend (device time when the request leaves) on every op, not queuedAt", () => {
  const { record, outbox } = setup()
  const e = outbox.enqueue({ inspectionId: record.id, expectedRevision: record.revision, answers: [], findings: [] })
  const sendAt = "2026-11-28T10:00:00.000Z"
  const ops = planOps(e).map((o) => toServerOp(o, { tenantId: "ws_1", inspectionId: record.id, deviceNowAtSend: sendAt }))
  assert.deepEqual(ops.map((o) => o.deviceNowAtSend), [sendAt, sendAt]); assert.ok(ops.every((o) => !("queuedAt" in o)))
  const auto = toServerOp(planOps(e)[0], { tenantId: "ws_1", inspectionId: record.id }); assert.ok(Math.abs(Date.parse(auto.deviceNowAtSend) - Date.now()) < 5000)
})

const ageRow = (store: { m: Map<string, string> }, days: number, patch: Record<string, unknown> = {}) => {
  const key = [...store.m.keys()].find((k) => k.includes("outbox.v2"))!
  const rows = JSON.parse(store.m.get(key)!); rows[0] = { ...rows[0], ...patch, queuedAt: new Date(Date.now() - days * 86_400_000).toISOString() }; store.m.set(key, JSON.stringify(rows))
}
test("blocked, held and conflict entries are never purged, even after 30 days; the person is not told they were removed", () => {
  for (const patch of [{ state: "blocked", lastError: "validation_failed" }, { state: "conflict", lastError: "STALE_REVISION" }, { state: "queued", lastError: "waiting_for_server_support" }, { state: "queued", findings: [{ id: "f1", title: "x", priority: "high" }] }, { state: "queued", meta: { reply: "nothing changed here" } }]) {
    const { store, record, outbox } = setup(); outbox.enqueue(input(record, "yes")); ageRow(store, 30, { ...patch, warnedAt: new Date(Date.now() - 48 * 3_600_000).toISOString() })
    assert.equal(outbox.read().length, 1, JSON.stringify(patch)); assert.equal(outbox.takePurged(), 0); assert.deepEqual(outbox.expiring(), [])
  }
})
test("a plain queued submit is warned BEFORE it expires (last 3 days) and then purged", () => {
  const { store, record, outbox } = setup(); outbox.enqueue(input(record, "yes"))
  ageRow(store, 5); assert.deepEqual(outbox.expiring(), [])
  ageRow(store, 11.5); assert.deepEqual(outbox.expiring(), [{ inspectionId: record.id, daysLeft: 3 }])
  ageRow(store, 12.5); assert.deepEqual(outbox.expiring(), [{ inspectionId: record.id, daysLeft: 2 }])
  ageRow(store, 13.5); assert.deepEqual(outbox.expiring(), [{ inspectionId: record.id, daysLeft: 1 }])
  assert.equal(outbox.read().length, 1); assert.equal(outbox.takePurged(), 0)
  ageRow(store, 14.5, { warnedAt: new Date(Date.now() - 2 * 3_600_000).toISOString() }); assert.equal(outbox.read().length, 1, "warned only 2 h ago: kept")
  ageRow(store, 14.5, { warnedAt: new Date(Date.now() - 25 * 3_600_000).toISOString() }); assert.equal(outbox.read().length, 0); assert.equal(outbox.takePurged(), 1)
})
test("never opened in the warning window: an entry 30 days old and never warned is kept, warned on first show, purged only 24 h later", () => {
  const { store, record, outbox } = setup(); outbox.enqueue(input(record, "yes")); ageRow(store, 30)
  assert.equal(outbox.read().length, 1); assert.equal(outbox.takePurged(), 0)
  assert.deepEqual(outbox.expiring([record.id]), [{ inspectionId: record.id, daysLeft: 1 }]) // shown at once, stamps warnedAt
  assert.equal(outbox.read().length, 1); assert.ok(outbox.read()[0].warnedAt)
  ageRow(store, 30, { warnedAt: new Date(Date.now() - 25 * 3_600_000).toISOString() }); assert.equal(outbox.read().length, 0); assert.equal(outbox.takePurged(), 1)
})
test("only the warning that is shown is stamped: B stays unwarned and is kept after 30 days", () => {
  const { store, record, outbox } = setup(); outbox.enqueue(input(record, "yes"))
  const key = [...store.m.keys()].find((k) => k.includes("outbox.v2"))!
  const rows = JSON.parse(store.m.get(key)!); const a = { ...rows[0], inspectionId: "INS-A", clientId: "ca" }, b = { ...rows[0], inspectionId: "INS-B", clientId: "cb" }
  const old = new Date(Date.now() - 30 * 86_400_000).toISOString(); a.queuedAt = old; b.queuedAt = old
  store.m.set(key, JSON.stringify([a, b]))
  assert.deepEqual(outbox.expiring(["INS-A"]).map((x) => x.inspectionId), ["INS-A"])
  let saved = JSON.parse(store.m.get(key)!); assert.ok(saved.find((r: { inspectionId: string }) => r.inspectionId === "INS-A").warnedAt); assert.equal(saved.find((r: { inspectionId: string }) => r.inspectionId === "INS-B").warnedAt, undefined)
  outbox.expiring() // read only: stamps nothing
  saved = JSON.parse(store.m.get(key)!); assert.equal(saved.find((r: { inspectionId: string }) => r.inspectionId === "INS-B").warnedAt, undefined)
  saved[0].warnedAt = new Date(Date.now() - 48 * 3_600_000).toISOString(); store.m.set(key, JSON.stringify(saved))
  assert.deepEqual(outbox.read().map((r) => r.inspectionId), ["INS-B"]) // A purged after its shown warning, B kept
})
test("flag flip: a held entry that was protected for 30 days becomes unprotected, is kept and warned first", async () => {
  const { isPurgeable } = await import("./outbox.ts")
  const { store, record, outbox } = setup(); outbox.enqueue(input(record, "yes")); ageRow(store, 30, { state: "blocked", lastError: "validation_failed" })
  const old = outbox.read()[0]; assert.equal(isPurgeable(old), false) // protected
  const unprotected = { ...old, state: "queued" as const, lastError: undefined } // what it is once the server flag lets it through
  assert.equal(isPurgeable(unprotected), false, "never warned: not purgeable")
  assert.equal(isPurgeable({ ...unprotected, warnedAt: new Date(Date.now() - 3_600_000).toISOString() }), false)
  assert.equal(isPurgeable({ ...unprotected, warnedAt: new Date(Date.now() - 25 * 3_600_000).toISOString() }), true)
})
test("expiring warning text, EN and AR", () => {
  assert.match(expiringNotice(2, "en"), /2 days/); assert.match(expiringNotice(1, "en"), /1 day /)
  assert.ok(expiringNotice(2, "ar").length > 20)
})

test("sync rejected + validation_failed (any cause, also a cancelled draft) is BLOCKING: entry kept and shown, no retry loop, text says cancelled or no longer accepts changes", async () => {
  const { blockedReason, blockedReasonText } = await import("./messages.ts")
  const { record, outbox } = setup(); outbox.enqueue(input(record, "mine"))
  assert.equal(outbox.flush(fakeServer(record.revision, { at: 0, code: "validation_failed" }) as never, true)[0].outcome, "blocked")
  const before = outbox.entry(record.id)!
  assert.equal(before.state, "blocked"); assert.deepEqual(before.answers, rows("mine"))
  let calls = 0; const counting = new Proxy(fakeServer(record.revision, { at: 0, code: "validation_failed" }) as object, { get(t, k) { const v = (t as Record<string | symbol, unknown>)[k]; return typeof v === "function" ? (...a: unknown[]) => { calls++; return (v as (...x: unknown[]) => unknown).apply(t, a) } : v } })
  for (let i = 0; i < 3; i++) outbox.flush(counting as never, true)
  assert.equal(calls, 0, "a blocked entry is not sent again"); assert.equal(outbox.entry(record.id)!.attempts, before.attempts); assert.equal(outbox.read().length, 1)
  const text = blockedReasonText(blockedReason("validation_failed"), "en"); assert.match(text, /check the answers/); assert.match(text, /cancelled with its schedule, ask your admin/) // both causes: bad answer (inspector fixes) and cancelled (admin)
  assert.ok(blockedReasonText(blockedReason("validation_failed"), "ar").length > 30)
})

for (const code of ["validation_failed", "totally_new_reason", "busy_retry", "revision_conflict"]) test(`server result with blocking:true (${code}): entry blocked, kept and shown, never retried; a resend is a NEW op after the user fixed it`, () => {
  const { record, outbox } = setup(); outbox.enqueue(input(record, "mine"))
  let calls = 0; const blockingServer = { applyOps(): OpResult[] { calls++; return [{ ok: false as const, code, blocking: true }] } }
  const first = outbox.flush(blockingServer as never, true)[0]
  assert.equal(first.outcome, "blocked"); assert.equal(first.code, code)
  const stuck = outbox.entry(record.id)!; assert.equal(stuck.state, "blocked"); assert.deepEqual(stuck.answers, rows("mine"))
  for (let i = 0; i < 5; i++) outbox.flush(blockingServer as never, true)
  assert.equal(calls, 1, "no retry loop"); assert.equal(outbox.entry(record.id)!.attempts, stuck.attempts); assert.equal(outbox.read().length, 1)
  outbox.enqueue(input(record, "fixed")); const again = outbox.entry(record.id)!
  assert.equal(again.state, "queued"); assert.notEqual(again.clientId, stuck.clientId); assert.deepEqual(again.answers, rows("fixed"))
})
test("without blocking:true an unknown named reason is still limited by the old stuck rule, a retryable one is retried", () => {
  const { record, outbox } = setup(); outbox.enqueue(input(record, "mine"))
  const server = { applyOps(): OpResult[] { return [{ ok: false as const, code: "busy_retry" }] } }
  assert.equal(outbox.flush(server as never, true)[0].outcome, "busy"); assert.equal(outbox.entry(record.id)!.state, "queued")
})

test("mixed batch: ok op, then a blocking validation_failed, then previous_op_rejected: the blocking cause is the reason, the entry is blocked, answers kept", () => {
  const { record, outbox } = setup(); outbox.enqueue(input(record, "mine"))
  const server = { applyOps(): OpResult[] { return [{ ok: true as const, revision: 2 }, { ok: false as const, code: "validation_failed", blocking: true }, { ok: false as const, code: "previous_op_rejected" }] } }
  const r = outbox.flush(server as never, true)[0]
  assert.equal(r.outcome, "blocked"); assert.equal(r.code, "validation_failed"); assert.equal(outbox.entry(record.id)!.lastError, "validation_failed"); assert.deepEqual(outbox.entry(record.id)!.answers, rows("mine"))
})

// Gate 327-7: validation_failed keeps the entry and the cause; a new attempt only with a different payload; transient errors are never blocked.
test("validation_failed: the identical payload is refused locally (even after back to edit); a changed payload is sent", async () => {
  const { codeFromHttp } = await import("./server-contract.ts")
  const { record, outbox, repository } = setup(); outbox.enqueue(input(record, "mine"))
  assert.equal(outbox.flush(fakeServer(record.revision, { at: 0, code: "validation_failed" }) as never, true)[0].outcome, "blocked")
  assert.equal(outbox.entry(record.id)!.lastError, "validation_failed") // entry and cause kept
  outbox.discard(record.id) // "back to edit" drops the entry, the failed fingerprint is remembered
  assert.throws(() => outbox.enqueue(input(record, "mine")), { code: "SAME_FAILED_PAYLOAD" })
  assert.equal(outbox.read().length, 0, "nothing was queued") 
  assert.equal(outbox.enqueue(input(record, "corrected")).state, "queued") // changed payload = a new attempt
  assert.equal(outbox.flush(repository, true)[0].outcome, "submitted")
  assert.equal(codeFromHttp(503, undefined), "busy_retry"); assert.equal(codeFromHttp(504, undefined), "database_timeout"); assert.equal(codeFromHttp(408, undefined), "busy_retry")
  assert.equal(codeFromHttp(500, undefined), "database_error"); assert.equal(codeFromHttp(502, undefined), "database_error"); assert.equal(codeFromHttp(429, undefined), "rate_limited")
})
test("a transient failure (offline, 5xx, 429) never records a failed payload and never blocks", () => {
  const { record, outbox } = setup(); outbox.enqueue(input(record, "mine"))
  for (const code of ["busy_retry", "database_error", "rate_limited"]) {
    const r = outbox.flush(fakeServer(record.revision, { at: 0, code }) as never, true)[0]
    assert.notEqual(r.outcome, "blocked", code); assert.notEqual(outbox.entry(record.id)!.state, "blocked", code)
  }
  assert.doesNotThrow(() => outbox.enqueue(input(record, "mine")))
})
test("sign out wipes the failed-payload memory too", () => {
  const { store, record, outbox } = setup(); outbox.enqueue(input(record, "mine"))
  outbox.flush(fakeServer(record.revision, { at: 0, code: "validation_failed" }) as never, true)
  assert.ok([...store.m.keys()].some((k) => k.includes("failed.v1"))); wipeAllOutboxes(store as never)
  assert.ok(![...store.m.keys()].some((k) => k.includes("failed.v1")))
})

test("no_independent_reviewer: entry held (queued), kept, not retried in the background, never purged; Retry by the person resends the SAME payload once a reviewer exists", async () => {
  const { isPurgeable, NO_REVIEWER_CODE } = await import("./outbox.ts")
  const { blockedReason, blockedReasonText } = await import("./messages.ts")
  const { store, record, outbox } = setup(); outbox.enqueue(input(record, "mine"))
  assert.notEqual(outbox.flush(fakeServer(record.revision, { at: 0, code: NO_REVIEWER_CODE }) as never, true)[0].outcome, "blocked")
  const held = outbox.entry(record.id)!; assert.equal(held.state, "queued"); assert.equal(held.lastError, NO_REVIEWER_CODE); assert.deepEqual(held.answers, rows("mine"))
  let calls = 0; const counting = new Proxy(fakeServer(record.revision) as object, { get(t, k) { const v = (t as Record<string | symbol, unknown>)[k]; return typeof v === "function" ? (...a: unknown[]) => { calls++; return (v as (...x: unknown[]) => unknown).apply(t, a) } : v } })
  for (let i = 0; i < 3; i++) outbox.flush(counting as never, true)
  assert.equal(calls, 0, "no background retry loop"); assert.equal(outbox.read().length, 1)
  // the 14-day purge never deletes it, even when old and warned
  const old = { ...held, queuedAt: new Date(Date.now() - 40 * 86_400_000).toISOString(), warnedAt: new Date(Date.now() - 48 * 3_600_000).toISOString() }
  assert.equal(isPurgeable(old), false)
  // same payload is allowed again after user action (not the validation_failed fingerprint rule)
  assert.equal(outbox.flush(counting as never, true, record.id)[0].outcome, "submitted"); assert.ok(calls > 0); assert.equal(outbox.read().length, 0)
  assert.equal(blockedReason(NO_REVIEWER_CODE), "no_reviewer"); assert.match(blockedReasonText("no_reviewer", "en"), /assign a final reviewer/); assert.ok(blockedReasonText("no_reviewer", "ar").length > 30)
  void store
})

for (const code of ["evidence_ref_invalid", "evidence_ref_duplicate"]) test(`${code}: entry and cause kept, unchanged payload refused, removing the id makes it a new payload`, async () => {
  const { removeEvidenceId } = await import("./outbox.ts"), { blockedReason, blockedReasonText } = await import("./messages.ts")
  const { record, outbox } = setup()
  const withIds = (ids: string[]) => ({ ...input(record, "x"), answers: [{ questionId: "q_photo", value: ids }, { questionId: "q2", value: ["keep"] }] })
  outbox.enqueue(withIds(["ev_1", "ev_2"]))
  assert.equal(outbox.flush(fakeServer(record.revision, { at: 0, code }) as never, true)[0].outcome, "blocked")
  assert.equal(outbox.entry(record.id)!.lastError, code); assert.equal(blockedReason(code), code)
  assert.ok(blockedReasonText(blockedReason(code), "ar").length > 10)
  outbox.discard(record.id)
  assert.throws(() => outbox.enqueue(withIds(["ev_1", "ev_2"])), { code: "SAME_FAILED_PAYLOAD" })
  const removed = removeEvidenceId(withIds(["ev_1", "ev_2"]).answers, "q_photo", "ev_2")
  assert.deepEqual(removed, [{ questionId: "q_photo", value: ["ev_1"] }, { questionId: "q2", value: ["keep"] }])
  assert.doesNotThrow(() => outbox.enqueue({ ...withIds([]), answers: removed }))
})

test("evidence_ref_invalid: the server's question and evidence id are kept on the entry for the remove-id action", () => {
  const { record, outbox } = setup()
  outbox.enqueue({ ...input(record, "x"), answers: [{ questionId: "q_photo", value: ["ev_1", "ev_2"] }] })
  const server = { applyOps: (_id: string, ops: BatchOp[]): OpResult[] => ops.map((_op, i) => i === 0 ? { ok: false as const, code: "evidence_ref_invalid", questionId: "q_photo", evidenceId: "ev_2" } : { ok: false as const, code: "previous_op_rejected" }) }
  assert.equal(outbox.flush(server as never, true)[0].outcome, "blocked")
  assert.deepEqual(outbox.entry(record.id)!.detail, { questionId: "q_photo", evidenceId: "ev_2" })
  assert.equal(outbox.entry(record.id)!.lastError, "evidence_ref_invalid")
})

test("evidence_ref detail: flat, 422 details[] and sync errors[] (snake_case, detail = evidence id) shapes are all read", async () => {
  const { parseEvidenceRefDetail, inferBadEvidenceId } = await import("./outbox.ts")
  assert.deepEqual(parseEvidenceRefDetail({ questionId: "q1", evidenceId: "e1" }, "evidence_ref_invalid"), { questionId: "q1", evidenceId: "e1" })
  assert.deepEqual(parseEvidenceRefDetail({ code: "evidence_ref_invalid", details: [{ questionId: "q1" }] }, "evidence_ref_invalid"), { questionId: "q1" })
  assert.deepEqual(parseEvidenceRefDetail({ code: "evidence_ref_invalid", details: [{ questionId: "q1", evidenceId: "e9" }] }, "evidence_ref_invalid"), { questionId: "q1", evidenceId: "e9" })
  assert.deepEqual(parseEvidenceRefDetail([{ code: "validation_failed", question_id: "qx" }, { code: "evidence_ref_duplicate", question_id: "q2" }], "evidence_ref_duplicate"), { questionId: "q2" })
  assert.deepEqual(parseEvidenceRefDetail({ errors: [{ code: "evidence_ref_invalid", question_id: "q3", detail: "uuid-7" }] }, "evidence_ref_invalid"), { questionId: "q3", evidenceId: "uuid-7" })
  assert.deepEqual(parseEvidenceRefDetail(undefined), {}); assert.deepEqual(parseEvidenceRefDetail("junk"), {})
})
test("evidence_ref: bad id from evidenceId when present; from question only it is inferred (duplicate = the repeated id, else the only not-ready id), never guessed", async () => {
  const { inferBadEvidenceId } = await import("./outbox.ts")
  assert.equal(inferBadEvidenceId(["a", "b"], "evidence_ref_invalid", "b"), "b")
  assert.equal(inferBadEvidenceId(["a", "b", "a"], "evidence_ref_duplicate"), "a")
  assert.equal(inferBadEvidenceId(["a", "b"], "evidence_ref_invalid", undefined, (id) => (id === "b" ? "rejected" : "ready")), "b")
  assert.equal(inferBadEvidenceId(["a", "b"], "evidence_ref_invalid", undefined, () => "rejected"), undefined)
  assert.equal(inferBadEvidenceId(["a", "b"], "evidence_ref_invalid"), undefined)
  assert.equal(inferBadEvidenceId(["a"], "evidence_ref_invalid", "zzz"), undefined)
})

test("parseEvidenceRefDetail reads nothing from other codes: resubmit_no_real_change with detail \"q1,q3\" is not an evidence id", async () => {
  const { parseEvidenceRefDetail } = await import("./outbox.ts")
  const other = [{ code: "resubmit_no_real_change", question_id: "q1", detail: "q1,q3" }]
  assert.deepEqual(parseEvidenceRefDetail(other, "resubmit_no_real_change"), {})
  assert.deepEqual(parseEvidenceRefDetail(other), {})
  assert.deepEqual(parseEvidenceRefDetail({ errors: other }, "evidence_ref_invalid"), {})
  assert.deepEqual(parseEvidenceRefDetail([...other, { code: "evidence_ref_invalid", question_id: "q2", detail: "uuid-1" }], "evidence_ref_invalid"), { questionId: "q2", evidenceId: "uuid-1" })
  assert.deepEqual(parseEvidenceRefDetail({ questionId: "q1" }, "validation_failed"), {})
})

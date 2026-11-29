import test from "node:test"
import assert from "node:assert/strict"
import { codeFromHttp, isRetryable, normalizeServerCode, planFindings, retryAfterMs, toServerFinding } from "./server-contract.ts"
import { BLOCKING_CODES, CONFLICT_CODES, planOps, reviseAfterStart, toServerOp } from "./outbox.ts"
import { blockedReason } from "./messages.ts"

test("codes: lowercase and Postgres names map to the UI names", () => {
  assert.equal(normalizeServerCode("P0409"), "revision_conflict")
  assert.equal(normalizeServerCode("55P03"), "form_locked_try_again")
  assert.equal(normalizeServerCode("not_editable"), "NOT_EDITABLE")
  assert.equal(normalizeServerCode("inspection_returned"), "inspection_returned")
  assert.equal(normalizeServerCode(undefined), "UNKNOWN")
})
test("retry rules: 503 busy_retry and 55P03 retry; P0409 and 23514 do not", () => {
  assert.equal(codeFromHttp(503, undefined), "busy_retry")
  assert.ok(isRetryable("busy_retry")); assert.ok(isRetryable("55P03")); assert.ok(isRetryable("form_locked_try_again"))
  assert.ok(!isRetryable("P0409")); assert.ok(!isRetryable("23514")); assert.ok(!isRetryable("inspection_returned"))
  assert.ok(CONFLICT_CODES.includes(normalizeServerCode("P0409")))
  assert.equal(blockedReason("inspection_returned"), "returned")
  assert.ok(BLOCKING_CODES.includes("23514"))
  assert.equal(retryAfterMs("1"), 1000); assert.equal(retryAfterMs(null), 1000); assert.equal(retryAfterMs("99"), 60000); assert.equal(retryAfterMs("60"), 60000); assert.equal(retryAfterMs("7"), 7000)
})
test("findings: priority kept, labels not ids, limits", () => {
  const base = { id: "f1", questionId: "", title: "Leak", description: "  ", priority: "critical" as const }
  const photos = Array.from({ length: 12 }, (_, i) => ({ name: i === 0 ? "x".repeat(300) : `p${i}`, size: 1, status: (i < 3 ? "ready" : "on_device") as "ready" | "on_device" }))
  const one = toServerFinding({ ...base, photos, description: "d".repeat(5000) })
  assert.equal(one.finding.priority, "critical")
  assert.equal(one.finding.photoRefs.length, 10); assert.equal(one.finding.photoRefs[0].length, 200); assert.equal(one.droppedOverLimit, 2); assert.equal(one.pendingPhotos, 9)
  assert.equal(one.finding.description?.length, 4000)
  assert.equal(toServerFinding(base).finding.questionId, undefined); assert.equal(toServerFinding(base).finding.description, undefined)
  const plan = planFindings([{ ...base, id: "a" }], ["a", "gone", "gone"])
  assert.deepEqual(plan.removeFindingIds, ["gone"])
})
test("conflict: inspection_revision_conflict is a sync conflict; review-stale is not", () => {
  assert.ok(CONFLICT_CODES.includes(normalizeServerCode("inspection_revision_conflict")))
  assert.ok(!CONFLICT_CODES.includes("inspection_review_stale"))
  assert.equal(blockedReason("inspection_revision_conflict"), "needs_refresh")
})
test("start op: planned first, with template, site and title; never a reopen op", () => {
  const entry = { expectedRevision: 0, answers: [], findings: [], clientId: "c1", start: { templateId: "t", siteId: "s", title: "Walk" } }
  const ops = planOps(entry)
  assert.deepEqual(ops.map((o) => o.kind), ["start", "answers", "submit"])
  const wire = toServerOp(ops[0], { tenantId: "w", inspectionId: "i" }) as Record<string, unknown>
  assert.equal(wire.op, "start"); assert.equal(wire.templateId, "t"); assert.equal(wire.siteId, "s"); assert.equal(wire.title, "Walk")
  assert.deepEqual(planOps({ ...entry, start: undefined }).map((o) => o.kind), ["answers", "submit"])
  for (const op of ops) assert.notEqual((toServerOp(op, { tenantId: "w", inspectionId: "i" }) as { op: string }).op, "reopen")
})
test("flush: a busy server keeps the entry queued and reports busy (no block, no conflict)", async () => {
  const { createOutbox } = await import("./outbox.ts")
  const mem = new Map<string, string>()
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }
  const box = createOutbox({ userId: "u", workspaceId: "w" }, store)
  box.enqueue({ inspectionId: "i1", expectedRevision: 1, answers: [], findings: [] })
  const repo = { applyOps: () => [{ ok: false as const, code: "55P03" }] } as never
  const r = box.flush(repo, true)[0]
  assert.equal(r.outcome, "busy"); assert.equal(box.entry("i1")?.state, "queued")
})

test("start: answers and submit take the revision from the start result", async () => {
  const { reviseAfterStart } = await import("./outbox.ts")
  const ops = planOps({ expectedRevision: 0, answers: [], findings: [], clientId: "c2", start: { templateId: "t", siteId: "s", title: "W" } })
  assert.equal(ops[0].expectedRevision, undefined)
  const a = reviseAfterStart(ops, 1)
  assert.deepEqual(a.map((o) => o.expectedRevision), [undefined, 1, 2])
  assert.deepEqual(reviseAfterStart(planOps({ expectedRevision: 0, answers: [], findings: [{ id: "f", questionId: "q", title: "t", description: "", priority: "low" }], clientId: "c3", start: { templateId: "t", siteId: "s", title: "W" } }, true), 1).map((o) => o.expectedRevision), [undefined, 1, 2, 3])
})

test("findings op: after answers, revision +1, submit +2, stable client ids on retry, priority on the wire", () => {
  const entry = { expectedRevision: 5, answers: [], findings: [{ id: "f", questionId: "q", title: "t", description: "", priority: "critical" as const }], clientId: "c4" }
  const ops = planOps(entry, true)
  assert.deepEqual(ops.map((o) => [o.kind, o.expectedRevision]), [["answers", 5], ["findings", 6], ["submit", 7]])
  assert.deepEqual(planOps(entry, true).map((o) => o.clientId), ops.map((o) => o.clientId))
  assert.equal(new Set(ops.map((o) => o.clientId)).size, 3)
  const wire = toServerOp(ops[1], { tenantId: "w", inspectionId: "i" }) as unknown as { op: string; findings: { priority: string }[] }
  assert.equal(wire.op, "findings"); assert.equal(wire.findings[0].priority, "critical")
  assert.deepEqual(planOps(entry).map((o) => o.kind), ["answers", "submit"])
})

test("413 stops with its own message; 502 retries then stops; unknown codes stop after 3 tries, no code stays queued", async () => {
  const { createOutbox } = await import("./outbox.ts")
  const { blockedReasonText } = await import("./messages.ts")
  assert.equal(codeFromHttp(413, undefined), "payload_too_large"); assert.equal(codeFromHttp(502, undefined), "database_error")
  assert.ok(isRetryable("database_error")); assert.ok(!isRetryable("payload_too_large"))
  assert.equal(blockedReason("payload_too_large"), "too_large"); assert.match(blockedReasonText("too_large", "en"), /too big/)
  const run = (code: string | undefined, times: number) => {
    const mem = new Map<string, string>(); const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }
    const box = createOutbox({ userId: "u", workspaceId: "w" }, store); box.enqueue({ inspectionId: "i", expectedRevision: 1, answers: [], findings: [] })
    const repo = { applyOps: () => { if (code === undefined) throw new Error("network"); return [{ ok: false as const, code }] } } as never
    return Array.from({ length: times }, () => box.flush(repo, true)[0]?.outcome)
  }
  assert.deepEqual(run("payload_too_large", 1), ["blocked"])
  assert.deepEqual(run("weird_new_code", 4), ["offline", "offline", "blocked", undefined])
  assert.deepEqual(run(undefined, 4), ["offline", "offline", "offline", "offline"])
  assert.deepEqual(run("database_error", 4), ["busy", "busy", "busy", "busy"])
})

test("findings op carries confirmHiddenQuestionIds, only for questions that have a finding", () => {
  const f = { id: "f", questionId: "q1", title: "t", description: "", priority: "low" as const }
  const ops = planOps({ expectedRevision: 1, answers: [], findings: [f], clientId: "c5", meta: { confirmHiddenQuestionIds: ["q1", "q9", "q1"] } }, true)
  const wire = toServerOp(ops[1], { tenantId: "w", inspectionId: "i" }) as unknown as { op: string; confirmHiddenQuestionIds: string[] }
  assert.equal(wire.op, "findings"); assert.deepEqual(wire.confirmHiddenQuestionIds, ["q1"])
  assert.equal(blockedReason("finding_on_hidden_question"), "hidden_finding")
})

test("queue of 3: a blocked middle entry is skipped and the others still send", async () => {
  const { createOutbox } = await import("./outbox.ts")
  const mem = new Map<string, string>(); const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }
  const box = createOutbox({ userId: "u", workspaceId: "w" }, store)
  for (const id of ["a", "b", "c"]) box.enqueue({ inspectionId: id, expectedRevision: 1, answers: [], findings: [] })
  const repo = { applyOps: (id: string) => (id === "b" ? [{ ok: false as const, code: "REPLY_REQUIRED" }] : [{ ok: true as const }]) } as never
  assert.deepEqual(box.flush(repo, true).map((r) => `${r.inspectionId}:${r.outcome}`), ["a:submitted", "b:blocked", "c:submitted"])
  assert.deepEqual(box.read().map((e) => `${e.inspectionId}:${e.state}`), ["b:blocked"])
  assert.deepEqual(box.flush(repo, true), [])   // the blocked entry is skipped on the next send, no loop
  assert.equal(blockedReason("REPLY_REQUIRED"), "needs_reply")
})

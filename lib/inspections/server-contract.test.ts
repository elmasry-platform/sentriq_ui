import test from "node:test"
import assert from "node:assert/strict"
import { codeFromHttp, isRetryable, normalizeServerCode, planFindings, retryAfterMs, toServerFinding } from "./server-contract.ts"
import { BLOCKING_CODES, CONFLICT_CODES, planOps, toServerOp } from "./outbox.ts"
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
  assert.equal(retryAfterMs("1"), 1000); assert.equal(retryAfterMs(null), 1000); assert.equal(retryAfterMs("99"), 10000)
})
test("findings: photoRefs max 10, optional fields, pending photos counted", () => {
  const base = { id: "f1", questionId: "", title: "Leak", description: "  ", priority: "low" as const }
  const one = toServerFinding({ ...base, photos: Array.from({ length: 12 }, (_, i) => ({ name: `p${i}`, size: 1, status: "ready" as const, ref: `r${i}` })).concat([{ name: "x", size: 1, status: "on_device" as const } as never]) })
  assert.equal(one.finding.photoRefs.length, 10); assert.equal(one.droppedOverLimit, 2); assert.equal(one.pendingPhotos, 1)
  assert.equal(one.finding.questionId, undefined); assert.equal(one.finding.description, undefined)
  const plan = planFindings([{ ...base, id: "a" }], ["a", "gone"])
  assert.deepEqual(plan.removeFindingIds, ["gone"])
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
  assert.deepEqual(reviseAfterStart(ops, 1, true).map((o) => o.expectedRevision), [undefined, 1, 3])
})

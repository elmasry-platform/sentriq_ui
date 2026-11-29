import test from "node:test"
import assert from "node:assert/strict"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { needsNewClientOpId, isParkCode, badOpIndex, parkBadOp, fixDuplicateClientOpIds, holdBehind, splitForTooLarge, matchByPosition, rebuildOp, mayResendSameId, syncWaitPlan, MAX_OP_BYTES, isOpTooBig } from "./sync-contract.ts"
import { BLOCKING_CODES } from "./outbox.ts"
import { blockedReason, blockedReasonText } from "./messages.ts"
import { codeFromHttp, countsAsStuck } from "./server-contract.ts"

test("rejections need a new clientOpId; transport errors may resend the same id", () => {
  for (const c of ["revision_conflict", "validation_failed", "reply_required_when_unchanged", "assignment_revoked", "site_access_lost", "not_permitted", "inspection_already_submitted", "inspection_already_exists", "template_version_retired_or_missing", "op_malformed"]) assert.ok(needsNewClientOpId(c), c)
  assert.ok(!needsNewClientOpId("busy_retry"))
  for (const s of [undefined, 429, 502, 503]) assert.ok(mayResendSameId(s))
  assert.ok(!mayResendSameId(400)); assert.ok(!mayResendSameId(409))
  const r = rebuildOp({ clientOpId: "old", expectedRevision: 3, x: 1 }, 7, () => "new")
  assert.deepEqual(r, { clientOpId: "new", expectedRevision: 7, x: 1 })
})
test("400 codes block and park; all are in BLOCKING_CODES with EN and AR text", () => {
  for (const c of ["invalid_uuid", "reply_invalid", "duplicate_client_op_id"]) { assert.ok(isParkCode(c)); assert.ok(BLOCKING_CODES.includes(c), c); assert.ok(blockedReasonText(blockedReason(c), "en").length > 10); assert.ok(blockedReasonText(blockedReason(c), "ar").length > 10); assert.notEqual(blockedReason(c), "unknown") }
  const ops = [{ clientOpId: "a" }, { clientOpId: "b" }, { clientOpId: "c" }]
  assert.deepEqual(parkBadOp(ops, { clientOpId: "b" }), { parked: ops[1], rest: [ops[0], ops[2]], held: [] })
  assert.equal(badOpIndex("ops.2.expectedRevision must be an integer"), 2)
  assert.deepEqual(parkBadOp(ops, { message: "ops.0.x bad" }).rest.map((o) => o.clientOpId), ["b", "c"])
  assert.deepEqual(parkBadOp(ops, {}).rest, ops)
  assert.deepEqual(splitForTooLarge([{ clientOpId: "x" }]), { send: [[{ clientOpId: "x" }]], parked: [], held: [] })
})
test("413 splits the batch; a single op over 900,000 bytes is parked", () => {
  const small = { v: "x" }, big = { v: "y".repeat(MAX_OP_BYTES + 1) }
  assert.ok(isOpTooBig(big)); assert.ok(!isOpTooBig(small))
  const out = splitForTooLarge([{ clientOpId: "1", ...small }, { clientOpId: "2", ...small }, { clientOpId: "3", ...big }, { clientOpId: "4", ...small }])
  assert.equal(out.parked.length, 1); assert.equal(out.send.length, 2); assert.equal(out.send.flat().length, 3)
  assert.deepEqual(splitForTooLarge([{ clientOpId: "b", ...big }]).send, [])
})
test("results are matched by position and never guessed", () => {
  assert.equal(matchByPosition([1, 2], ["a"]), undefined)
  assert.deepEqual(matchByPosition([1, 2], ["a", "b"]), [{ op: 1, result: "a" }, { op: 2, result: "b" }])
})
test("wait states", () => {
  assert.equal(syncWaitPlan(429, "60", 1).delayMs, 60_000)
  assert.equal(syncWaitPlan(429, "120", 1).delayMs, 120_000)
  assert.equal(syncWaitPlan(429, undefined, 1).delayMs, 60_000)
  assert.ok(syncWaitPlan(429, "60", 3).delayMs! >= 180_000)
  assert.equal(syncWaitPlan(503, "1", 1).delayMs, 1000)
  assert.ok(syncWaitPlan(503, "1", 3).delayMs! > 1000)
  assert.equal(syncWaitPlan(502, undefined, 1).action, "wait"); assert.ok(syncWaitPlan(502, undefined, 1).delayMs! >= 60_000)
  assert.equal(syncWaitPlan(502, undefined, 3).action, "park")
  assert.equal(syncWaitPlan(401, undefined, 1).action, "refresh_token"); assert.equal(syncWaitPlan(401, undefined, 1, true).action, "sign_out")
  assert.equal(syncWaitPlan(403, undefined, 1).action, "stop_keep_queue")
  assert.equal(syncWaitPlan(409, undefined, 1).action, "reread")
  assert.equal(codeFromHttp(429, { code: "sync_log_cap_reached" }), "sync_log_cap_reached")
  assert.equal(blockedReason("sync_log_cap_reached"), "wait_rate")
  assert.equal(codeFromHttp(429, undefined), "rate_limited")
})
test("no code path enqueues attach_evidence", () => {
  const hits: string[] = []
  const walk = (dir: string) => { for (const name of readdirSync(dir)) { const f = join(dir, name); if (statSync(f).isDirectory()) walk(f); else if (/\.(ts|tsx)$/.test(name) && !/\.test\.ts$/.test(name) && !name.endsWith("sync-contract.ts") && readFileSync(f, "utf8").includes("attach_evidence")) hits.push(f) } }
  walk(new URL("..", import.meta.url).pathname); walk(new URL("../../components", import.meta.url).pathname); walk(new URL("../../app", import.meta.url).pathname)
  assert.deepEqual(hits, [])
})

test("duplicate_client_op_id: first op is kept, a later different op gets a new id, an identical one is dropped", () => {
  const a = { clientOpId: "x", n: 1 }, b = { clientOpId: "x", n: 2 }, c = { clientOpId: "x", n: 1 }, d = { clientOpId: "y", n: 3 }
  let k = 0
  const r = fixDuplicateClientOpIds([a, b, c, d], () => `new${++k}`)
  assert.deepEqual(r.ops, [a, { clientOpId: "new1", n: 2 }, d])
  assert.deepEqual(r.dropped, [c]); assert.equal(r.renewed.length, 1)
  assert.deepEqual(fixDuplicateClientOpIds([a, d]).ops, [a, d])
})
test("a parked op holds later ops of the same inspection; other inspections go on", () => {
  const ops = [{ clientOpId: "1", inspectionId: "A" }, { clientOpId: "2", inspectionId: "B" }, { clientOpId: "3", inspectionId: "A" }, { clientOpId: "4", inspectionId: "B" }]
  const r = parkBadOp(ops, { clientOpId: "1" })
  assert.equal(r.parked, ops[0]); assert.deepEqual(r.held, [ops[2]]); assert.deepEqual(r.rest, [ops[1], ops[3]])
  const earlier = parkBadOp(ops, { clientOpId: "3" })
  assert.deepEqual(earlier.held, []); assert.deepEqual(earlier.rest, [ops[0], ops[1], ops[3]])
  const big = { clientOpId: "1", inspectionId: "A", v: "y".repeat(MAX_OP_BYTES + 1) }
  const s2 = splitForTooLarge([big, ops[1], ops[2]])
  assert.deepEqual(s2.parked, [big]); assert.deepEqual(s2.held, [ops[2]]); assert.deepEqual(s2.send.flat(), [ops[1]])
  assert.deepEqual(holdBehind(ops, []).held, [])
})
test("a 429 or sync_log_cap_reached never counts as stuck", () => {
  for (const code of ["sync_log_cap_reached", "rate_limited", "busy_retry", "database_error"]) for (const n of [1, 3, 10, 100]) assert.equal(countsAsStuck(code, n), false, code)
  assert.equal(countsAsStuck(codeFromHttp(429, undefined), 50), false)
  assert.equal(countsAsStuck("some_new_code", 3), true)
  assert.equal(countsAsStuck("some_new_code", 2), false)
})

test("held ops have EN and AR text", () => {
  assert.equal(blockedReason("held_behind_parked_op"), "held_behind")
  assert.ok(blockedReasonText("held_behind", "en").length > 10); assert.ok(blockedReasonText("held_behind", "ar").length > 10)
})

test("sync result rejected + validation_failed with blocking:true maps to a blocking op result; other values never block", async () => {
  const { rejectedToOpResult } = await import("./sync-contract.ts")
  assert.deepEqual(rejectedToOpResult({ status: "rejected", reason: "validation_failed", blocking: true, clientOpId: "c1", inspectionId: "i1" }), { ok: false, code: "validation_failed", blocking: true })
  assert.deepEqual(rejectedToOpResult({ status: "rejected", reason: "validation_failed" }), { ok: false, code: "validation_failed" })
  assert.deepEqual(rejectedToOpResult({ status: "rejected", reason: "busy_retry", blocking: "true" as never }), { ok: false, code: "busy_retry" })
  assert.equal(rejectedToOpResult({ status: "rejected" })!.code, "UNKNOWN")
  for (const status of ["applied", "duplicate", "ok", ""]) assert.equal(rejectedToOpResult({ status, reason: "validation_failed", blocking: true }), undefined)
})

test("F99.41: 504 database_timeout resends the same batch (same id allowed), 5 s steps capped at 60 s; 502 and 503 unchanged", async () => {
  const { syncWaitPlan, mayResendSameId, splitSyncBatches, SYNC_BODY_LIMIT_BYTES } = await import("./sync-contract.ts")
  assert.equal(mayResendSameId(504), true)
  assert.deepEqual(syncWaitPlan(504, null, 1), { action: "wait", delayMs: 5000 })
  assert.equal(syncWaitPlan(504, null, 3).delayMs, 15000); assert.equal(syncWaitPlan(504, null, 99).delayMs, 60000)
  assert.equal(syncWaitPlan(502, null, 1).action, "wait"); assert.equal(syncWaitPlan(503, null, 1).delayMs, 1000)
  assert.equal(SYNC_BODY_LIMIT_BYTES, 900000)
  const op = (i: number) => ({ clientOpId: String(i), pad: "x".repeat(300_000) })
  const batches = splitSyncBatches([op(1), op(2), op(3), op(4)])
  assert.deepEqual(batches.map((b) => b.map((o) => o.clientOpId)), [["1", "2"], ["3", "4"]]) // order kept, none cut
  for (const b of batches) assert.ok(JSON.stringify({ ops: b }).length < SYNC_BODY_LIMIT_BYTES)
  assert.deepEqual(splitSyncBatches([{ a: "y".repeat(950_000) }]).map((b) => b.length), [1]) // too big alone: sent alone
  assert.deepEqual(splitSyncBatches([]), [])
})

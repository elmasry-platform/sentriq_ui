import test from "node:test"
import assert from "node:assert/strict"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { needsNewClientOpId, isParkCode, badOpIndex, parkBadOp, splitForTooLarge, matchByPosition, rebuildOp, mayResendSameId, syncWaitPlan, MAX_OP_BYTES, isOpTooBig } from "./sync-contract.ts"
import { BLOCKING_CODES } from "./outbox.ts"
import { blockedReason, blockedReasonText } from "./messages.ts"
import { codeFromHttp } from "./server-contract.ts"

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
  assert.deepEqual(parkBadOp(ops, { clientOpId: "b" }), { parked: ops[1], rest: [ops[0], ops[2]] })
  assert.equal(badOpIndex("ops.2.expectedRevision must be an integer"), 2)
  assert.deepEqual(parkBadOp(ops, { message: "ops.0.x bad" }).rest.map((o) => o.clientOpId), ["b", "c"])
  assert.deepEqual(parkBadOp(ops, {}).rest, ops)
})
test("413 splits the batch; a single op over 900,000 bytes is parked", () => {
  const small = { v: "x" }, big = { v: "y".repeat(MAX_OP_BYTES + 1) }
  assert.ok(isOpTooBig(big)); assert.ok(!isOpTooBig(small))
  const out = splitForTooLarge([small, small, big, small])
  assert.equal(out.parked.length, 1); assert.equal(out.send.length, 2); assert.equal(out.send.flat().length, 3)
  assert.deepEqual(splitForTooLarge([big]), { send: [], parked: [big] })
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
  walk(new URL("..", import.meta.url).pathname); walk(new URL("../../components", import.meta.url).pathname)
  assert.deepEqual(hits, [])
})

import test from "node:test"
import assert from "node:assert/strict"
import { createWaitResender, waitDelayMs, MAX_WAIT_ATTEMPTS, type Timers } from "./resend.ts"
import { createOutbox } from "./outbox.ts"
import { parkBadOp } from "./sync-contract.ts"

// Fake timers: nothing runs until the test moves the clock.
function fakeTimers() {
  let now = 0, next = 1; const jobs = new Map<number, { at: number; fn: () => void }>()
  const timers: Timers = { set: (fn, ms) => { const id = next++; jobs.set(id, { at: now + ms, fn }); return id }, clear: (id) => void jobs.delete(id as number) }
  const advance = (ms: number) => { const to = now + ms; for (;;) { const due = [...jobs.entries()].filter(([, j]) => j.at <= to).sort((a, b) => a[1].at - b[1].at)[0]; if (!due) break; jobs.delete(due[0]); now = due[1].at; due[1].fn() } now = to }
  return { timers, advance, pending: () => jobs.size }
}

test("a 429 waits the Retry-After (at least 60 s), then the entry is retried", () => {
  const f = fakeTimers(), r = createWaitResender(f.timers); let runs = 0
  assert.equal(r.schedule("A", "sync_log_cap_reached", () => runs++, "90"), 90_000)
  f.advance(89_999); assert.equal(runs, 0)
  f.advance(1); assert.equal(runs, 1)
  assert.equal(r.schedule("A", "rate_limited", () => runs++, undefined), 120_000) // second try: 60 s + 1 min
  f.advance(120_000); assert.equal(runs, 2)
})
test("busy_retry waits 1 s, then backs off", () => {
  const f = fakeTimers(), r = createWaitResender(f.timers); let runs = 0
  assert.equal(r.schedule("A", "busy_retry", () => runs++, "1"), 1000); f.advance(1000); assert.equal(runs, 1)
  assert.equal(r.schedule("A", "busy_retry", () => runs++, "1"), 2000)
})
test("auto retry stops after the cap and schedules nothing (entry stays queued)", () => {
  const f = fakeTimers(), r = createWaitResender(f.timers)
  for (let i = 1; i <= MAX_WAIT_ATTEMPTS; i++) assert.ok(r.schedule("A", "rate_limited", () => {}) !== undefined, `attempt ${i}`)
  f.advance(10_000_000)
  assert.equal(r.schedule("A", "rate_limited", () => {}), undefined)
  assert.equal(f.pending(), 0)
  assert.equal(waitDelayMs("not_a_wait_code", 1), undefined)
  assert.equal(waitDelayMs("database_error", 3), undefined) // 502 parks after 3 tries: no auto retry, still queued
})
test("a 429 on one inspection does not delay or cancel another", () => {
  const f = fakeTimers(), r = createWaitResender(f.timers); const ran: string[] = []
  r.schedule("A", "rate_limited", () => ran.push("A")); r.schedule("B", "busy_retry", () => ran.push("B"), "1")
  f.advance(1000); assert.deepEqual(ran, ["B"]); assert.ok(r.isWaiting("A"))
  r.cancel("B"); f.advance(60_000); assert.deepEqual(ran, ["B", "A"])
  assert.equal(r.attempts("A"), 1)
})
test("hold-behind rule is unchanged: ops behind a parked op stay held while another inspection waits", () => {
  const ops = [{ clientOpId: "1", inspectionId: "A" }, { clientOpId: "2", inspectionId: "A" }, { clientOpId: "3", inspectionId: "B" }]
  const r = parkBadOp(ops, { clientOpId: "1" })
  assert.deepEqual(r.held, [ops[1]]); assert.deepEqual(r.rest, [ops[2]])
})
test("an entry that keeps getting 429 stays queued: never blocked, never stuck", () => {
  const data = new Map<string, string>()
  const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) }
  const ob = createOutbox({ userId: "u_a", workspaceId: "ws_1" }, store as never)
  ob.enqueue({ inspectionId: "insp_1", expectedRevision: 1, answers: [], findings: [] })
  const repo = { submit: () => { throw Object.assign(new Error("x"), { code: "sync_log_cap_reached", retryAfter: "60" }) } }
  for (let i = 0; i < 12; i++) {
    const res = ob.flush(repo as never, true, "insp_1")[0]
    assert.equal(res.outcome, "offline"); assert.equal(res.code, "sync_log_cap_reached"); assert.equal(res.retryAfter, "60")
    assert.equal(ob.entry("insp_1")?.state, "queued")
  }
})

import test from "node:test"
import assert from "node:assert/strict"
import { cancel, checkInput, createSchedule, dueAtFor, generateMore, isOverdueOccurrence, localDateOf, occurrenceDates, overdueCount, reassign, ScheduleError, upgradeToLatest, zonedToUtc, type Schedule } from "./model.ts"

const tpl = { id: "t", version: 1, state: "published" as const }
const mk = (over: Partial<Parameters<typeof createSchedule>[0]> = {}) => createSchedule({ id: "s1", template: tpl, siteId: "site", siteTimezone: "Africa/Cairo", assigneeId: "u1", frequency: "daily", startDate: "2026-11-28", dueOffsetHours: 18, actor: "admin", ...over })
const code = (fn: () => unknown) => { try { fn() } catch (e) { return (e as ScheduleError).code } }

test("only a published template can be scheduled; retired has its own error", () => {
  assert.equal(code(() => mk({ template: { ...tpl, state: "draft" } })), "schedule_template_not_published")
  assert.equal(code(() => mk({ template: { ...tpl, state: "in_approval" } })), "schedule_template_not_published")
  assert.equal(code(() => mk({ template: { ...tpl, state: "retired" } })), "schedule_template_retired")
  assert.equal(code(() => mk({ timezone: "Mars/Base" })), "schedule_invalid_timezone")
})
test("occurrence dates: daily, weekly, monthly clamps to month end and returns to the start day", () => {
  assert.deepEqual(occurrenceDates("2026-11-29", "daily", 3), ["2026-11-29", "2026-11-30", "2026-12-01"])
  assert.deepEqual(occurrenceDates("2026-11-28", "weekly", 3), ["2026-11-28", "2026-12-05", "2026-12-12"])
  assert.deepEqual(occurrenceDates("2027-01-31", "monthly", 4), ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"])
  assert.deepEqual(occurrenceDates("2028-01-31", "monthly", 2), ["2028-01-31", "2028-02-29"])
})
test("due dates are computed in the site timezone: 23:59 and midnight boundaries", () => {
  const d1 = dueAtFor("2026-11-28", 23 + 59 / 60, "Africa/Cairo")
  assert.equal(d1, "2026-11-28T21:59:00.000Z") // Cairo is UTC+2 in November
  assert.equal(localDateOf(d1, "Africa/Cairo"), "2026-11-28")
  const mid = dueAtFor("2026-11-28", 24, "Africa/Cairo") // local midnight, the next day
  assert.equal(localDateOf(mid, "Africa/Cairo"), "2026-11-29"); assert.equal(mid, "2026-11-28T22:00:00.000Z")
  // the same instant is a different local date elsewhere: the UI must show the site date
  assert.equal(localDateOf(d1, "America/Los_Angeles"), "2026-11-28"); assert.equal(localDateOf("2026-11-28T22:00:00.000Z", "Asia/Tokyo"), "2026-11-29")
})
test("DST: the wall-clock hour stays the same across a change of offset", () => {
  const a = dueAtFor("2026-03-07", 9, "America/New_York"), b = dueAtFor("2026-03-08", 9, "America/New_York"), c = dueAtFor("2026-03-09", 9, "America/New_York")
  assert.equal(a, "2026-03-07T14:00:00.000Z"); assert.equal(b, "2026-03-08T13:00:00.000Z"); assert.equal(c, "2026-03-09T13:00:00.000Z")
  assert.equal(zonedToUtc(2026, 3, 8, 2, 30, "America/New_York") > 0, true) // skipped hour does not throw
  const s = mk({ timezone: "America/New_York", startDate: "2026-03-07", dueOffsetHours: 9, count: 3 })
  assert.deepEqual(s.occurrences.map((o) => localDateOf(o.dueAt, "America/New_York")), ["2026-03-07", "2026-03-08", "2026-03-09"])
})
test("idempotent: generating again adds nothing; uniqueness is (schedule, due_at)", () => {
  const s = mk({ count: 4 }); const again = generateMore(generateMore(s, 4), 4)
  assert.equal(again.occurrences.length, 4); assert.equal(new Set(again.occurrences.map((o) => o.dueAt)).size, 4)
  assert.equal(generateMore(s, 6).occurrences.length, 6)
})
test("overdue is derived and clears when done", () => {
  const s = mk({ count: 2, startDate: "2026-01-01" }); const now = Date.parse("2026-06-01T00:00:00Z")
  assert.equal(overdueCount(s, now), 2)
  const done = { ...s, occurrences: s.occurrences.map((o, i) => i === 0 ? { ...o, status: "done" as const } : o) }
  assert.equal(overdueCount(done, now), 1); assert.equal(isOverdueOccurrence(done.occurrences[0], now), false)
})
test("reassign keeps both assignees in history; cancel keeps past, needs a reason, deletes nothing", () => {
  let s: Schedule = mk({ count: 3, startDate: "2026-11-28" })
  s = reassign(s, s.occurrences[1].id, "u2", "admin")
  assert.deepEqual(s.occurrences[1].assignmentHistory.map((h) => h.assigneeId), ["u1", "u2"]); assert.equal(s.occurrences[1].assigneeId, "u2")
  assert.equal(code(() => cancel(s, "series", "no", "admin")), "schedule_reason_required")
  const now = Date.parse(s.occurrences[1].dueAt)
  const c = cancel(s, "series", "Site closed for works", "admin", now)
  assert.equal(c.occurrences.length, 3); assert.deepEqual(c.occurrences.map((o) => o.status), ["open", "cancelled", "cancelled"]); assert.equal(c.status, "cancelled")
  assert.equal(c.audit.at(-1)!.reason, "Site closed for works")
  const one = cancel(s, { occurrenceId: s.occurrences[2].id }, "Not needed this week", "admin"); assert.deepEqual(one.occurrences.map((o) => o.status), ["open", "open", "cancelled"])
  assert.equal(code(() => reassign(one, one.occurrences[2].id, "u3", "admin")), "occurrence_not_open")
})
test("pinning: Use latest version changes new occurrences only; mandatory upgrade only when not started", () => {
  const s = mk({ count: 2 }); const v2 = { ...tpl, version: 2 }
  const up = upgradeToLatest(s, v2, "admin")
  assert.equal(up.pinnedVersion, 2); assert.deepEqual(up.occurrences.map((o) => o.templateVersion), [1, 1])
  assert.deepEqual(generateMore({ ...up, startDate: "2026-11-28" }, 3, up.pinnedVersion).occurrences.map((o) => o.templateVersion), [1, 1, 2])
  assert.equal(code(() => upgradeToLatest(up, v2, "admin")), "schedule_already_latest")
  assert.deepEqual(upgradeToLatest(s, v2, "admin", { mandatory: true }).occurrences.map((o) => o.templateVersion), [2, 2])
  assert.equal(code(() => upgradeToLatest({ ...s, started: true }, v2, "admin", { mandatory: true })), "schedule_upgrade_not_allowed")
  assert.equal(code(() => upgradeToLatest(s, { ...v2, state: "retired" }, "admin")), "schedule_template_not_published")
})

test("Cairo spring forward 2026-04-24: a skipped wall time moves forward by the gap", () => {
  assert.equal(dueAtFor("2026-04-24", 0, "Africa/Cairo"), "2026-04-23T22:00:00.000Z") // 01:00 local, same day
  assert.equal(dueAtFor("2026-04-24", 0.5, "Africa/Cairo"), "2026-04-23T22:30:00.000Z") // 01:30 local
  assert.equal(dueAtFor("2026-04-23", 24, "Africa/Cairo"), "2026-04-23T22:00:00.000Z")
  for (const h of [0, 0.5, 1]) assert.equal(localDateOf(dueAtFor("2026-04-24", h, "Africa/Cairo"), "Africa/Cairo"), "2026-04-24")
  assert.equal(dueAtFor("2026-04-25", 0, "Africa/Cairo"), "2026-04-24T21:00:00.000Z") // normal day, UTC+3
})
test("Cairo fall back (last Thursday of October 2026): a repeated wall time uses the first occurrence", () => {
  assert.equal(dueAtFor("2026-10-29", 23.5, "Africa/Cairo"), "2026-10-29T20:30:00.000Z") // 23:30 occurs twice on this day: first occurrence is still UTC+3
  assert.equal(localDateOf(dueAtFor("2026-10-29", 0, "Africa/Cairo"), "Africa/Cairo"), "2026-10-29")
  assert.equal(dueAtFor("2026-11-02", 9, "Africa/Cairo"), "2026-11-02T07:00:00.000Z")
})
test("New York fall back 2026-11-01 01:30 happens twice: first occurrence (EDT)", () => assert.equal(dueAtFor("2026-11-01", 1.5, "America/New_York"), "2026-11-01T05:30:00.000Z"))
test("cancelled series and retired template do not generate", () => {
  const s = mk({ count: 2 }); const c = cancel(s, "series", "Site closed", "admin", 0)
  assert.equal(generateMore(c, 6), c)
  assert.equal(generateMore(s, 6, s.pinnedVersion, { ...tpl, state: "retired" }), s)
})
test("bad numbers and dates give ScheduleError, not RangeError", () => {
  for (const [bad, expected] of [[{ dueOffsetHours: -1, startDate: "2026-11-28" }, "schedule_invalid_offset"], [{ dueOffsetHours: 49, startDate: "2026-11-28" }, "schedule_invalid_offset"], [{ dueOffsetHours: NaN, startDate: "2026-11-28" }, "schedule_invalid_offset"], [{ dueOffsetHours: 5, startDate: "2026-02-30" }, "schedule_invalid_start"], [{ dueOffsetHours: 5, startDate: "28/11/2026" }, "schedule_invalid_start"], [{ dueOffsetHours: 5, startDate: "2026-11-28", count: 0 }, "schedule_invalid_count"], [{ dueOffsetHours: 5, startDate: "2026-11-28", count: 32 }, "schedule_invalid_count"]] as const)
    assert.equal(code(() => checkInput(bad)), expected)
  assert.equal(code(() => mk({ dueOffsetHours: 50 })), "schedule_invalid_offset"); assert.equal(code(() => checkInput({ dueOffsetHours: 48, startDate: "2026-11-28", count: 31 })), undefined)
})

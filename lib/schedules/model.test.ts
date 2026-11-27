import test from "node:test"
import assert from "node:assert/strict"
import { SCHEDULE_ERROR_CODES, cancel, checkInput, createSchedule, dueAtFor, generateMore, isOverdueOccurrence, localDateOf, occurrenceDates, overdueCount, reassign, ScheduleError, upgradeToLatest, zonedToUtc, type Schedule } from "./model.ts"

const NOW = Date.parse("2026-11-20T10:00:00Z")
const tpl = { id: "t", version: 1, state: "published" as const }
const mk = (over: Partial<Parameters<typeof createSchedule>[0]> = {}) => createSchedule({ id: "s1", template: tpl, siteId: "site", siteTimezone: "Africa/Cairo", assigneeId: "u1", frequency: "daily", startDate: "2026-11-28", dueAfterDays: 0, actor: "admin", now: NOW, ...over })
const code = (fn: () => unknown) => { try { fn() } catch (e) { return (e as ScheduleError).code } }

test("only a published template; retired has its own error; bad timezone; past start is an error", () => {
  assert.equal(code(() => mk({ template: { ...tpl, state: "draft" } })), "template_not_published")
  assert.equal(code(() => mk({ template: { ...tpl, state: "in_approval" } })), "template_not_published")
  assert.equal(code(() => mk({ template: { ...tpl, state: "retired" } })), "template_retired")
  assert.equal(code(() => mk({ timezone: "Mars/Base" })), "schedule_timezone_invalid")
  assert.equal(code(() => mk({ startDate: "2026-11-19" })), "schedule_start_in_past")
  assert.equal(code(() => mk({ startDate: "2026-11-20" })), undefined) // today is allowed
})
test("past start is judged by the date in the schedule timezone, not UTC", () => {
  const lateUtc = Date.parse("2026-11-20T23:30:00Z") // already Nov 21 in Cairo (UTC+2)
  assert.equal(code(() => mk({ now: lateUtc, startDate: "2026-11-20" })), "schedule_start_in_past")
  assert.equal(code(() => mk({ now: lateUtc, startDate: "2026-11-21" })), undefined)
})
test("occurrence dates: daily, weekly, monthly clamps, yearly, with an interval", () => {
  assert.deepEqual(occurrenceDates("2026-11-29", "daily", 3), ["2026-11-29", "2026-11-30", "2026-12-01"])
  assert.deepEqual(occurrenceDates("2026-11-28", "weekly", 3), ["2026-11-28", "2026-12-05", "2026-12-12"])
  assert.deepEqual(occurrenceDates("2027-01-31", "monthly", 4), ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"])
  assert.deepEqual(occurrenceDates("2028-01-31", "monthly", 2), ["2028-01-31", "2028-02-29"])
  assert.deepEqual(occurrenceDates("2028-02-29", "yearly", 3), ["2028-02-29", "2029-02-28", "2030-02-28"])
  assert.deepEqual(occurrenceDates("2026-11-28", "daily", 3, 2), ["2026-11-28", "2026-11-30", "2026-12-02"])
  assert.deepEqual(occurrenceDates("2026-11-28", "weekly", 2, 52), ["2026-11-28", "2027-11-27"])
  assert.deepEqual(occurrenceDates("2026-01-31", "monthly", 3, 2), ["2026-01-31", "2026-03-31", "2026-05-31"])
})
test("due = END of (date + due_after_days) in the schedule timezone", () => {
  assert.equal(dueAtFor("2026-11-28", 0, "Africa/Cairo"), "2026-11-28T22:00:00.000Z") // local midnight starting Nov 29 (UTC+2)
  assert.equal(localDateOf("2026-11-28T21:59:59.000Z", "Africa/Cairo"), "2026-11-28"); assert.equal(localDateOf("2026-11-28T22:00:00.000Z", "Africa/Cairo"), "2026-11-29")
  assert.equal(dueAtFor("2026-11-28", 2, "Africa/Cairo"), "2026-11-30T22:00:00.000Z") // end of Nov 30
  assert.equal(dueAtFor("2026-03-07", 0, "America/New_York"), "2026-03-08T05:00:00.000Z"); assert.equal(dueAtFor("2026-03-08", 0, "America/New_York"), "2026-03-09T04:00:00.000Z") // DST day is 23h
})
test("Cairo spring forward 2026-04-24: the end of Apr 23 (a nonexistent midnight) moves forward by the gap", () => {
  assert.equal(dueAtFor("2026-04-23", 0, "Africa/Cairo"), "2026-04-23T22:00:00.000Z") // 01:00 local Apr 24
  assert.equal(localDateOf(dueAtFor("2026-04-23", 0, "Africa/Cairo"), "Africa/Cairo"), "2026-04-24")
  assert.equal(dueAtFor("2026-04-24", 0, "Africa/Cairo"), "2026-04-24T21:00:00.000Z") // normal midnight, UTC+3
  assert.equal(zonedToUtc(2026, 4, 24, 0, 30, "Africa/Cairo"), Date.parse("2026-04-23T22:30:00Z")) // 00:30 does not exist -> 01:30
})
test("fall back: a repeated wall time uses the first occurrence", () => {
  assert.equal(zonedToUtc(2026, 10, 29, 23, 30, "Africa/Cairo"), Date.parse("2026-10-29T20:30:00Z")) // UTC+3 first
  assert.equal(zonedToUtc(2026, 11, 1, 1, 30, "America/New_York"), Date.parse("2026-11-01T05:30:00Z")) // EDT first
})
test("idempotent: generating again adds nothing; past dates are never regenerated", () => {
  const s = mk({ count: 4 }); const again = generateMore(generateMore(s, 4, 1, undefined, NOW), 4, 1, undefined, NOW)
  assert.equal(again.occurrences.length, 4); assert.equal(new Set(again.occurrences.map((o) => o.dueAt)).size, 4)
  assert.equal(generateMore(s, 6, 1, undefined, NOW).occurrences.length, 6)
  const gone = { ...s, occurrences: s.occurrences.slice(2) } // two removed on the server side
  assert.equal(generateMore(gone, 4, 1, undefined, Date.parse("2026-11-30T10:00:00Z")).occurrences.length, 2) // 28th and 29th are past: not recreated
})
test("overdue is derived at the end of the due date and clears when done", () => {
  const s = mk({ count: 2 })
  assert.equal(overdueCount(s, Date.parse("2026-11-28T21:59:00Z")), 0); assert.equal(overdueCount(s, Date.parse("2026-11-28T22:00:01Z")), 1)
  const now = Date.parse("2027-06-01T00:00:00Z"); assert.equal(overdueCount(s, now), 2)
  const done = { ...s, occurrences: s.occurrences.map((o, i) => i === 0 ? { ...o, status: "done" as const } : o) }
  assert.equal(overdueCount(done, now), 1); assert.equal(isOverdueOccurrence(done.occurrences[0], now), false)
})
test("reassign keeps both assignees in history; cancel keeps past, needs a reason, deletes nothing", () => {
  let s: Schedule = mk({ count: 3 })
  s = reassign(s, s.occurrences[1].id, "u2", "admin")
  assert.deepEqual(s.occurrences[1].assignmentHistory.map((h) => h.assigneeId), ["u1", "u2"]); assert.equal(s.occurrences[1].assigneeId, "u2")
  assert.equal(code(() => cancel(s, "series", "no", "admin")), "reason_too_short")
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
  assert.deepEqual(generateMore(up, 3, up.pinnedVersion, undefined, NOW).occurrences.map((o) => o.templateVersion), [1, 1, 2])
  assert.equal(code(() => upgradeToLatest(up, v2, "admin")), "schedule_already_latest")
  assert.deepEqual(upgradeToLatest(s, v2, "admin", { mandatory: true }).occurrences.map((o) => o.templateVersion), [2, 2])
  assert.equal(code(() => upgradeToLatest({ ...s, started: true }, v2, "admin", { mandatory: true })), "schedule_upgrade_not_allowed")
  assert.equal(code(() => upgradeToLatest(s, { ...v2, state: "retired" }, "admin")), "template_not_published")
})
test("cancelled series and retired template do not generate", () => {
  const s = mk({ count: 2 }); const c = cancel(s, "series", "Site closed", "admin", 0)
  assert.equal(generateMore(c, 6, 1, undefined, NOW), c)
  assert.equal(generateMore(s, 6, 1, { ...tpl, state: "retired" }, NOW), s)
})
test("own error codes for bad due days, start date, count and interval (not RangeError)", () => {
  for (const [bad, expected] of [[{ dueAfterDays: -1, startDate: "2026-11-28" }, "schedule_invalid_due"], [{ dueAfterDays: 366, startDate: "2026-11-28" }, "schedule_invalid_due"], [{ dueAfterDays: 1.5, startDate: "2026-11-28" }, "schedule_invalid_due"], [{ dueAfterDays: NaN, startDate: "2026-11-28" }, "schedule_invalid_due"],
    [{ dueAfterDays: 1, startDate: "2026-02-30" }, "schedule_invalid_start"], [{ dueAfterDays: 1, startDate: "28/11/2026" }, "schedule_invalid_start"],
    [{ dueAfterDays: 1, startDate: "2026-11-28", count: 0 }, "schedule_invalid_count"], [{ dueAfterDays: 1, startDate: "2026-11-28", count: 32 }, "schedule_invalid_count"],
    [{ dueAfterDays: 1, startDate: "2026-11-28", interval: 0 }, "schedule_invalid_interval"], [{ dueAfterDays: 1, startDate: "2026-11-28", interval: 53 }, "schedule_invalid_interval"]] as const)
    assert.equal(code(() => checkInput(bad)), expected)
  assert.equal(code(() => checkInput({ dueAfterDays: 365, startDate: "2026-11-28", count: 31, interval: 52 })), undefined)
})

test("occurrence label is the due DATE (occurrence date + days), not the date of the due instant; overdue uses the same instant", () => {
  for (const days of [0, 2]) {
    const s = mk({ timezone: "Africa/Cairo", startDate: "2026-04-22", frequency: "daily", count: 4, dueAfterDays: days, now: Date.parse("2026-04-01T00:00:00Z") })
    assert.deepEqual(s.occurrences.map((o) => o.dueDate), occurrenceDates("2026-04-22", "daily", 4).map((d) => { const x = new Date(Date.parse(d + "T00:00:00Z") + days * 86_400_000); return x.toISOString().slice(0, 10) }))
  }
  const gap = mk({ timezone: "Africa/Cairo", startDate: "2026-04-23", count: 1, dueAfterDays: 0, now: Date.parse("2026-04-01T00:00:00Z") }).occurrences[0]
  assert.equal(gap.dueDate, "2026-04-23"); assert.equal(gap.dueAt, "2026-04-23T22:00:00.000Z") // the instant is 01:00 on Apr 24 local
  assert.equal(isOverdueOccurrence(gap, Date.parse("2026-04-23T21:59:59Z")), false); assert.equal(isOverdueOccurrence(gap, Date.parse("2026-04-23T22:00:01Z")), true)
})
test("every error code has EN and AR text (names tied to the DB list)", async () => {
  const { scheduleError } = await import("./messages.ts")
  for (const c of SCHEDULE_ERROR_CODES) for (const l of ["en", "ar"] as const) assert.ok(scheduleError(c, l).length > 3, `${c} ${l}`)
})

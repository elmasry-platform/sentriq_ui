import test from "node:test"
import assert from "node:assert/strict"
import { CREATABLE_FREQUENCIES, SCHEDULE_ERROR_CODES, CLIENT_SCHEDULE_ERROR_CODES, cancel, createSchedule, dueAtFor, isOverdueOccurrence, localDateOf, occurrenceDates, overdueCount, reassign, ScheduleError, upgradeToLatest, zonedToUtc, type Schedule } from "./model.ts"

const NOW = Date.parse("2026-11-20T10:00:00Z")
const tpl = { id: "t", version: 1, state: "published" as const }
const mk = (over: Partial<Parameters<typeof createSchedule>[0]> = {}) => createSchedule({ id: "s1", template: { ...tpl, title: "T" }, siteId: "site", siteTimezone: "Africa/Cairo", assigneeId: "u1", frequency: "daily", startDate: "2026-11-28", dueAfterDays: 0, actor: "admin", title: "T", now: NOW, ...over })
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
test("generation: only the next 30 days from today, none before today, none after the end date", () => {
  const s = mk({ startDate: "2026-11-20", now: NOW }) // daily from today
  assert.equal(s.occurrences.length, 31); assert.equal(s.occurrences[0].localDate, "2026-11-20"); assert.equal(s.occurrences.at(-1)!.localDate, "2026-12-20")
  assert.equal(mk({ startDate: "2026-11-28" }).occurrences[0].localDate, "2026-11-28")
  assert.equal(mk({ startDate: "2026-11-20", endDate: "2026-11-22" }).occurrences.length, 3)
  assert.equal(mk({ startDate: "2027-03-01" }).occurrences.length, 0) // starts beyond the horizon
  assert.equal(new Set(s.occurrences.map((o) => o.dueAt)).size, s.occurrences.length)
})
test("overdue is derived at the end of the due date and clears when done", () => {
  const s = mk({ startDate: "2026-11-28", endDate: "2026-11-29" })
  assert.equal(overdueCount(s, Date.parse("2026-11-28T21:59:00Z")), 0); assert.equal(overdueCount(s, Date.parse("2026-11-28T22:00:01Z")), 1)
  const now = Date.parse("2027-06-01T00:00:00Z"); assert.equal(overdueCount(s, now), 2)
  const done = { ...s, occurrences: s.occurrences.map((o, i) => i === 0 ? { ...o, status: "done" as const } : o) }
  assert.equal(overdueCount(done, now), 1); assert.equal(isOverdueOccurrence(done.occurrences[0], now), false)
})
test("reassign: whole schedule, untouched future drafts only; not your own; not the same inspector; revision checked", () => {
  let s: Schedule = mk({ startDate: "2026-11-20", endDate: "2026-11-24", now: NOW }) // today is Nov 20
  s = { ...s, occurrences: s.occurrences.map((o, i) => i === 2 ? { ...o, touched: true } : o) }
  const r = reassign(s, "u2", "admin", { now: NOW, expectedRevision: 1 })
  assert.equal(r.assigneeId, "u2"); assert.equal(r.revision, 2)
  assert.deepEqual(r.occurrences.map((o) => o.assigneeId), ["u2", "u2", "u1", "u2", "u2"]) // the touched draft stays with u1
  assert.equal(code(() => reassign(s, "u2", "u1", { now: NOW })), "cannot_reassign_own_schedule")
  assert.equal(code(() => reassign(s, "u1", "admin", { now: NOW })), "inspector_unchanged")
  assert.equal(code(() => reassign(s, "u2", "admin", { now: NOW, expectedRevision: 5 })), "schedule_revision_conflict")
  const past = reassign(s, "u2", "admin", { now: Date.parse("2026-11-22T10:00:00Z") }) // Nov 20 and 21 are before today
  assert.deepEqual(past.occurrences.map((o) => o.assigneeId), ["u1", "u1", "u1", "u2", "u2"])
})
test("cancel: whole series, reason of 5 characters without spaces, untouched drafts from today only, touched and past stay", () => {
  let s: Schedule = mk({ startDate: "2026-11-20", endDate: "2026-11-24", now: NOW })
  s = { ...s, occurrences: s.occurrences.map((o, i) => i === 3 ? { ...o, touched: true } : o) }
  assert.equal(code(() => cancel(s, "no", "admin", { now: NOW })), "reason_too_short")
  assert.equal(code(() => cancel(s, "a b c d", "admin", { now: NOW })), "reason_too_short") // 4 non-space characters
  assert.equal(code(() => cancel(s, "     ", "admin", { now: NOW })), "reason_too_short")
  const c = cancel(s, "Site closed for works", "admin", { now: Date.parse("2026-11-21T10:00:00Z"), expectedRevision: 1 })
  assert.equal(c.occurrences.length, 5); assert.deepEqual(c.occurrences.map((o) => o.status), ["open", "cancelled", "cancelled", "open", "cancelled"]) // Nov 20 is past, Nov 23 touched
  assert.equal(c.status, "cancelled"); assert.equal(c.revision, 2); assert.equal(c.audit.at(-1)!.reason, "Site closed for works")
  assert.deepEqual(c.occurrences.filter((o) => o.status === "cancelled").map((o) => [o.cancelReason, o.cancelledOn]), [["Site closed for works", "2026-11-21"], ["Site closed for works", "2026-11-21"], ["Site closed for works", "2026-11-21"]]) // kept, not deleted; reason and date on each
  assert.equal(c.occurrences.filter((o) => o.status !== "cancelled").every((o) => o.cancelReason === undefined && o.cancelledOn === undefined), true) // started or past: untouched
  assert.equal(code(() => cancel(c, "Site closed again", "admin", { now: NOW })), "schedule_already_cancelled")
  assert.equal(code(() => reassign(c, "u2", "admin", { now: NOW })), "schedule_already_cancelled")
  assert.equal(code(() => cancel(s, "Site closed for works", "admin", { now: NOW, expectedRevision: 9 })), "schedule_revision_conflict")
})
test("pinning: Use latest version changes the schedule version only; unchanged, retired and unpublished are refused", () => {
  const s = mk({ startDate: "2026-11-28", endDate: "2026-11-29" }); const v2 = { ...tpl, version: 2 }
  const up = upgradeToLatest(s, v2, "admin", { expectedRevision: 1 })
  assert.equal(up.pinnedVersion, 2); assert.equal(up.revision, 2); assert.deepEqual(up.occurrences.map((o) => o.templateVersion), [1, 1])
  assert.equal(code(() => upgradeToLatest(up, v2, "admin")), "schedule_version_unchanged")
  assert.equal(code(() => upgradeToLatest(s, { ...v2, state: "retired" }, "admin")), "template_retired")
  assert.equal(code(() => upgradeToLatest(s, { ...v2, state: "draft" }, "admin")), "template_not_published")
  assert.equal(code(() => upgradeToLatest(s, v2, "admin", { expectedRevision: 3 })), "schedule_revision_conflict")
})
test("own error codes for frequency, interval, due days, title, end date, start date", () => {
  for (const [bad, expected] of [[{ dueAfterDays: -1 }, "schedule_due_days_invalid"], [{ dueAfterDays: 366 }, "schedule_due_days_invalid"], [{ dueAfterDays: 1.5 }, "schedule_due_days_invalid"],
    [{ interval: 0 }, "schedule_interval_invalid"], [{ interval: 53 }, "schedule_interval_invalid"], [{ interval: 1.5 }, "schedule_interval_invalid"],
    [{ frequency: "hourly" as never }, "schedule_frequency_invalid"], [{ title: "   " }, "schedule_title_invalid"], [{ title: "x".repeat(201) }, "schedule_title_invalid"],
    [{ endDate: "2026-11-27" }, "schedule_end_before_start"], [{ startDate: "2026-02-30" }, "start_date_missing"], [{ startDate: "28/11/2026" }, "start_date_missing"]] as const)
    assert.equal(code(() => mk({ title: "Weekly check", ...bad })), expected, JSON.stringify(bad))
  assert.equal(code(() => mk({ dueAfterDays: 365, interval: 52, title: "x".repeat(200) })), undefined)
  assert.equal(mk({ title: undefined }).title, "T") // defaults to the template title (mock only; the real call needs a title)
})
test("reviewer cannot be the inspector (create and reassign)", () => {
  assert.equal(code(() => mk({ reviewerId: "u1" })), "reviewer_same_as_inspector"); assert.equal(code(() => mk({ reviewerId: "u2" })), undefined)
  assert.equal(code(() => reassign(mk({ reviewerId: "u2" }), "u2", "admin")), "reviewer_same_as_inspector")
})
test("the code list is exactly the 069 v3 list", () => {
  assert.deepEqual([...SCHEDULE_ERROR_CODES].sort(), ["cannot_reassign_own_schedule", "inspector_no_site_access", "inspector_unchanged", "insufficient_privilege", "reason_too_short", "reviewer_not_in_tenant", "reviewer_same_as_inspector", "schedule_already_cancelled", "schedule_due_days_invalid", "schedule_end_before_start", "schedule_frequency_invalid", "schedule_interval_invalid", "schedule_not_found", "schedule_revision_conflict", "schedule_start_in_past", "schedule_timezone_invalid", "schedule_title_invalid", "schedule_version_unchanged", "template_not_published", "template_retired"])
  for (const old of ["schedule_invalid_start", "schedule_invalid_count", "schedule_invalid_due", "schedule_invalid_interval", "schedule_upgrade_not_allowed", "schedule_already_latest", "occurrence_not_open"]) assert.ok(!(SCHEDULE_ERROR_CODES as readonly string[]).includes(old))
})

test("occurrence label is the due DATE (occurrence date + days), not the date of the due instant; overdue uses the same instant", () => {
  for (const days of [0, 2]) {
    const s = mk({ timezone: "Africa/Cairo", startDate: "2026-04-22", frequency: "daily", endDate: "2026-04-25", dueAfterDays: days, now: Date.parse("2026-04-01T00:00:00Z") })
    assert.deepEqual(s.occurrences.map((o) => o.dueDate), occurrenceDates("2026-04-22", "daily", 4).map((d) => { const x = new Date(Date.parse(d + "T00:00:00Z") + days * 86_400_000); return x.toISOString().slice(0, 10) }))
  }
  const gap = mk({ timezone: "Africa/Cairo", startDate: "2026-04-23", endDate: "2026-04-23", dueAfterDays: 0, now: Date.parse("2026-04-01T00:00:00Z") }).occurrences[0]
  assert.equal(gap.dueDate, "2026-04-23"); assert.equal(gap.dueAt, "2026-04-23T22:00:00.000Z") // the instant is 01:00 on Apr 24 local
  assert.equal(isOverdueOccurrence(gap, Date.parse("2026-04-23T21:59:59Z")), false); assert.equal(isOverdueOccurrence(gap, Date.parse("2026-04-23T22:00:01Z")), true)
})
test("every error code has EN and AR text (names tied to the DB list)", async () => {
  const { scheduleError } = await import("./messages.ts")
  for (const c of [...SCHEDULE_ERROR_CODES, ...CLIENT_SCHEDULE_ERROR_CODES]) for (const l of ["en", "ar"] as const) assert.ok(scheduleError(c, l).length > 3, `${c} ${l}`)
})

test("yearly is hidden: not offered, new yearly schedules are refused, the date math for existing ones stays", () => {
  assert.deepEqual([...CREATABLE_FREQUENCIES], ["daily", "weekly", "monthly"])
  assert.throws(() => mk({ frequency: "yearly" as never }), (e: unknown) => e instanceof ScheduleError && e.code === "schedule_frequency_invalid")
  assert.deepEqual(occurrenceDates("2028-02-29", "yearly", 2), ["2028-02-29", "2029-02-28"])
})

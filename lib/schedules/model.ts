// M07 scheduling: UI preview logic only, mock only. The server owns generation, uniqueness, timezone math and audit.
// Rules below follow the 069 v3 patch (supabase/migrations/202611250069_hse_scheduling.sql, as attached by Main), read by me, NOT run against a database:
// frequencies daily/weekly/monthly/yearly, interval 1 to 52, due after 0 to 365 days, generation horizon 30 days from today in the schedule timezone,
// one series cancel (no cancel-one, no generate-more, no count), cancel and reassign act only on UNTOUCHED drafts from today on,
// a manager cannot reassign their own schedule, every change checks the schedule revision.
import { charCount } from "../inspections/policy.ts"

export const FREQUENCIES = ["daily", "weekly", "monthly", "yearly"] as const
/** Mohamed 28 Nov: yearly is hidden in the UI and cannot be created until the requirement is approved. Existing yearly schedules and the date math stay (no data or structure is removed). */
export const CREATABLE_FREQUENCIES = ["daily", "weekly", "monthly"] as const
export const MAX_INTERVAL = 52
export type Frequency = typeof FREQUENCIES[number]
export const HORIZON_DAYS = 30   // 069: private.schedule_generate looks 30 days ahead of today
export const MIN_SCHEDULE_REASON = 5 // 069: at least 5 characters without spaces (schedule_reason_ok)

/** The error names api.schedule_* raise in 069 v3 (from the migration text). reviewer_same_as_inspector (22023) was added to 069 final by DE (told by Main; the final patch is not read by me yet). */
export const SCHEDULE_ERROR_CODES = ["insufficient_privilege", "schedule_timezone_invalid", "schedule_frequency_invalid", "schedule_interval_invalid", "schedule_due_days_invalid", "schedule_title_invalid", "schedule_start_in_past", "schedule_end_before_start", "template_retired", "template_not_published", "inspector_no_site_access", "reviewer_not_in_tenant", "schedule_not_found", "schedule_revision_conflict", "schedule_already_cancelled", "reason_too_short", "cannot_reassign_own_schedule", "inspector_unchanged", "schedule_version_unchanged", "reviewer_same_as_inspector"] as const
export type ServerScheduleErrorCode = typeof SCHEDULE_ERROR_CODES[number]
/** Checked on the device before anything is sent; the server never sees it (a typed date picker cannot send a non-date). */
export const CLIENT_SCHEDULE_ERROR_CODES = ["start_date_missing", "forbidden", "busy"] as const // forbidden and busy come from the API layer (named by Backend via Main), not from 069 itself
export type ScheduleErrorCode = ServerScheduleErrorCode | typeof CLIENT_SCHEDULE_ERROR_CODES[number]
export class ScheduleError extends Error { readonly code: ScheduleErrorCode; constructor(code: ScheduleErrorCode) { super(code); this.code = code } }

export type TemplateRef = { id: string; version: number; state: "draft" | "in_approval" | "published" | "retired" }
export type Occurrence = { id: string; scheduleId: string; localDate: string; dueAt: string; dueDate: string /* local date shown as "due on" = occurrence date + due days. dueAt is the START of the next day (the server stores 1 microsecond less), so never derive the label from it */; assigneeId: string; templateVersion: number; status: "open" | "done" | "cancelled"
  /** The generated draft was touched (answers, a finding, history or evidence). Cancel and reassign leave touched drafts alone. */ touched: boolean
  /** Set when the series cancel turned this empty future draft into Cancelled (not deleted): the reason and the local cancel date. */ cancelReason?: string; cancelledOn?: string }
export type Schedule = {
  id: string; title: string; templateId: string; pinnedVersion: number; siteId: string; assigneeId: string; frequency: Frequency
  startDate: string        // YYYY-MM-DD in the schedule timezone
  endDate?: string
  reviewerId?: string      // optional reviewer (a company member)
  dueAfterDays: number     // due is the END of (occurrence date + dueAfterDays) in the schedule timezone
  interval: number         // every N days/weeks/months/years, 1..52
  timezone: string         // IANA; default is the site's
  status: "active" | "cancelled"
  revision: number         // every change sends the revision it saw; a mismatch is schedule_revision_conflict
  occurrences: Occurrence[]
  audit: { at: string; by: string; type: string; reason?: string }[]
}

export function validTimezone(tz: string) { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true } catch { return false } }

const parts = (utcMs: number, tz: string) => {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
  const o: Record<string, number> = {}; for (const p of f.formatToParts(new Date(utcMs))) if (p.type !== "literal") o[p.type] = Number(p.value)
  return o
}
const offsetAt = (utcMs: number, tz: string) => { const p = parts(utcMs, tz); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(utcMs / 1000) * 1000 }
/** Wall clock in a timezone -> UTC instant. Rule for the two DST edge cases:
 *  - skipped wall time (spring forward, e.g. Cairo 2026-04-24 00:00 does not exist): move FORWARD by the gap, so 00:00 becomes 01:00 the same local day;
 *  - repeated wall time (fall back): use the FIRST occurrence. */
export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, tz: string): number {
  const asUtc = Date.UTC(y, mo - 1, d, h, mi)
  const offsets = [...new Set([offsetAt(asUtc - 36 * 3_600_000, tz), offsetAt(asUtc + 36 * 3_600_000, tz)])]
  const valid = offsets.map((o) => asUtc - o).filter((utc) => { const p = parts(utc, tz); return p.year === y && p.month === mo && p.day === d && p.hour === h && p.minute === mi })
  if (valid.length) return Math.min(...valid)
  return asUtc - Math.min(...offsets) // gap: the offset before the change is the smaller one when clocks go forward
}
const pad = (n: number) => String(n).padStart(2, "0")
const ymd = (ms: number) => { const x = new Date(ms); return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate() } }
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

/** Local calendar dates of the occurrences, never 24-hour jumps (DST safe). Monthly keeps the start day and clamps to the month end. */
export function occurrenceDates(startDate: string, frequency: Frequency, count: number, interval = 1): string[] {
  const [y0, m0, d0] = startDate.split("-").map(Number); const out: string[] = []
  for (let i = 0; i < count; i++) {
    const n = i * interval
    if (frequency === "monthly" || frequency === "yearly") { const idx = m0 - 1 + (frequency === "yearly" ? n * 12 : n), y = y0 + Math.floor(idx / 12), m = (idx % 12) + 1; out.push(`${y}-${pad(m)}-${pad(Math.min(d0, daysInMonth(y, m)))}`) }
    else { const t = ymd(Date.UTC(y0, m0 - 1, d0 + n * (frequency === "weekly" ? 7 : 1))); out.push(`${t.y}-${pad(t.m)}-${pad(t.d)}`) }
  }
  return out
}
/** DE rule: due = END of (date + dueAfterDays) in the timezone, that is local midnight at the start of the next day.
 *  A local midnight that does not exist moves forward by the gap (zonedToUtc). */
export function dueDateFor(date: string, dueAfterDays: number): string { const [y, m, d] = date.split("-").map(Number); const t = ymd(Date.UTC(y, m - 1, d + dueAfterDays)); return `${t.y}-${pad(t.m)}-${pad(t.d)}` }
export function dueAtFor(date: string, dueAfterDays: number, tz: string): string {
  const [y, m, d] = date.split("-").map(Number)
  const t = ymd(Date.UTC(y, m - 1, d + dueAfterDays + 1))
  return new Date(zonedToUtc(t.y, t.m, t.d, 0, 0, tz)).toISOString()
}
/** The day an instant falls on in a timezone: what the user sees as "due on". Server and UI must agree. */
export function localDateOf(iso: string, tz: string): string { const p = parts(Date.parse(iso), tz); return `${p.year}-${pad(p.month)}-${pad(p.day)}` }

export function isOverdueOccurrence(o: Occurrence, now = Date.now()) { return o.status === "open" && Date.parse(o.dueAt) < now }
export function overdueCount(s: Schedule, now = Date.now()) { return s.occurrences.filter((o) => isOverdueOccurrence(o, now)).length }

export const MAX_DUE_DAYS = 365
const addDays = (date: string, n: number) => { const [y, m, d] = date.split("-").map(Number); const t = ymd(Date.UTC(y, m - 1, d + n)); return `${t.y}-${pad(t.m)}-${pad(t.d)}` }
/** Local dates of a schedule from `from` to `until` (inclusive), never before the start or after the end date. Same rule as private.schedule_dates. */
export function scheduleDatesUntil(startDate: string, frequency: Frequency, interval: number, from: string, until: string, endDate?: string): string[] {
  const out: string[] = []
  for (let k = 1; k <= 4001; k++) {
    const d = occurrenceDates(startDate, frequency, k, interval)[k - 1]
    if (d > until || (endDate && d > endDate)) break
    if (d >= from && d >= startDate) out.push(d)
  }
  return out
}
const reasonOk = (reason: string) => charCount(reason.replace(/\s/g, "")) >= MIN_SCHEDULE_REASON

export function createSchedule(input: { id: string; template: TemplateRef & { title?: string }; siteId: string; siteTimezone: string; timezone?: string; assigneeId: string; frequency: Frequency; interval?: number; startDate: string; endDate?: string; reviewerId?: string; dueAfterDays: number; title?: string; actor: string; now?: number }): Schedule {
  // Same order as api.schedule_create.
  const timezone = input.timezone ?? input.siteTimezone
  if (!validTimezone(timezone)) throw new ScheduleError("schedule_timezone_invalid")
  if (!(CREATABLE_FREQUENCIES as readonly string[]).includes(input.frequency)) throw new ScheduleError("schedule_frequency_invalid")
  const interval = input.interval ?? 1
  if (!Number.isInteger(interval) || interval < 1 || interval > MAX_INTERVAL) throw new ScheduleError("schedule_interval_invalid")
  if (!Number.isInteger(input.dueAfterDays) || input.dueAfterDays < 0 || input.dueAfterDays > MAX_DUE_DAYS) throw new ScheduleError("schedule_due_days_invalid")
  const title = (input.title ?? input.template.title ?? "").trim()
  if (charCount(title) < 1 || charCount(title) > 200) throw new ScheduleError("schedule_title_invalid")
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.startDate)
  if (!m || new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) !== input.startDate) throw new ScheduleError("start_date_missing")
  const today = localDateOf(new Date(input.now ?? Date.now()).toISOString(), timezone)
  if (input.startDate < today) throw new ScheduleError("schedule_start_in_past") // a local date in the schedule timezone
  // Server rule (069 final, per DE via Main, errcode 22023): reviewer_same_as_inspector. Checked here first so the person sees it before anything is sent.
  if (input.reviewerId && input.reviewerId === input.assigneeId) throw new ScheduleError("reviewer_same_as_inspector")
  if (input.endDate && input.endDate < input.startDate) throw new ScheduleError("schedule_end_before_start")
  if (input.template.state === "retired") throw new ScheduleError("template_retired")
  if (input.template.state !== "published") throw new ScheduleError("template_not_published")
  const now = new Date(input.now ?? Date.now()).toISOString()
  // The server generates the first 30 days when the schedule is created; a job adds more later (not mocked).
  const occurrences = scheduleDatesUntil(input.startDate, input.frequency, interval, today, addDays(today, HORIZON_DAYS), input.endDate).map((date): Occurrence => {
    const dueAt = dueAtFor(date, input.dueAfterDays, timezone)
    return { id: `${input.id}:${date}`, scheduleId: input.id, localDate: date, dueAt, dueDate: dueDateFor(date, input.dueAfterDays), assigneeId: input.assigneeId, templateVersion: input.template.version, status: "open", touched: false }
  })
  return { id: input.id, title, templateId: input.template.id, pinnedVersion: input.template.version, siteId: input.siteId, assigneeId: input.assigneeId, frequency: input.frequency, interval, startDate: input.startDate, endDate: input.endDate, reviewerId: input.reviewerId, dueAfterDays: input.dueAfterDays, timezone, status: "active", revision: 1, occurrences, audit: [{ at: now, by: input.actor, type: "created" }] }
}

const guard = (s: Schedule, expectedRevision: number | undefined) => {
  if (expectedRevision !== undefined && expectedRevision !== s.revision) throw new ScheduleError("schedule_revision_conflict")
  if (s.status === "cancelled") throw new ScheduleError("schedule_already_cancelled")
}
/** Untouched open drafts from today on: the only ones cancel and reassign act on. */
const movable = (s: Schedule, now: number) => { const today = localDateOf(new Date(now).toISOString(), s.timezone); return (o: Occurrence) => o.status === "open" && !o.touched && o.localDate >= today }

/** Move the schedule and its untouched future drafts to another inspector. A manager who is the current inspector cannot do it (another manager does). */
export function reassign(s: Schedule, assigneeId: string, actor: string, opts: { expectedRevision?: number; now?: number } = {}): Schedule {
  guard(s, opts.expectedRevision)
  if (s.assigneeId === actor) throw new ScheduleError("cannot_reassign_own_schedule")
  if (assigneeId === s.assigneeId) throw new ScheduleError("inspector_unchanged")
  if (s.reviewerId && s.reviewerId === assigneeId) throw new ScheduleError("reviewer_same_as_inspector") // same server rule as in create
  const now = opts.now ?? Date.now(), hit = movable(s, now)
  return { ...s, assigneeId, revision: s.revision + 1, occurrences: s.occurrences.map((o) => hit(o) ? { ...o, assigneeId } : o),
    audit: [...s.audit, { at: new Date(now).toISOString(), by: actor, type: "reassigned" }] }
}
/** Cancel the series. Untouched future drafts from the cancel date become Cancelled (NOT deleted) with the reason and date kept on each; anything started, with answers, evidence or history, and past ones stay as they are. A reason is required. */
export function cancel(s: Schedule, reason: string, actor: string, opts: { expectedRevision?: number; now?: number } = {}): Schedule {
  guard(s, opts.expectedRevision)
  if (!reasonOk(reason)) throw new ScheduleError("reason_too_short")
  const now = opts.now ?? Date.now(), hit = movable(s, now)
  return { ...s, status: "cancelled", revision: s.revision + 1, occurrences: s.occurrences.map((o) => hit(o) ? { ...o, status: "cancelled" as const, cancelReason: reason.trim(), cancelledOn: localDateOf(new Date(now).toISOString(), s.timezone) } : o),
    audit: [...s.audit, { at: new Date(now).toISOString(), by: actor, type: "series_cancelled", reason: reason.trim() }] }
}
/** "Use latest version": new occurrences use the latest version, existing ones keep theirs. No mandatory upgrade in 069. */
export function upgradeToLatest(s: Schedule, latest: TemplateRef, actor: string, opts: { expectedRevision?: number } = {}): Schedule {
  guard(s, opts.expectedRevision)
  if (latest.state === "retired") throw new ScheduleError("template_retired")
  if (latest.state !== "published") throw new ScheduleError("template_not_published")
  if (latest.version <= s.pinnedVersion) throw new ScheduleError("schedule_version_unchanged")
  return { ...s, pinnedVersion: latest.version, revision: s.revision + 1, audit: [...s.audit, { at: new Date().toISOString(), by: actor, type: "upgraded" }] }
}

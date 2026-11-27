// M07 scheduling: UI preview logic only, mock only. The server owns generation, uniqueness (schedule, due_at), timezone math and audit.
// RPC names, frequencies and the timezone rule are NOT confirmed by DE yet: they are constants here (FREQUENCIES, DEFAULT_HORIZON_DAYS).
import { charCount } from "../inspections/policy.ts"

export const FREQUENCIES = ["daily", "weekly", "monthly", "yearly"] as const // DE, 2026-11-28 (names not final until their patch)
export const MAX_INTERVAL = 52
export type Frequency = typeof FREQUENCIES[number]
export const DEFAULT_HORIZON_DAYS = 31   // how far ahead the preview lists occurrences
export const MIN_SCHEDULE_REASON = 5

export const SCHEDULE_ERROR_CODES = ["template_not_published", "template_retired", "schedule_timezone_invalid", "reason_too_short", "schedule_not_found", "schedule_already_cancelled", "schedule_start_in_past", "schedule_invalid_start", "schedule_invalid_count", "schedule_invalid_due", "schedule_invalid_interval", "schedule_upgrade_not_allowed", "schedule_already_latest", "occurrence_not_open"] as const
export type ScheduleErrorCode = typeof SCHEDULE_ERROR_CODES[number]
export class ScheduleError extends Error { readonly code: ScheduleErrorCode; constructor(code: ScheduleErrorCode) { super(code); this.code = code } }

export type TemplateRef = { id: string; version: number; state: "draft" | "in_approval" | "published" | "retired" }
export type Occurrence = { id: string; scheduleId: string; dueAt: string; dueDate: string /* local date shown as "due on" = occurrence date + due days. dueAt is the START of the next day, so never derive the label from it */; assigneeId: string; templateVersion: number; status: "open" | "done" | "cancelled"; assignmentHistory: { assigneeId: string; at: string; by: string }[]; cancelReason?: string }
export type Schedule = {
  id: string; templateId: string; pinnedVersion: number; siteId: string; assigneeId: string; frequency: Frequency
  startDate: string        // YYYY-MM-DD in the schedule timezone
  dueAfterDays: number     // DE: due is the END of (occurrence date + dueAfterDays) in the schedule timezone
  interval: number         // DE: every N days/weeks/months/years, 1..52
  timezone: string         // IANA; default is the site's
  status: "active" | "cancelled"
  mandatoryUpgrade?: boolean
  started: boolean         // an occurrence was started or completed: a mandatory upgrade is then refused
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
/** Plain ScheduleError instead of a raw RangeError for bad numbers or dates. */
export function checkInput(o: { dueAfterDays: number; startDate: string; count?: number; interval?: number }) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(o.startDate)
  const real = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === o.startDate
  if (!real) throw new ScheduleError("schedule_invalid_start")
  if (!Number.isFinite(o.dueAfterDays) || !Number.isInteger(o.dueAfterDays) || o.dueAfterDays < 0 || o.dueAfterDays > MAX_DUE_DAYS) throw new ScheduleError("schedule_invalid_due")
  if (o.interval !== undefined && (!Number.isInteger(o.interval) || o.interval < 1 || o.interval > MAX_INTERVAL)) throw new ScheduleError("schedule_invalid_interval")
  if (o.count !== undefined && (!Number.isInteger(o.count) || o.count < 1 || o.count > DEFAULT_HORIZON_DAYS)) throw new ScheduleError("schedule_invalid_count")
}
export function createSchedule(input: { id: string; template: TemplateRef; siteId: string; siteTimezone: string; timezone?: string; assigneeId: string; frequency: Frequency; interval?: number; startDate: string; dueAfterDays: number; actor: string; count?: number; now?: number }): Schedule {
  if (input.template.state === "retired") throw new ScheduleError("template_retired")
  if (input.template.state !== "published") throw new ScheduleError("template_not_published")
  checkInput(input)
  const timezone = input.timezone ?? input.siteTimezone
  if (!validTimezone(timezone)) throw new ScheduleError("schedule_timezone_invalid")
  // DE: a start date in the past is NOT allowed (compared as a local date in the schedule timezone)
  if (input.startDate < localDateOf(new Date(input.now ?? Date.now()).toISOString(), timezone)) throw new ScheduleError("schedule_start_in_past")
  const now = new Date().toISOString()
  const occurrences = occurrenceDates(input.startDate, input.frequency, input.count ?? 4, input.interval ?? 1).map((date): Occurrence => {
    const dueAt = dueAtFor(date, input.dueAfterDays, timezone)
    return { id: `${input.id}:${dueAt}`, scheduleId: input.id, dueAt, dueDate: dueDateFor(date, input.dueAfterDays), assigneeId: input.assigneeId, templateVersion: input.template.version, status: "open", assignmentHistory: [{ assigneeId: input.assigneeId, at: now, by: input.actor }] }
  })
  return { id: input.id, templateId: input.template.id, pinnedVersion: input.template.version, siteId: input.siteId, assigneeId: input.assigneeId, frequency: input.frequency, interval: input.interval ?? 1, startDate: input.startDate, dueAfterDays: input.dueAfterDays, timezone, status: "active", started: false, occurrences, audit: [{ at: now, by: input.actor, type: "created" }] }
}

/** Idempotent: the unique key is (schedule, due_at). Running it twice adds nothing. */
export function generateMore(s: Schedule, count: number, latestVersionPinned = s.pinnedVersion, template?: TemplateRef, now = Date.now()): Schedule {
  // Cancelled is final. A retired template also stops new occurrences (note only: the server decides what happens to open ones).
  if (s.status === "cancelled" || template?.state === "retired") return s
  checkInput({ dueAfterDays: s.dueAfterDays, startDate: s.startDate, count, interval: s.interval })
  const have = new Set(s.occurrences.map((o) => o.dueAt)); const added: Occurrence[] = []
  const today = localDateOf(new Date(now).toISOString(), s.timezone) // DE: past dates are never regenerated
  for (const date of occurrenceDates(s.startDate, s.frequency, count, s.interval)) {
    if (date < today) continue
    const dueAt = dueAtFor(date, s.dueAfterDays, s.timezone)
    if (!have.has(dueAt)) added.push({ id: `${s.id}:${dueAt}`, scheduleId: s.id, dueAt, dueDate: dueDateFor(date, s.dueAfterDays), assigneeId: s.assigneeId, templateVersion: latestVersionPinned, status: "open", assignmentHistory: [{ assigneeId: s.assigneeId, at: new Date().toISOString(), by: "scheduler" }] })
  }
  return { ...s, occurrences: [...s.occurrences, ...added] }
}

export function reassign(s: Schedule, occurrenceId: string, assigneeId: string, actor: string): Schedule {
  return { ...s, occurrences: s.occurrences.map((o) => { if (o.id !== occurrenceId) return o; if (o.status !== "open") throw new ScheduleError("occurrence_not_open"); return { ...o, assigneeId, assignmentHistory: [...o.assignmentHistory, { assigneeId, at: new Date().toISOString(), by: actor }] } }),
    audit: [...s.audit, { at: new Date().toISOString(), by: actor, type: "reassigned" }] }
}
/** Cancel one occurrence or the series (future open ones). Past and done ones stay. Nothing is deleted. A reason is required. */
export function cancel(s: Schedule, scope: { occurrenceId: string } | "series", reason: string, actor: string, now = Date.now()): Schedule {
  if (charCount(reason) < MIN_SCHEDULE_REASON) throw new ScheduleError("reason_too_short")
  const hit = (o: Occurrence) => o.status === "open" && (scope === "series" ? Date.parse(o.dueAt) >= now : o.id === scope.occurrenceId)
  if (scope !== "series" && !s.occurrences.some((o) => o.id === scope.occurrenceId && o.status === "open")) throw new ScheduleError("occurrence_not_open")
  return { ...s, status: scope === "series" ? "cancelled" : s.status, occurrences: s.occurrences.map((o) => hit(o) ? { ...o, status: "cancelled" as const, cancelReason: reason.trim() } : o),
    audit: [...s.audit, { at: new Date().toISOString(), by: actor, type: scope === "series" ? "series_cancelled" : "occurrence_cancelled", reason: reason.trim() }] }
}

/** "Use latest version": new occurrences use the latest version, existing ones keep theirs. Mandatory upgrade (critical change) only for a schedule not started yet. */
export function upgradeToLatest(s: Schedule, latest: TemplateRef, actor: string, opts: { mandatory?: boolean } = {}): Schedule {
  if (latest.state !== "published") throw new ScheduleError("template_not_published")
  if (latest.version <= s.pinnedVersion) throw new ScheduleError("schedule_already_latest")
  if (opts.mandatory && s.started) throw new ScheduleError("schedule_upgrade_not_allowed")
  const now = new Date().toISOString()
  const occurrences = opts.mandatory ? s.occurrences.map((o) => o.status === "open" ? { ...o, templateVersion: latest.version } : o) : s.occurrences
  return { ...s, pinnedVersion: latest.version, mandatoryUpgrade: opts.mandatory, occurrences, audit: [...s.audit, { at: now, by: actor, type: opts.mandatory ? "mandatory_upgrade" : "upgraded" }] }
}

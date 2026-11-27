// M07 scheduling: UI preview logic only, mock only. The server owns generation, uniqueness (schedule, due_at), timezone math and audit.
// RPC names, frequencies and the timezone rule are NOT confirmed by DE yet: they are constants here (FREQUENCIES, DEFAULT_HORIZON_DAYS).
import { charCount } from "../inspections/policy.ts"

export const FREQUENCIES = ["daily", "weekly", "monthly"] as const
export type Frequency = typeof FREQUENCIES[number]
export const DEFAULT_HORIZON_DAYS = 31   // how far ahead the preview lists occurrences
export const MIN_SCHEDULE_REASON = 5

export type ScheduleErrorCode = "schedule_template_not_published" | "schedule_template_retired" | "schedule_invalid_timezone" | "schedule_reason_required" | "schedule_not_found" | "schedule_upgrade_not_allowed" | "schedule_already_latest" | "occurrence_not_open"
export class ScheduleError extends Error { readonly code: ScheduleErrorCode; constructor(code: ScheduleErrorCode) { super(code); this.code = code } }

export type TemplateRef = { id: string; version: number; state: "draft" | "in_approval" | "published" | "retired" }
export type Occurrence = { id: string; scheduleId: string; dueAt: string; assigneeId: string; templateVersion: number; status: "open" | "done" | "cancelled"; assignmentHistory: { assigneeId: string; at: string; by: string }[]; cancelReason?: string }
export type Schedule = {
  id: string; templateId: string; pinnedVersion: number; siteId: string; assigneeId: string; frequency: Frequency
  startDate: string        // YYYY-MM-DD in the schedule timezone
  dueOffsetHours: number   // hours after local midnight of the occurrence date (24 = end of that day's 23:59 boundary handled by the next-day rule)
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
/** Wall clock in a timezone -> UTC instant. Two passes handle DST changes. A wall time inside a skipped hour moves forward. */
export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, tz: string): number {
  const asUtc = Date.UTC(y, mo - 1, d, h, mi)
  let guess = asUtc
  for (let i = 0; i < 3; i++) { const p = parts(guess, tz); const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute); guess += asUtc - shown }
  return guess
}
const pad = (n: number) => String(n).padStart(2, "0")
const ymd = (ms: number) => { const x = new Date(ms); return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate() } }
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

/** Local calendar dates of the occurrences, never 24-hour jumps (DST safe). Monthly keeps the start day and clamps to the month end. */
export function occurrenceDates(startDate: string, frequency: Frequency, count: number): string[] {
  const [y0, m0, d0] = startDate.split("-").map(Number); const out: string[] = []
  for (let i = 0; i < count; i++) {
    if (frequency === "monthly") { const idx = m0 - 1 + i, y = y0 + Math.floor(idx / 12), m = (idx % 12) + 1; out.push(`${y}-${pad(m)}-${pad(Math.min(d0, daysInMonth(y, m)))}`) }
    else { const t = ymd(Date.UTC(y0, m0 - 1, d0 + i * (frequency === "weekly" ? 7 : 1))); out.push(`${t.y}-${pad(t.m)}-${pad(t.d)}`) }
  }
  return out
}
/** Due instant of an occurrence date. dueOffsetHours counts from local midnight; 24 means local midnight of the next day. */
export function dueAtFor(date: string, dueOffsetHours: number, tz: string): string {
  const [y, m, d] = date.split("-").map(Number)
  const t = ymd(Date.UTC(y, m - 1, d) + Math.floor(dueOffsetHours / 24) * 86_400_000)
  const minutes = Math.round((dueOffsetHours % 24) * 60)
  return new Date(zonedToUtc(t.y, t.m, t.d, Math.floor(minutes / 60), minutes % 60, tz)).toISOString()
}
/** The day an instant falls on in a timezone: what the user sees as "due on". Server and UI must agree. */
export function localDateOf(iso: string, tz: string): string { const p = parts(Date.parse(iso), tz); return `${p.year}-${pad(p.month)}-${pad(p.day)}` }

export function isOverdueOccurrence(o: Occurrence, now = Date.now()) { return o.status === "open" && Date.parse(o.dueAt) < now }
export function overdueCount(s: Schedule, now = Date.now()) { return s.occurrences.filter((o) => isOverdueOccurrence(o, now)).length }

export function createSchedule(input: { id: string; template: TemplateRef; siteId: string; siteTimezone: string; timezone?: string; assigneeId: string; frequency: Frequency; startDate: string; dueOffsetHours: number; actor: string; count?: number }): Schedule {
  if (input.template.state === "retired") throw new ScheduleError("schedule_template_retired")
  if (input.template.state !== "published") throw new ScheduleError("schedule_template_not_published")
  const timezone = input.timezone ?? input.siteTimezone
  if (!validTimezone(timezone)) throw new ScheduleError("schedule_invalid_timezone")
  const now = new Date().toISOString()
  const occurrences = occurrenceDates(input.startDate, input.frequency, input.count ?? 4).map((date): Occurrence => {
    const dueAt = dueAtFor(date, input.dueOffsetHours, timezone)
    return { id: `${input.id}:${dueAt}`, scheduleId: input.id, dueAt, assigneeId: input.assigneeId, templateVersion: input.template.version, status: "open", assignmentHistory: [{ assigneeId: input.assigneeId, at: now, by: input.actor }] }
  })
  return { id: input.id, templateId: input.template.id, pinnedVersion: input.template.version, siteId: input.siteId, assigneeId: input.assigneeId, frequency: input.frequency, startDate: input.startDate, dueOffsetHours: input.dueOffsetHours, timezone, status: "active", started: false, occurrences, audit: [{ at: now, by: input.actor, type: "created" }] }
}

/** Idempotent: the unique key is (schedule, due_at). Running it twice adds nothing. */
export function generateMore(s: Schedule, count: number, latestVersionPinned = s.pinnedVersion): Schedule {
  const have = new Set(s.occurrences.map((o) => o.dueAt)); const added: Occurrence[] = []
  for (const date of occurrenceDates(s.startDate, s.frequency, count)) {
    const dueAt = dueAtFor(date, s.dueOffsetHours, s.timezone)
    if (!have.has(dueAt)) added.push({ id: `${s.id}:${dueAt}`, scheduleId: s.id, dueAt, assigneeId: s.assigneeId, templateVersion: latestVersionPinned, status: "open", assignmentHistory: [{ assigneeId: s.assigneeId, at: new Date().toISOString(), by: "scheduler" }] })
  }
  return { ...s, occurrences: [...s.occurrences, ...added] }
}

export function reassign(s: Schedule, occurrenceId: string, assigneeId: string, actor: string): Schedule {
  return { ...s, occurrences: s.occurrences.map((o) => { if (o.id !== occurrenceId) return o; if (o.status !== "open") throw new ScheduleError("occurrence_not_open"); return { ...o, assigneeId, assignmentHistory: [...o.assignmentHistory, { assigneeId, at: new Date().toISOString(), by: actor }] } }),
    audit: [...s.audit, { at: new Date().toISOString(), by: actor, type: "reassigned" }] }
}
/** Cancel one occurrence or the series (future open ones). Past and done ones stay. Nothing is deleted. A reason is required. */
export function cancel(s: Schedule, scope: { occurrenceId: string } | "series", reason: string, actor: string, now = Date.now()): Schedule {
  if (charCount(reason) < MIN_SCHEDULE_REASON) throw new ScheduleError("schedule_reason_required")
  const hit = (o: Occurrence) => o.status === "open" && (scope === "series" ? Date.parse(o.dueAt) >= now : o.id === scope.occurrenceId)
  if (scope !== "series" && !s.occurrences.some((o) => o.id === scope.occurrenceId && o.status === "open")) throw new ScheduleError("occurrence_not_open")
  return { ...s, status: scope === "series" ? "cancelled" : s.status, occurrences: s.occurrences.map((o) => hit(o) ? { ...o, status: "cancelled" as const, cancelReason: reason.trim() } : o),
    audit: [...s.audit, { at: new Date().toISOString(), by: actor, type: scope === "series" ? "series_cancelled" : "occurrence_cancelled", reason: reason.trim() }] }
}

/** "Use latest version": new occurrences use the latest version, existing ones keep theirs. Mandatory upgrade (critical change) only for a schedule not started yet. */
export function upgradeToLatest(s: Schedule, latest: TemplateRef, actor: string, opts: { mandatory?: boolean } = {}): Schedule {
  if (latest.state !== "published") throw new ScheduleError("schedule_template_not_published")
  if (latest.version <= s.pinnedVersion) throw new ScheduleError("schedule_already_latest")
  if (opts.mandatory && s.started) throw new ScheduleError("schedule_upgrade_not_allowed")
  const now = new Date().toISOString()
  const occurrences = opts.mandatory ? s.occurrences.map((o) => o.status === "open" ? { ...o, templateVersion: latest.version } : o) : s.occurrences
  return { ...s, pinnedVersion: latest.version, mandatoryUpgrade: opts.mandatory, occurrences, audit: [...s.audit, { at: now, by: actor, type: opts.mandatory ? "mandatory_upgrade" : "upgraded" }] }
}

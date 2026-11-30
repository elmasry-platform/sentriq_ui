import { MY_WORK_SOON_DAYS, MY_WORK_DUE_GROUPS } from "./policy.ts"
import { arCategory } from "./ar-plural.ts"

// My Work: what the signed-in inspector has to do, in the order they should do it. UI only, mock only.
// Source: GET /v1/inspections?tenantId=&status=draft,returned&limit=50 (v_inspections, camelCase), from Backend. Not checked against the DB.

/** One row of v_inspections (answers are on the detail route only). */
export type InspectionViewRow = { id: string; workspaceId: string; siteId: string; templateId: string; templateVersion: number; title: string; inspectorId: string | null; inspectorMembershipId?: string; status: "draft" | "submitted" | "in_review" | "returned" | "approved" | string; currentStage?: string | null; revision: number; createdAt: string; submittedAt?: string | null; updatedAt: string }
/** The view row plus what the view does not have. templateTitle: from the forms list by templateId. siteName: from the sites by siteId.
 *  returnedReason: from the reviews call (or only when opened). dueDate: "YYYY-MM-DD" from a schedule occurrence, which does not exist yet (069 not applied). */
export type MyWorkRow = InspectionViewRow & { templateTitle: string; siteName: string; returnedReason?: string | null; dueDate?: string | null }

/** The only place that joins the view row with the lookups. */
/** TEMPORARY defensive display fallback. Open question for Backend/DB: a title should be plain text. Until that is answered, a title that is a JSON object whose keys are ALL language codes and whose values are all text ({"en":"..","ar":".."}) shows the text for the language, else English, else the first text. Anything else (plain text, {"a":"b"}, broken JSON, arrays, empty object) is returned unchanged. */
export function plainTitle(title: string, lang?: string): string {
  if (typeof title !== "string" || !title.trimStart().startsWith("{")) return title
  try {
    const o = JSON.parse(title) as unknown
    if (!o || typeof o !== "object" || Array.isArray(o)) return title
    const e = Object.entries(o as Record<string, unknown>)
    if (!e.length || !e.every(([k, v]) => /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(k) && typeof v === "string" && v.trim() !== "")) return title
    const m = Object.fromEntries(e) as Record<string, string>
    return (lang && m[lang]) || m.en || e[0][1] as string
  } catch { return title }
}
/** Resolve titles at render time with the CURRENT language. State keeps the raw title, so switching EN/AR after load re-resolves. */
export function resolveMyWorkTitles(rows: MyWorkRow[], lang?: string): MyWorkRow[] { return rows.map((r) => { const t = plainTitle(r.templateTitle, lang); return t === r.templateTitle ? r : { ...r, templateTitle: t } }) }
export function toMyWorkRow(view: InspectionViewRow, lookups: { templates: Record<string, string>; sites: Record<string, string>; /** Plain word when the site is unknown (never the raw id). Pass the translated word. */ siteFallback?: string; reasons?: Record<string, string>; dueDates?: Record<string, string> }): MyWorkRow {
  return { ...view, templateTitle: lookups.templates[view.templateId] ?? view.title, siteName: lookups.sites[view.siteId] ?? lookups.siteFallback ?? "Site", returnedReason: lookups.reasons?.[view.id] ?? null, dueDate: lookups.dueDates?.[view.id] ?? null }
}

export type MyWorkGroupId = "returned" | "started" | "todo" | "submitted" | "overdue" | "today" | "week" | "later" | "nodue"
export const MY_WORK_STATUS_ORDER: MyWorkGroupId[] = ["returned", "started", "todo", "submitted"]
export const MY_WORK_DUE_ORDER: MyWorkGroupId[] = ["overdue", "today", "week", "later", "nodue", "submitted"]
export type MyWorkAction = "start" | "continue" | "fix" | "view"
export type MyWorkItem = MyWorkRow & { group: MyWorkGroupId; action: MyWorkAction; daysLate: number }

const WAITING = ["submitted", "in_review"]
const OPEN = ["draft", "returned"]
const DAY = 86_400_000
/** Calendar day number on this device (a due DATE is compared with the phone's day, not a time). */
const dayNumber = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY)
const dueDay = (dueDate: string) => { const [y, m, d] = dueDate.split("-").map(Number); return Math.round(Date.UTC(y, m - 1, d) / DAY) }

export function myWorkAction(row: Pick<MyWorkRow, "status" | "revision">): MyWorkAction {
  if (row.status === "returned") return "fix"
  if (WAITING.includes(row.status)) return "view"
  return row.revision > 1 ? "continue" : "start" // a draft that was saved before has revision above 1
}

export function myWorkGroup(row: Pick<MyWorkRow, "status" | "dueDate" | "revision">, now: Date, dueGroups = MY_WORK_DUE_GROUPS): MyWorkGroupId {
  if (WAITING.includes(row.status)) return "submitted"
  if (!dueGroups) return row.status === "returned" ? "returned" : row.revision > 1 ? "started" : "todo" // started = the same test as the Continue button
  if (!row.dueDate) return "nodue"
  const days = dueDay(row.dueDate) - dayNumber(now)
  return days < 0 ? "overdue" : days === 0 ? "today" : days <= MY_WORK_SOON_DAYS ? "week" : "later"
}

/** The rows the server returned for the signed-in person (the server filters; narrow users get inspectorId null, so it is NOT compared here), grouped and sorted. Rows without an id are skipped. Empty groups are left out. Approved and other statuses are not listed. */
export function buildMyWork(rows: MyWorkRow[], now = new Date(), dueGroups = MY_WORK_DUE_GROUPS): { group: MyWorkGroupId; items: MyWorkItem[] }[] {
  const mine = rows.filter((row) => typeof row.id === "string" && row.id !== "" && (OPEN.includes(row.status) || WAITING.includes(row.status)))
  const items: MyWorkItem[] = mine.map((source) => {
    const row = dueGroups ? source : { ...source, dueDate: null } // switch off: no due dates are shown (none exist on the server until 069)
    const group = myWorkGroup(row, now, dueGroups)
    return { ...row, group, action: myWorkAction(row), daysLate: group === "overdue" && row.dueDate ? dayNumber(now) - dueDay(row.dueDate) : 0 }
  })
  const dueOf = (item: MyWorkItem) => (item.dueDate ? dueDay(item.dueDate) : Number.MAX_SAFE_INTEGER)
  // ORDER INSIDE A GROUP: 1) due date, soonest first (only when the due-date switch is on; no date sorts last); 2) last update, NEWEST first; 3) id, so the order is stable.
  const byUpdated = (a: MyWorkItem, b: MyWorkItem) => b.updatedAt.localeCompare(a.updatedAt) // newest first when there is no due date
  const order = dueGroups ? MY_WORK_DUE_ORDER : MY_WORK_STATUS_ORDER
  return order.map((group) => ({ group, items: items.filter((item) => item.group === group).sort((a, b) => dueOf(a) - dueOf(b) || byUpdated(a, b) || a.id.localeCompare(b.id)) })).filter((entry) => entry.items.length > 0)
}

/** "Overdue by N days", with the Arabic singular, dual, plural and over-ten forms. `t` holds lateOne, lateTwo, lateFew, lateMany; `fmt` formats the number. */
export function lateText(n: number, language: "en" | "ar", t: { lateOne: string; lateTwo: string; lateFew: string; lateMany: string }, fmt: (n: number) => string): string {
  if (n === 1) return t.lateOne
  if (language === "en") return t.lateMany.replace("{n}", fmt(n))
  const c = arCategory(n)
  return c === "two" ? t.lateTwo : (c === "few" ? t.lateFew : t.lateMany).replace("{n}", fmt(n))
}

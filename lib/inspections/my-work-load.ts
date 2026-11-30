// Loads every page of the signed-in person's open inspections (Backend keyset list). Mock-tested only: the Backend cursor branch is not deployed.
// "mine" is decided by the server and means different things per path (narrow user: assigned tasks, review-kind tasks included; broad or mixed user: own rows only). It is NOT "inspectorId equals me".
// The server decides what the person may see (narrow users get only assigned inspections); nothing is filtered by inspectorId here.
import type { InspectionListItem } from "../server/contract-types.ts"
import type { ApiFailure } from "../server/client.ts"
import { toMyWorkRow, type InspectionViewRow, type MyWorkRow } from "./my-work.ts"

/** Statuses My Work shows. Filtered here on the client after paging: the request carries NO status param (Main decision, REVIEW 786). */
export const MY_WORK_STATUSES = ["draft", "returned", "submitted", "in_review"]
export const keepMyWorkStatus = (row: { status: string }) => MY_WORK_STATUSES.includes(row.status)
export const MY_WORK_PAGE_SIZE = "50"
export type MyWorkLoad = { phase: "done" | "error"; rows: MyWorkRow[]; pages: number; failure?: ApiFailure }
type Lister = { listAllReviewQueue?: (params: Record<string, string | string[] | undefined>, onPage?: (rows: { id?: string | null }[], page: number) => void) => Promise<{ ok: true; rows: { id?: string | null }[]; pages: number } | (ApiFailure & { rows: { id?: string | null }[]; pages: number })>; listAllInspections: (params: Record<string, string | string[] | undefined>, onPage?: (rows: InspectionListItem[], page: number) => void) => Promise<{ ok: true; rows: InspectionListItem[]; pages: number } | (ApiFailure & { rows: InspectionListItem[]; pages: number })> }
/** Rows arrive in `onProgress` page by page (so the screen can show "n loaded"). The final result keeps every page read before an error: an error is never turned into "no inspections". */
export async function loadMyWork(client: Lister, tenantId: string, siteFallback: string, onProgress?: (rows: MyWorkRow[], pages: number) => void): Promise<MyWorkLoad> {
  const join = (rows: InspectionListItem[]) => rows.filter(keepMyWorkStatus).map((row) => toMyWorkRow(row as unknown as InspectionViewRow, { templates: {}, sites: {}, siteFallback }))
  const acc: InspectionListItem[] = []
  const r = await client.listAllInspections({ tenantId, mine: "true", limit: MY_WORK_PAGE_SIZE }, (rows, page) => { acc.push(...rows); onProgress?.(join(acc), page) })
  if (r.ok) return { phase: "done", rows: join(r.rows), pages: r.pages }
  const { rows, pages, ...failure } = r
  return { phase: "error", rows: join(rows), pages, failure: failure as ApiFailure }
}

/** Reviews at the person's stage: GET /v1/inspections/review-queue?assignedToMe=true (Backend contract, package 1). "assignedToMe" there means REVIEW-KEY ELIGIBILITY (the person holds the key for that stage); it may include their own submissions and is NOT the exact list of tasks assigned to them. Do not call it "assigned reviews". Exact assignments need api.list_assigned_inspections (DB 098b, draft, not on TEST, under scope review): not used here. This is NOT "mine".
 *  Kept apart from loadMyWork on purpose. The review-queue view (DB 070) is not on TEST: a failure here shows in the review section only and never hides own work.
 *  The assigned-only (limited) user path is decided by the server inside mine=true (098b), not here, and is not proven on TEST. */
export type ReviewTask = { id: string; title: string; status: string; currentStage: string | null; waitingHours: number; submittedAt: string | null }
export type ReviewTasksLoad = { phase: "done" | "error"; rows: ReviewTask[]; pages: number; failure?: ApiFailure }
const toTask = (r: Record<string, unknown>): ReviewTask => ({ id: String(r.id), title: typeof r.title === "string" ? r.title : "", status: String(r.status ?? ""), currentStage: typeof r.currentStage === "string" ? r.currentStage : null, waitingHours: typeof r.waitingHours === "number" ? r.waitingHours : 0, submittedAt: typeof r.submittedAt === "string" ? r.submittedAt : null })
export async function loadReviewTasks(client: Lister, tenantId: string, onProgress?: (rows: ReviewTask[], pages: number) => void): Promise<ReviewTasksLoad> {
  const join = (rows: { id?: string | null }[]) => rows.map((r) => toTask(r as Record<string, unknown>)).filter((t) => t.status === "submitted" || t.status === "in_review")
  const acc: { id?: string | null }[] = []
  if (!client.listAllReviewQueue) return { phase: "error", rows: [], pages: 0 }
  const r = await client.listAllReviewQueue({ tenantId, assignedToMe: "true", limit: MY_WORK_PAGE_SIZE }, (rows, page) => { acc.push(...rows); onProgress?.(join(acc), page) })
  if (r.ok) return { phase: "done", rows: join(r.rows), pages: r.pages }
  const { rows, pages, ...failure } = r
  return { phase: "error", rows: join(rows), pages, failure: failure as ApiFailure }
}
/** Own submissions can sit in the review queue too (the DB refuses the reader's own decision): leave out any task that is already in the person's own work. */
export const withoutOwn = (tasks: ReviewTask[], ownIds: Iterable<string>): ReviewTask[] => { const own = new Set(ownIds); return tasks.filter((t) => !own.has(t.id)) }

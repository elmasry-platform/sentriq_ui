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
type Lister = { listAllInspections: (params: Record<string, string | string[] | undefined>, onPage?: (rows: InspectionListItem[], page: number) => void) => Promise<{ ok: true; rows: InspectionListItem[]; pages: number } | (ApiFailure & { rows: InspectionListItem[]; pages: number })> }
/** Rows arrive in `onProgress` page by page (so the screen can show "n loaded"). The final result keeps every page read before an error: an error is never turned into "no inspections". */
export async function loadMyWork(client: Lister, tenantId: string, siteFallback: string, onProgress?: (rows: MyWorkRow[], pages: number) => void, lang?: string): Promise<MyWorkLoad> {
  const join = (rows: InspectionListItem[]) => rows.filter(keepMyWorkStatus).map((row) => toMyWorkRow(row as unknown as InspectionViewRow, { templates: {}, sites: {}, siteFallback, lang }))
  const acc: InspectionListItem[] = []
  const r = await client.listAllInspections({ tenantId, mine: "true", limit: MY_WORK_PAGE_SIZE }, (rows, page) => { acc.push(...rows); onProgress?.(join(acc), page) })
  if (r.ok) return { phase: "done", rows: join(r.rows), pages: r.pages }
  const { rows, pages, ...failure } = r
  return { phase: "error", rows: join(rows), pages, failure: failure as ApiFailure }
}

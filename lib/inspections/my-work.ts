import { MY_WORK_SOON_DAYS } from "./policy.ts"

// My Work: what the signed-in inspector has to do, in the order they should do it. UI only, mock only.
// MyWorkRow is MY GUESS at the columns of a v_inspections-style row (ASSUMED, not DE's list). Real column names go in ONE place: toMyWorkRow() below.
export type MyWorkRow = { id: string; template_title: string; site_name: string; status: string; due_at: string | null; returned_reason: string | null; assignee_id: string; cycle: number }
export type MyWorkGroupId = "overdue" | "returned" | "today" | "week" | "later" | "nodue"
export const MY_WORK_GROUP_ORDER: MyWorkGroupId[] = ["overdue", "returned", "today", "week", "later", "nodue"]
/** Open work only: the inspector has not sent it, or it came back. */
export const MY_WORK_OPEN_STATUSES = ["draft", "in_progress", "returned"]
export type MyWorkAction = "start" | "continue" | "fix"
export type MyWorkItem = MyWorkRow & { group: MyWorkGroupId; action: MyWorkAction; daysLate: number }

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
const DAY = 86_400_000

export function myWorkGroup(row: Pick<MyWorkRow, "status" | "due_at">, now: Date): MyWorkGroupId {
  if (!row.due_at) return row.status === "returned" ? "returned" : "nodue"
  const due = new Date(row.due_at).getTime()
  if (due < now.getTime()) return "overdue"          // same rule as isOverdue(): not sent by the due time
  if (row.status === "returned") return "returned"
  const days = Math.floor((startOfDay(new Date(due)) - startOfDay(now)) / DAY)
  return days <= 0 ? "today" : days <= MY_WORK_SOON_DAYS ? "week" : "later"
}
export const myWorkAction = (row: Pick<MyWorkRow, "status">): MyWorkAction => row.status === "returned" ? "fix" : row.status === "draft" ? "start" : "continue"

/** The signed-in person's open rows, grouped and sorted (soonest due first; no due date last). Empty groups are left out. */
export function buildMyWork(rows: MyWorkRow[], assigneeId: string, now = new Date()): { group: MyWorkGroupId; items: MyWorkItem[] }[] {
  const mine = rows.filter((row) => row.assignee_id === assigneeId && MY_WORK_OPEN_STATUSES.includes(row.status))
  const items: MyWorkItem[] = mine.map((row) => ({ ...row, group: myWorkGroup(row, now), action: myWorkAction(row), daysLate: row.due_at && new Date(row.due_at).getTime() < now.getTime() ? Math.max(1, Math.ceil((startOfDay(now) - startOfDay(new Date(row.due_at))) / DAY)) : 0 }))
  const dueOf = (item: MyWorkItem) => (item.due_at ? new Date(item.due_at).getTime() : Number.MAX_SAFE_INTEGER)
  return MY_WORK_GROUP_ORDER.map((group) => ({ group, items: items.filter((item) => item.group === group).sort((a, b) => dueOf(a) - dueOf(b) || a.id.localeCompare(b.id)) })).filter((entry) => entry.items.length > 0)
}

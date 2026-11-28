import test from "node:test"
import assert from "node:assert/strict"
import { buildMyWork, myWorkAction, myWorkGroup, toMyWorkRow, type MyWorkRow } from "./my-work.ts"

const now = new Date(2026, 10, 28, 10, 0) // 28 Nov 2026, device time
const row = (id: string, status: string, dueDate: string | null = null, who = "u1", revision = 1, updatedAt = "2026-11-20T10:00:00Z"): MyWorkRow => ({ id, workspaceId: "w", siteId: "s", templateId: "t", templateVersion: 1, title: "Walk", inspectorId: who, status, revision, createdAt: "2026-11-01T10:00:00Z", updatedAt, templateTitle: "Walk", siteName: "Plant", dueDate })

test("without due dates: Returned, then In progress (draft), then Submitted", () => {
  const rows = [row("sub", "submitted"), row("d1", "draft"), row("ret", "returned"), row("rev", "in_review")]
  assert.deepEqual(buildMyWork(rows, "u1", now, false).map((g) => [g.group, g.items.map((i) => i.id)]), [["returned", ["ret"]], ["draft", ["d1"]], ["submitted", ["rev", "sub"]]])
})
test("only my rows; approved and other statuses are not listed", () => {
  const rows = [row("a", "draft"), row("b", "draft", null, "u2"), row("c", "approved"), row("d", "cancelled")]
  assert.deepEqual(buildMyWork(rows, "u1", now, false).flatMap((g) => g.items.map((i) => i.id)), ["a"])
})
test("due groups (switch on): overdue, today, this week, later, no due date, then submitted; due DATE vs the phone's day", () => {
  const rows = [row("late", "draft", "2026-11-27"), row("today", "draft", "2026-11-28"), row("week", "returned", "2026-12-05"), row("edge", "draft", "2026-12-06"), row("none", "draft"), row("sub", "submitted", "2026-11-01")]
  assert.deepEqual(buildMyWork(rows, "u1", now, true).map((g) => [g.group, g.items.map((i) => i.id)]), [["overdue", ["late"]], ["today", ["today"]], ["week", ["week"]], ["later", ["edge"]], ["nodue", ["none"]], ["submitted", ["sub"]]])
  assert.equal(buildMyWork([row("l", "returned", "2026-11-25")], "u1", now, true)[0].items[0].daysLate, 3)
  assert.equal(buildMyWork([row("l", "returned", "2026-11-25")], "u1", now, true)[0].items[0].action, "fix") // overdue keeps the fix action
})
test("the due-date switch is off by default", () => {
  assert.equal(myWorkGroup({ status: "draft", dueDate: "2026-11-01" }, now), "draft")
})
test("actions come from data: untouched draft starts, draft with revision above 1 continues", () => {
  assert.equal(myWorkAction({ status: "draft", revision: 1 }), "start"); assert.equal(myWorkAction({ status: "draft", revision: 3 }), "continue")
  assert.equal(myWorkAction({ status: "returned", revision: 5 }), "fix"); assert.equal(myWorkAction({ status: "in_review", revision: 4 }), "view")
})
test("mapper joins title and site; falls back to the row title and site id", () => {
  const v = { id: "i", workspaceId: "w", siteId: "s9", templateId: "t9", templateVersion: 1, title: "Fallback", inspectorId: "u1", status: "draft", revision: 1, createdAt: "x", updatedAt: "y" }
  assert.deepEqual([toMyWorkRow(v, { templates: { t9: "Fire" }, sites: { s9: "Plant" } }).templateTitle, toMyWorkRow(v, { templates: {}, sites: {} }).siteName], ["Fire", "s9"])
})

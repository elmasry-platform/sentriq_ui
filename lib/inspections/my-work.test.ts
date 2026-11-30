import test from "node:test"
import assert from "node:assert/strict"
import { lateText, buildMyWork, myWorkAction, myWorkGroup, toMyWorkRow, type MyWorkRow } from "./my-work.ts"

const now = new Date(2026, 10, 28, 10, 0) // 28 Nov 2026, device time
const row = (id: string, status: string, dueDate: string | null = null, who = "u1", revision = 1, updatedAt = "2026-11-20T10:00:00Z"): MyWorkRow => ({ id, workspaceId: "w", siteId: "s", templateId: "t", templateVersion: 1, title: "Walk", inspectorId: who, status, revision, createdAt: "2026-11-01T10:00:00Z", updatedAt, templateTitle: "Walk", siteName: "Plant", dueDate })

test("without due dates: Returned, then In progress (draft), then Submitted", () => {
  const rows = [row("sub", "submitted"), row("d1", "draft"), row("d2", "draft", null, "u1", 3), row("ret", "returned"), row("rev", "in_review")]
  assert.deepEqual(buildMyWork(rows, now, false).map((g) => [g.group, g.items.map((i) => i.id)]), [["returned", ["ret"]], ["started", ["d2"]], ["todo", ["d1"]], ["submitted", ["rev", "sub"]]])
})
test("server already filtered: rows are not compared with an inspector id; approved and other statuses are not listed", () => {
  const rows = [row("a", "draft"), row("b", "draft", null, "u2"), row("n", "draft", null, null as unknown as string), row("c", "approved"), row("d", "cancelled")]
  assert.deepEqual(buildMyWork(rows, now, false).flatMap((g) => g.items.map((i) => i.id)).sort(), ["a", "b", "n"])
})
test("a row with id null is skipped", () => {
  const rows = [row("a", "draft"), { ...row("x", "draft"), id: null as unknown as string }]
  assert.deepEqual(buildMyWork(rows, now, false).flatMap((g) => g.items.map((i) => i.id)), ["a"])
})
test("due groups (switch on): overdue, today, this week, later, no due date, then submitted; due DATE vs the phone's day", () => {
  const rows = [row("late", "draft", "2026-11-27"), row("today", "draft", "2026-11-28"), row("week", "returned", "2026-12-05"), row("edge", "draft", "2026-12-06"), row("none", "draft"), row("sub", "submitted", "2026-11-01")]
  assert.deepEqual(buildMyWork(rows, now, true).map((g) => [g.group, g.items.map((i) => i.id)]), [["overdue", ["late"]], ["today", ["today"]], ["week", ["week"]], ["later", ["edge"]], ["nodue", ["none"]], ["submitted", ["sub"]]])
  assert.equal(buildMyWork([row("l", "returned", "2026-11-25")], now, true)[0].items[0].daysLate, 3)
  assert.equal(buildMyWork([row("l", "returned", "2026-11-25")], now, true)[0].items[0].action, "fix") // overdue keeps the fix action
})
test("the due-date switch is off by default", () => {
  assert.equal(myWorkGroup({ status: "draft", dueDate: "2026-11-01", revision: 1 }, now), "todo")
})
test("actions come from data: untouched draft starts, draft with revision above 1 continues", () => {
  assert.equal(myWorkAction({ status: "draft", revision: 1 }), "start"); assert.equal(myWorkAction({ status: "draft", revision: 3 }), "continue")
  assert.equal(myWorkAction({ status: "returned", revision: 5 }), "fix"); assert.equal(myWorkAction({ status: "in_review", revision: 4 }), "view")
})
test("mapper joins title and site; falls back to the row title and a plain word for the site", () => {
  const v = { id: "i", workspaceId: "w", siteId: "s9", templateId: "t9", templateVersion: 1, title: "Fallback", inspectorId: "u1", status: "draft", revision: 1, createdAt: "x", updatedAt: "y" }
  assert.deepEqual([toMyWorkRow(v, { templates: { t9: "Fire" }, sites: { s9: "Plant" } }).templateTitle, toMyWorkRow(v, { templates: {}, sites: {} }).siteName], ["Fire", "Site"]) // never the raw site id
  assert.equal(toMyWorkRow(v, { templates: {}, sites: {}, siteFallback: "الموقع" }).siteName, "الموقع")
})
test("switch off: a card carries no due date even if the row has one; switch on keeps it", () => {
  const rows = [row("a", "draft", "2026-12-01"), row("b", "returned", "2026-11-01")]
  assert.deepEqual(buildMyWork(rows, now, false).flatMap((g) => g.items.map((i) => i.dueDate)), [null, null])
  assert.deepEqual(buildMyWork(rows, now, true).flatMap((g) => g.items.map((i) => i.dueDate)), ["2026-11-01", "2026-12-01"])
})
test("order inside a group: due date soonest first, then newest update first, then id", () => {
  const rows = [row("old", "draft", null, "u1", 1, "2026-11-01T10:00:00Z"), row("new", "draft", null, "u1", 1, "2026-11-20T10:00:00Z"), row("tieB", "draft", null, "u1", 1, "2026-11-10T10:00:00Z"), row("tieA", "draft", null, "u1", 1, "2026-11-10T10:00:00Z")]
  assert.deepEqual(buildMyWork(rows, now, false)[0].items.map((i) => i.id), ["new", "tieA", "tieB", "old"])
  const due = [row("b", "draft", "2026-12-03", "u1", 1, "2026-11-20T10:00:00Z"), row("a", "draft", "2026-12-02", "u1", 1, "2026-11-01T10:00:00Z"), row("n", "draft", null, "u1", 1, "2026-11-25T10:00:00Z")]
  assert.deepEqual(buildMyWork(due, now, true).flatMap((g) => g.items.map((i) => i.id)), ["a", "b", "n"])
})
test("Not started and Started are separate groups, by the same revision rule as the buttons", () => {
  assert.equal(myWorkGroup({ status: "draft", dueDate: null, revision: 1 }, now), "todo"); assert.equal(myWorkGroup({ status: "draft", dueDate: null, revision: 2 }, now), "started")
})
test("overdue text: Arabic singular, dual, 3 to 10, 11 and up", () => {
  const ar = { lateOne: "متأخر يومًا واحدًا", lateTwo: "متأخر يومين", lateFew: "متأخر {n} أيام", lateMany: "متأخر {n} يومًا" }, en = { lateOne: "Overdue by 1 day", lateTwo: "x", lateFew: "x", lateMany: "Overdue by {n} days" }, f = String
  assert.deepEqual([1, 2, 3, 10, 11, 25, 100, 102].map((n) => lateText(n, "ar", ar, f)), ["متأخر يومًا واحدًا", "متأخر يومين", "متأخر 3 أيام", "متأخر 10 أيام", "متأخر 11 يومًا", "متأخر 25 يومًا", "متأخر 100 يومًا", "متأخر 102 يومًا"])
  assert.equal(lateText(2, "en", en, f), "Overdue by 2 days")
})

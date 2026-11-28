import test from "node:test"
import assert from "node:assert/strict"
import { buildMyWork, myWorkAction, myWorkGroup, type MyWorkRow } from "./my-work.ts"
import { isOverdue } from "./repository.ts"

const now = new Date("2026-11-28T10:00:00")
const row = (id: string, status: string, due: string | null, who = "u1"): MyWorkRow => ({ id, template_title: "Walk", site_name: "Plant", status, due_at: due, returned_reason: status === "returned" ? "Fix photo" : null, assignee_id: who, cycle: 0 })

test("groups: overdue first, then returned, today, this week, later, no due date", () => {
  const rows = [row("later", "draft", "2026-12-20T23:59:00"), row("none", "draft", null), row("week", "draft", "2026-12-02T23:59:00"), row("today", "in_progress", "2026-11-28T23:59:00"), row("ret", "returned", "2026-12-01T23:59:00"), row("late", "draft", "2026-11-25T23:59:00")]
  assert.deepEqual(buildMyWork(rows, "u1", now).map((g) => [g.group, g.items.map((i) => i.id)]), [["overdue", ["late"]], ["returned", ["ret"]], ["today", ["today"]], ["week", ["week"]], ["later", ["later"]], ["nodue", ["none"]]])
})
test("only my open work: others' rows and sent rows are left out", () => {
  const rows = [row("a", "draft", null), row("b", "draft", null, "u2"), row("c", "in_review", null), row("d", "approved", null), row("e", "cancelled", null)]
  assert.deepEqual(buildMyWork(rows, "u1", now).flatMap((g) => g.items.map((i) => i.id)), ["a"])
})
test("overdue uses the same rule as isOverdue; a returned row past its date is overdue and keeps its fix action", () => {
  for (const [status, due] of [["draft", "2026-11-27T23:59:00"], ["returned", "2026-11-27T23:59:00"], ["draft", "2026-11-29T23:59:00"]] as const) assert.equal(myWorkGroup({ status, due_at: due }, now) === "overdue", isOverdue({ status: status as never, dueAt: due }, now))
  const [g] = buildMyWork([row("r", "returned", "2026-11-26T23:59:00")], "u1", now)
  assert.equal(g.group, "overdue"); assert.equal(g.items[0].action, "fix"); assert.equal(g.items[0].daysLate, 2)
})
test("actions and sort", () => {
  assert.equal(myWorkAction({ status: "draft" }), "start"); assert.equal(myWorkAction({ status: "in_progress" }), "continue"); assert.equal(myWorkAction({ status: "returned" }), "fix")
  const [g] = buildMyWork([row("b", "draft", "2026-12-03T23:59:00"), row("a", "draft", "2026-12-02T23:59:00")], "u1", now)
  assert.deepEqual(g.items.map((i) => i.id), ["a", "b"])
})

import test from "node:test"
import assert from "node:assert/strict"
import { createQuestion, emptyForm } from "../forms/domain.ts"
import { effectiveAnswers } from "./hidden.ts"

function build() {
  const form = emptyForm(); const sid = form.sections[0].id
  const a = createQuestion("boolean", sid), b = createQuestion("short_text", sid), c = createQuestion("short_text", sid)
  b.conditions = [{ id: "r1", sourceQuestionId: a.id, operator: "equals", value: true, targetQuestionId: b.id, effect: "show" }]
  c.conditions = [{ id: "r2", sourceQuestionId: b.id, operator: "equals", value: "x", targetQuestionId: c.id, effect: "show" }]
  form.questions.push(a, b, c); form.sections[0].questionIds.push(a.id, b.id, c.id)
  return { form, a, b, c }
}
test("an answer to a hidden question is not sent or scored", () => {
  const { form, a, b } = build()
  const result = effectiveAnswers(form, { [a.id]: false, [b.id]: "kept" })
  assert.equal(result[b.id], undefined); assert.equal(result[a.id], false)
})
test("single pass (server rule): hiding B does not chain, a stale value in hidden B keeps C's answer", () => {
  const { form, a, b, c } = build()
  const result = effectiveAnswers(form, { [a.id]: false, [b.id]: "x", [c.id]: "deep" })
  assert.equal(result[b.id], undefined); assert.equal(result[c.id], "deep")
})
test("single pass: C is evaluated on the RAW answers, so with B cleared C is hidden by its own rule", () => {
  const { form, a, b, c } = build()
  const result = effectiveAnswers(form, { [a.id]: false, [c.id]: "deep" })
  assert.equal(result[c.id], undefined) // B is empty in the raw answers, so C's show rule is not met
  assert.equal(effectiveAnswers(form, { [a.id]: true, [b.id]: "x", [c.id]: "deep" })[c.id], "deep"); assert.ok(b.id)
})
test("toggling back restores what the device still holds", () => {
  const { form, a, b } = build()
  const local = { [a.id]: false, [b.id]: "kept" }
  assert.equal(effectiveAnswers(form, local)[b.id], undefined)
  assert.equal(effectiveAnswers(form, { ...local, [a.id]: true })[b.id], "kept")
})

import type { FormDefinition, Question } from "./domain.ts"

export type QuestionChange = { id: string; fields: ("label" | "type" | "options" | "score" | "rules" | "required")[] }
export type FormDiff = { added: string[]; removed: string[]; changed: QuestionChange[]; same: boolean }
type Snap = Pick<FormDefinition, "questions">

const opts = (q: Question) => JSON.stringify((q.config.choices ?? []).map((c) => [c.id, c.label.en, c.label.ar]))
const rules = (q: Question) => JSON.stringify(q.conditions.map((c) => [c.id, c.sourceQuestionId, c.operator, c.value, c.targetQuestionId, c.effect]).sort())

/** Compare two versions by question key. Names the changed fields exactly (C1-7). Order of questions is not a change. */
export function compareVersions(before: Snap | undefined, after: Snap): FormDiff {
  const a = new Map((before?.questions ?? []).map((q) => [q.id, q])), b = new Map(after.questions.map((q) => [q.id, q]))
  const added = [...b.keys()].filter((id) => !a.has(id)), removed = [...a.keys()].filter((id) => !b.has(id))
  const changed: QuestionChange[] = []
  for (const [id, q] of b) {
    const p = a.get(id); if (!p) continue
    const fields: QuestionChange["fields"] = []
    if (p.title.en !== q.title.en || p.title.ar !== q.title.ar) fields.push("label")
    if (p.type !== q.type) fields.push("type")
    if (opts(p) !== opts(q)) fields.push("options")
    if (JSON.stringify(p.scoring) !== JSON.stringify(q.scoring)) fields.push("score")
    if (rules(p) !== rules(q)) fields.push("rules")
    if (p.required !== q.required) fields.push("required")
    if (fields.length) changed.push({ id, fields })
  }
  return { added, removed, changed, same: !added.length && !removed.length && !changed.length }
}

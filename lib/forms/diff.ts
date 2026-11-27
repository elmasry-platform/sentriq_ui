import type { FormDefinition, Question } from "./domain.ts"

export type QuestionChange = { id: string; fields: ("label" | "type" | "options" | "score" | "rules" | "required" | "settings")[] }
export type FormDiff = { added: string[]; removed: string[]; changed: QuestionChange[]; sectionsChanged: string[]; titleChanged: boolean; same: boolean }
// Covered: questions (label, type, options, score, rules incl. show/hide, required, settings = other config and help text), section titles and which questions sit in which section, the form title.
// NOT covered: repeat-group settings (the repeat group does not exist yet) and the languages list (no such field in the local model, the server read view will carry it).
type Snap = Pick<FormDefinition, "questions"> & Partial<Pick<FormDefinition, "sections" | "title">>

const opts = (q: Question) => JSON.stringify((q.config.choices ?? []).map((c) => [c.id, c.label.en, c.label.ar]))
/** Everything else a reviewer could rely on: all choice fields (values, scores), the other settings (limits, min/max, content) and the help text. */
const sorted = (value: unknown): unknown => Array.isArray(value) ? value.map(sorted) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((k) => [k, sorted((value as Record<string, unknown>)[k])])) : value
const settings = (q: Question) => JSON.stringify(sorted([(q.config.choices ?? []).map((c) => c), { ...q.config, choices: undefined }, q.help]))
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
    if (settings(p) !== settings(q)) fields.push("settings")
    if (fields.length) changed.push({ id, fields })
  }
  const sa = new Map((before?.sections ?? []).map((x) => [x.id, x])), sectionsChanged: string[] = []
  for (const x of before ? after.sections ?? [] : []) { const p = sa.get(x.id); if (!p || p.title.en !== x.title.en || p.title.ar !== x.title.ar || JSON.stringify([...p.questionIds].sort()) !== JSON.stringify([...x.questionIds].sort())) sectionsChanged.push(x.id) }
  for (const id of sa.keys()) if (!(after.sections ?? []).some((x) => x.id === id)) sectionsChanged.push(id)
  const titleChanged = !!before?.title && !!after.title && (before.title.en !== after.title.en || before.title.ar !== after.title.ar)
  return { added, removed, changed, sectionsChanged, titleChanged, same: !added.length && !removed.length && !changed.length && !sectionsChanged.length && !titleChanged }
}

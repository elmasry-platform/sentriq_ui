import { HIDDEN_EVAL } from "./policy.ts"
import { conditionMatches, getQuestionRuntimeStates, type FormDefinition } from "../forms/domain.ts"

/** Answers that count: a hidden question's answer is treated as not given, and that can hide further questions. Repeats until stable. */
export function effectiveAnswers(form: FormDefinition, answers: Record<string, unknown>): Record<string, unknown> {
  let current = { ...answers }
  for (let round = 0; round <= (HIDDEN_EVAL === "single_pass" ? 0 : form.questions.length); round++) {
    const states = getQuestionRuntimeStates(form, current)
    const hidden = Object.keys(current).filter((id) => states[id] && !states[id].visible)
    if (!hidden.length) return current
    current = Object.fromEntries(Object.entries(current).filter(([id]) => !hidden.includes(id)))
  }
  return current
}

export type DroppedHidden = { questionId: string; ruleIds: string[]; reason: "hide_rule" | "show_rule_not_met" }

/** Which answered questions are dropped from the submission, and which rule hid each. Recorded in the audit at submit time,
 *  so changing an early answer to hide a section stays visible to the reviewer. */
export function droppedAnswers(form: FormDefinition, answers: Record<string, unknown>): DroppedHidden[] {
  const out: DroppedHidden[] = []
  let current = { ...answers }
  for (let round = 0; round <= (HIDDEN_EVAL === "single_pass" ? 0 : form.questions.length); round++) {
    const states = getQuestionRuntimeStates(form, current)
    const hidden = Object.keys(current).filter((id) => states[id] && !states[id].visible)
    if (!hidden.length) break
    for (const id of hidden) {
      const rules = form.questions.flatMap((owner) => owner.conditions).filter((rule) => rule.targetQuestionId === id)
      const matches = (rule: (typeof rules)[number]) => { const source = form.questions.find((q) => q.id === rule.sourceQuestionId); return source ? conditionMatches(rule, current[source.id], source.type) : false }
      const hideRules = rules.filter((rule) => rule.effect === "hide" && matches(rule))
      out.push(hideRules.length ? { questionId: id, ruleIds: hideRules.map((r) => r.id), reason: "hide_rule" } : { questionId: id, ruleIds: rules.filter((r) => r.effect === "show").map((r) => r.id), reason: "show_rule_not_met" })
    }
    current = Object.fromEntries(Object.entries(current).filter(([id]) => !hidden.includes(id)))
  }
  return out.filter((item) => answers[item.questionId] !== undefined && answers[item.questionId] !== "" && !(Array.isArray(answers[item.questionId]) && (answers[item.questionId] as unknown[]).length === 0))
}

/** Questions that become hidden by changing one answer, and that carry a finding. Hiding must never delete the finding: the person confirms, the finding stays. */
export function hiddenWithFindings(form: FormDefinition, before: Record<string, unknown>, after: Record<string, unknown>, findings: { questionId: string }[]): string[] {
  // Compare what is hidden before and after, answered or not: a flag on an unanswered question must also ask first.
  const hiddenSet = (answers: Record<string, unknown>) => { const states = getQuestionRuntimeStates(form, visibilityAnswers(form, answers)); return new Set(form.questions.filter((q) => states[q.id] && !states[q.id].visible).map((q) => q.id)) }
  const was = hiddenSet(before), now = hiddenSet(after)
  const withFinding = new Set(findings.map((f) => f.questionId))
  return [...now].filter((id) => !was.has(id) && withFinding.has(id))
}

/** The answers to evaluate visibility on. Single pass: the raw answers. Chained: the answers that count. */
export const visibilityAnswers = (form: FormDefinition, answers: Record<string, unknown>) => HIDDEN_EVAL === "single_pass" ? answers : effectiveAnswers(form, answers)

/** Hidden questions with a finding that changing ONE answer causes. This is what the "hide a question with a finding?" dialog lists. */
export function hiddenIdsForChange(form: FormDefinition, values: Record<string, unknown>, questionId: string, value: unknown, findings: { questionId: string }[]): string[] {
  return hiddenWithFindings(form, values, { ...values, [questionId]: value }, findings)
}

// The person's "yes, hide it, keep the finding" is saved on the device with the draft (DECISION: persisted, not asked again on resume).
// One key per company, user and inspection. Removed on sign out (wipeAllOutboxes), on demo reset, and after a successful send.
export const CONFIRMED_HIDDEN_PREFIX = "sentriq.inspections.confirmed.v1:"
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">
export const confirmedHiddenKey = (scope: { workspaceId: string; userId: string }, inspectionId: string) => `${CONFIRMED_HIDDEN_PREFIX}${encodeURIComponent(scope.workspaceId)}:${encodeURIComponent(scope.userId)}:${encodeURIComponent(inspectionId)}`
export function loadConfirmedHidden(store: Store | undefined, key: string): string[] {
  try { const parsed = JSON.parse(store?.getItem(key) ?? "[]"); return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [] } catch { return [] }
}
export function saveConfirmedHidden(store: Store | undefined, key: string, ids: string[]) { try { if (ids.length) store?.setItem(key, JSON.stringify([...new Set(ids)])); else store?.removeItem(key) } catch { /* storage full or blocked: the person is asked again */ } }

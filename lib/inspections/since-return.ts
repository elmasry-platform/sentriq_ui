// Reviewer view: "what changed since my return". Pure and UI only. The server must build the same view from its own before/after rows.
import { changedFindings, changedQuestions, type ReturnAnswer } from "./policy.ts"
import type { InspectionRecord } from "./repository.ts"

export type SinceRow = { questionId: string; flagged: boolean; changed: boolean; findingsChanged: boolean; before: unknown; after: unknown }
export type SinceReturn = { returnedAt: string; reason?: string; reply?: string; withoutChange: boolean; rows: SinceRow[]; unchangedCount: number; hiddenByRule: string[] }

const val = (list: ReturnAnswer[], id: string) => list.find((a) => a.questionId === id)?.value

/** Only after a resubmission: the latest return (by this reviewer when given, else the latest) belongs to an earlier cycle than the record. */
export function sinceReturn(record: InspectionRecord, reviewerId?: string): SinceReturn | null {
  if (record.status !== "submitted" && record.status !== "in_review") return null
  const returns = record.reviewHistory.filter((e) => (e.decision === "returned" || e.decision === "reopened") && e.answersAtReturn)
  const mine = reviewerId ? returns.filter((e) => e.actorId === reviewerId) : []
  const last = [...(mine.length ? mine : returns)].pop()
  if (!last || (last.cycle ?? 0) >= (record.cycle ?? 0)) return null
  const before = last.answersAtReturn!, after = record.answers
  const event = [...(record.submissionHistory ?? [])].pop()
  // An answer dropped because a rule hid its question is not a change by the inspector. It is listed apart (audit: droppedHidden).
  const hiddenByRule = (event?.droppedHidden ?? []).map((d) => d.questionId)
  const changed = new Set(changedQuestions({ answers: before, findings: last.findingsAtReturn }, { answers: after, findings: record.findings }).filter((id) => !hiddenByRule.includes(id)))
  const flagged = last.flaggedQuestionIds ?? []
  const ids = [...flagged, ...[...changed].filter((id) => !flagged.includes(id))]
  const findingIds = new Set(changedFindings((last.findingsAtReturn ?? []) as never, (record.findings ?? []) as never))
  const rows = ids.map((questionId) => ({ questionId, flagged: flagged.includes(questionId), changed: changed.has(questionId), findingsChanged: findingIds.has(questionId), before: val(before, questionId), after: val(after, questionId) }))
  const all = new Set([...before, ...after].map((a) => a.questionId).filter((id) => !hiddenByRule.includes(id)))
  return { returnedAt: last.at, reason: last.reason, reply: event?.reply, withoutChange: changed.size === 0, rows, unchangedCount: [...all].filter((id) => !ids.includes(id)).length, hiddenByRule }
}

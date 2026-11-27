// Reviewer-facing answer text: choices show their label (never the internal id), numbers keep their unit.
export type AnswerQuestion = { type: string; config: { choices?: { id: string; label: { en: string; ar: string } }[]; unit?: string } }
export type AnswerWords = { yes: string; no: string }
export const answerBlank = (value: unknown) => value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0)
export function formatAnswerText(question: AnswerQuestion, value: unknown, language: "en" | "ar", w: AnswerWords): string {
  if (answerBlank(value)) return "—"
  if (typeof value === "boolean") return value ? w.yes : w.no
  if (question.type === "single_select" || question.type === "multi_select") return (Array.isArray(value) ? value : [value]).map((id) => question.config.choices?.find((choice) => choice.id === id)?.label[language] ?? String(id)).join(", ")
  if (Array.isArray(value)) return value.map((file) => (typeof file === "string" ? file : (file as { name?: string }).name ?? "Evidence")).join(", ")
  if ((question.type === "integer" || question.type === "decimal") && question.config.unit) return `${value} ${question.config.unit}`
  return String(value)
}

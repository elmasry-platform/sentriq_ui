/** Activity lines in the display language, chosen by the event's action code (the server sends codes, the UI words them). Arabic is a machine draft for native review. Unknown code: the stored summary is shown as is. */
const AR: Record<string, string> = {
  "form.version_published": "نُشر إصدار جديد من نموذج.",
  "inspection.returned": "أُعيد تفتيش مع طلب تصحيح.",
  "inspection.submitted": "أُرسل تفتيش للمراجعة.",
}
export const auditSummary = (event: { action: string; summary: string }, language: "en" | "ar"): string => (language === "ar" ? AR[event.action] ?? event.summary : event.summary)

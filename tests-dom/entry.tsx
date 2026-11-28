import { createElement } from "react"
import { createRoot } from "react-dom/client"
import { act } from "react"
import { InspectionBuilder } from "@/components/sentriq/inspection-builder"
import { emptyForm, createQuestion } from "@/lib/forms/domain"
import { formRepository } from "@/lib/forms/repository"
let root: ReturnType<typeof createRoot> | undefined
export async function render(state: "in_approval" | "published", lang: "en" | "ar") {
  localStorage.clear()
  const f = emptyForm(); f.id = "t1"; f.title = { en: "T", ar: "ق" }
  for (let i = 0; i < 3; i++) { const q = createQuestion(i === 2 ? "boolean" : "short_text", f.sections[0].id); q.title = { en: `Q${i}`, ar: `س${i}` }; f.questions.push(q); f.sections[0].questionIds.push(q.id) }
  if (state === "published") { const { publishedVersions: _p, ...snap } = structuredClone(f); f.status = "Published"; f.publishedVersions = [{ id: "v1", version: 1, publishedAt: "2026-01-01T00:00:00Z", snapshot: { ...snap, status: "Published" } }] }
  localStorage.setItem("sentriq.forms.repository.v2", JSON.stringify({ schemaVersion: 2, forms: [f] }))
  await act(async () => { root?.unmount() })
  root = createRoot(document.getElementById("root")!)
  await act(async () => { root!.render(createElement(InspectionBuilder, { formId: "t1", language: lang, demoState: state === "in_approval" ? "in_approval" : undefined, onClose: () => {} } as never)) })
  void formRepository
}

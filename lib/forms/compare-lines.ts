import { compareVersions, type FormDiff } from "./diff.ts"
import { ui, t, type Lang } from "./lifecycle-messages.ts"
import type { PublishedVersion } from "./domain.ts"

/** Plain lines for the "Compare versions" dialog: what changed from version A (older) to version B. UI only; reads the saved snapshots, writes nothing. */
export function compareLines(from: PublishedVersion, to: PublishedVersion, lang: Lang): { diff: FormDiff; lines: string[] } {
  const diff = compareVersions(from.snapshot, to.snapshot)
  const titleOf = (id: string) => { const q = to.snapshot.questions.find((x) => x.id === id) ?? from.snapshot.questions.find((x) => x.id === id); return q ? (q.title[lang] || q.title.en) : id }
  const sectionOf = (id: string) => { const sec = [...(to.snapshot.sections ?? []), ...(from.snapshot.sections ?? [])].find((x) => x.id === id); return sec ? (sec.title[lang] || sec.title.en) : id }
  const lines: string[] = []
  if (diff.titleChanged) lines.push(t(ui.titleChanged, lang))
  for (const id of diff.sectionsChanged) lines.push(`${sectionOf(id)} \u00b7 ${t(ui.sectionChanged, lang)}`)
  for (const id of diff.added) lines.push(`${titleOf(id)} \u00b7 ${t(ui.added, lang)}`)
  for (const id of diff.removed) lines.push(`${titleOf(id)} \u00b7 ${t(ui.removed, lang)}`)
  const enField = { label: "wording", type: "type", options: "options", score: "score", rules: "show/hide rules", required: "required", settings: "settings" } as const
  for (const c of diff.changed) lines.push(lang === "ar" ? `${titleOf(c.id)} \u00b7 ${t(ui.changed, lang)}: ${c.fields.map((f) => t(ui.fields[f], lang)).join("\u060c ")}` : `${titleOf(c.id)} \u00b7 ${c.fields.map((f) => enField[f]).join(", ")} changed`)
  return { diff, lines }
}

"use client"
// Compare two published versions of a template. UI only, mock only. Reads saved snapshots, changes nothing.
import { useMemo, useState } from "react"
import { Dialog } from "@/components/sentriq/dialog"
import type { FormDefinition } from "@/lib/forms/domain"
import { compareLines } from "@/lib/forms/compare-lines"
import { t, ui, type Lang } from "@/lib/forms/lifecycle-messages"
import { localDigits } from "@/lib/sentriq/format"

export function CompareVersionsDialog({ form, language, onClose }: { form: FormDefinition; language: Lang; onClose: () => void }) {
  const versions = useMemo(() => [...form.publishedVersions].sort((a, b) => a.version - b.version), [form])
  const [fromId, setFromId] = useState(versions[Math.max(0, versions.length - 2)]?.id ?? "")
  const [toId, setToId] = useState(versions[versions.length - 1]?.id ?? "")
  const from = versions.find((v) => v.id === fromId), to = versions.find((v) => v.id === toId)
  const result = from && to && from.id !== to.id ? compareLines(from, to, language) : undefined
  const label = (v: { version: number }) => `v${localDigits(String(v.version), language)}`
  const select = (value: string, set: (id: string) => void, name: string) => <label className="lc-field">{name}<select value={value} onChange={(e) => set(e.target.value)}>{versions.map((v) => <option key={v.id} value={v.id}>{label(v)}</option>)}</select></label>
  return <Dialog title={`${t(ui.compareBtn, language)} · ${form.title[language] || form.title.en}`} closeLabel={t(ui.compareClose, language)} onClose={onClose}>
    <div dir={language === "ar" ? "rtl" : "ltr"} className="lc-diff">
      {versions.length < 2 ? <p role="status">{t(ui.compareOnlyOne, language)}</p> : <>
      {select(fromId, setFromId, t(ui.compareFrom, language))}{select(toId, setToId, t(ui.compareTo, language))}
      <p><small>{t(ui.compareNote, language)}</small></p>
      {!result ? <p role="status">{t(ui.compareSameVersion, language)}</p> : result.diff.same ? <p role="status">{t(ui.compareSame, language)}</p> : <ul>{result.lines.map((line, i) => <li key={i}>{line}</li>)}</ul>}</>}
    </div>
  </Dialog>
}

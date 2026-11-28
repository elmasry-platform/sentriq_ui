"use client"
// Template lifecycle panel. UI only, mock only: the server decides (api.form_* RPCs).
import { useEffect, useState } from "react"
import { formatDateTime } from "@/lib/sentriq/format"
import { demoActorLabel } from "@/lib/sentriq/demo-permissions"
import { returnInfo } from "@/lib/forms/lifecycle"
import { noteAfterStateChange } from "@/lib/forms/lifecycle-store"
import { availableActions, type Actor, type ApprovalContext, type FormLifecycle, type LifecycleErrorCode } from "@/lib/forms/lifecycle"
import type { FormDiff } from "@/lib/forms/diff"
import { eventLabel, historyTitle, lifecycleError, lockBanner, stateLabel, t, ui, type Lang } from "@/lib/forms/lifecycle-messages"

export type LifecycleHandlers = {
  onSend: (changeNote: string) => void; onWithdraw: (reason: string) => void; onApprove: () => void; onReturn: (reason: string) => void
  onRetire: (reason: string) => void; onUnretire: () => void; onClone: () => void; onOpenPreview: () => void
}
export function FormLifecyclePanel({ rec, actor, ctx, diff, titleOf, sectionTitleOf, problems = [], onJump, lang, error, handlers, openSignal = 0, onNoteChange }: {
  onNoteChange?: (note: string) => void
  openSignal?: number
  rec: FormLifecycle; actor: Actor; ctx: ApprovalContext; diff?: FormDiff; titleOf: (id: string) => string; sectionTitleOf: (id: string) => string; problems?: { questionId?: string; text: string }[]; onJump: (questionId: string) => void; lang: Lang; error?: LifecycleErrorCode; handlers: LifecycleHandlers
}) {
  const [note, setNote] = useState(""), [reason, setReason] = useState("")
  const [open, setOpen] = useState(() => typeof window === "undefined" || window.innerWidth > 1100)
  const [seenState, setSeenState] = useState(rec.state)
  useEffect(() => { if (rec.state !== seenState) { setNote(noteAfterStateChange(seenState, rec.state, note)); onNoteChange?.(noteAfterStateChange(seenState, rec.state, note)); setSeenState(rec.state) } }, [rec.state]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!openSignal) return
    setOpen(true)
    // Show the note box: scroll it into view and focus it, so a Publish with no note never looks like nothing happened.
    const timer = window.setTimeout(() => { const box = document.querySelector<HTMLTextAreaElement>(".lc-field textarea"); box?.scrollIntoView({ block: "center" }); box?.focus() }, 60)
    return () => window.clearTimeout(timer)
  }, [openSignal])
  useEffect(() => { if (error || problems.length) setOpen(true) }, [error, problems.length])
  const can = availableActions(rec, actor, ctx)
  const banner = lockBanner[rec.state]
  const returned = returnInfo(rec)
  return <section className="lc-panel" dir={lang === "ar" ? "rtl" : "ltr"} aria-label={t(stateLabel[rec.state], lang)}>
    <div className="lc-head"><span className={`lc-badge lc-${rec.state}`}>{t(stateLabel[rec.state], lang)}</span><span className="lc-version">v{rec.version}</span><button type="button" className="lc-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? (lang === "ar" ? "إخفاء التفاصيل" : "Hide details") : (lang === "ar" ? "التفاصيل والإجراءات" : "Details and actions")}</button></div>
    {banner && <p className="lc-banner" role="status">{t(banner, lang)}</p>}
    {returned && <p className="lc-banner lc-warn lc-returned" role="status"><strong>{lang === "ar" ? "أُعيد للتعديل" : "Returned for changes"}</strong>{" · "}{lang === "ar" ? "السبب: " : "Reason: "}<bdi>{returned.reason}</bdi></p>}
    {can.noIndependentReviewer && <p id="lc-no-reviewer" className="lc-banner lc-warn" role="status">{lifecycleError("form_no_independent_reviewer", lang)}</p>}
    {open && <>
    {can.approveBlockedBecauseAuthor && <p className="lc-banner lc-warn" role="status">{lifecycleError("form_approver_must_differ_from_author", lang)}</p>}
    {(rec.state === "draft" || rec.state === "in_approval") && diff && <div className="lc-diff"><strong>{t(ui.diffTitle, lang)}</strong>
      {diff.same ? <p>{t(rec.hasPublished ? ui.noChange : ui.newForm, lang)}</p> : <ul>
        {diff.titleChanged && <li>{t(ui.titleChanged, lang)}</li>}
        {diff.sectionsChanged.map((id) => <li key={`s${id}`}>{sectionTitleOf(id)} · {t(ui.sectionChanged, lang)}</li>)}
        {diff.added.map((id) => <li key={`a${id}`}>{titleOf(id)} · {t(ui.added, lang)}</li>)}
        {diff.removed.map((id) => <li key={`r${id}`}>{titleOf(id)} · {t(ui.removed, lang)}</li>)}
        {diff.changed.map((c) => <li key={`c${c.id}`}>{titleOf(c.id)} · {t(ui.changed, lang)}: {c.fields.map((f) => t(ui.fields[f], lang)).join(lang === "ar" ? "، " : ", ")}</li>)}
      </ul>}</div>}
    {(can.submit || can.withdraw || can.return || can.retire) && <label className="lc-field">{can.submit ? t(ui.changeNote, lang) : can.retire ? t(ui.retireWhy, lang) : t(ui.reason, lang)}
      <textarea dir="auto" value={can.submit ? note : reason} onChange={(e) => { if (can.submit) { setNote(e.target.value); onNoteChange?.(e.target.value) } else setReason(e.target.value) }} rows={2} /></label>}
    {problems.length > 0 && <div className="lc-problems"><strong>{t(ui.problems, lang)}</strong><ul>{problems.map((x, i) => <li key={i}>{x.questionId ? <button type="button" className="lc-link" onClick={() => onJump(x.questionId!)}>{x.text}</button> : x.text}</li>)}</ul></div>}
    {error && <p className="lc-error" role="alert">{lifecycleError(error, lang)}</p>}
    {rec.state === "in_approval" && actor.canApprove && <div className="lc-preview"><button type="button" className="ib-secondary" onClick={handlers.onOpenPreview}>{t(ui.openPreview, lang)}</button><small>{t(ui.previewNote, lang)}</small></div>}
    <div className="lc-actions">
      {can.submit && <button type="button" className="ib-primary" disabled={can.submitBlocked} aria-describedby={can.submitBlocked ? "lc-no-reviewer" : undefined} onClick={() => handlers.onSend(note)}>{t(ui.send, lang)}</button>}
      {can.approve && <button type="button" className="ib-primary" onClick={handlers.onApprove}>{t(ui.approve, lang)}</button>}
      {can.return && <button type="button" className="ib-secondary" onClick={() => handlers.onReturn(reason)}>{t(ui.returnBtn, lang)}</button>}
      {can.withdraw && <button type="button" className="ib-secondary" onClick={() => handlers.onWithdraw(reason)}>{t(ui.withdraw, lang)}</button>}
      {can.retire && <button type="button" className="ib-secondary" onClick={() => handlers.onRetire(reason)}>{t(ui.retire, lang)}</button>}
      {can.unretire && <button type="button" className="ib-secondary" onClick={handlers.onUnretire}>{t(ui.unretire, lang)}</button>}
      {can.clone && <button type="button" className="ib-secondary" onClick={handlers.onClone}>{t(ui.clone, lang)}</button>}
    </div>
    <div className="lc-history"><strong>{t(historyTitle, lang)}</strong><ol>{[...rec.history].reverse().map((e) => <li key={e.id}><span>{t(eventLabel[e.type], lang)}{e.type === "unretired" || e.type === "retired" ? ` · v${rec.version}` : ""}</span><small>{demoActorLabel(e.actorId)} · <time dateTime={e.at}>{formatDateTime(e.at, lang)}</time>{e.reason ? <> · <bdi>{e.reason}</bdi></> : null}</small></li>)}</ol></div>
    </>}
  </section>
}

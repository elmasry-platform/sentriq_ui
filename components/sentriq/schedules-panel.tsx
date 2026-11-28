"use client"
// M07 schedules screens. UI only, mock only: the server generates occurrences, dates and audit. Not mounted on any route yet.
import { useMemo, useState } from "react"
import { cancel, createSchedule, CREATABLE_FREQUENCIES, localDateOf, overdueCount, reassign, ScheduleError, upgradeToLatest, isOverdueOccurrence, MIN_SCHEDULE_REASON, type Frequency, type Schedule, type TemplateRef } from "@/lib/schedules/model"
import { S, scheduleError, t, type Lang } from "@/lib/schedules/messages"
import { formatDate, localDigits } from "@/lib/sentriq/format"

type Option = { id: string; label: string }
export function SchedulesPanel({ lang, templates, sites, people, initial = [], actor = "admin" }: {
  lang: Lang; templates: (TemplateRef & { title: string })[]; sites: (Option & { timezone: string })[]; people: Option[]; initial?: Schedule[]; actor?: string
}) {
  const [list, setList] = useState<Schedule[]>(initial)
  const [openId, setOpenId] = useState<string | null>(null)
  const [error, setError] = useState<string>("")
  const [form, setForm] = useState({ templateId: templates[0]?.id ?? "", siteId: sites[0]?.id ?? "", assigneeId: people[0]?.id ?? "", frequency: "weekly" as Frequency, startDate: localDateOf(new Date(Date.now() + 86_400_000).toISOString(), sites[0]?.timezone ?? "UTC"), due: 0, interval: 1, timezone: "", title: "", endDate: "", reviewerId: "" })
  const [reason, setReason] = useState("")
  const [confirmSeries, setConfirmSeries] = useState(false)
  const zones = useMemo(() => { try { return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf("timeZone") } catch { return ["Africa/Cairo", "UTC"] } }, [])
  const run = (fn: () => void) => { try { fn(); setError("") } catch (e) { setError(e instanceof ScheduleError ? scheduleError(e.code, lang) : String(e)) } }
  const update = (s: Schedule) => setList((cur) => cur.map((x) => x.id === s.id ? s : x))
  const name = (opts: Option[], id: string) => opts.find((o) => o.id === id)?.label ?? id
  const open = list.find((s) => s.id === openId)
  const latest = (s: Schedule) => templates.find((x) => x.id === s.templateId)
  const when = (iso: string, tz: string) => localDigits(localDateOf(iso, tz), lang)
  return <section className="sch" dir={lang === "ar" ? "rtl" : "ltr"}>
    <h2>{t(S.title, lang)}</h2>
    <fieldset className="sch-form"><legend>{t(S.create, lang)}</legend>
      <label>{t(S.template, lang)}<select value={form.templateId} onChange={(e) => setForm({ ...form, templateId: e.target.value })}>{templates.map((x) => <option key={x.id} value={x.id}>{x.title} v{x.version}{x.state !== "published" ? ` (${x.state})` : ""}</option>)}</select></label>
      <label>{t(S.titleLabel, lang)}<input type="text" dir="auto" maxLength={200} placeholder={templates.find((x) => x.id === form.templateId)?.title} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
      <label>{t(S.site, lang)}<select value={form.siteId} onChange={(e) => setForm({ ...form, siteId: e.target.value })}>{sites.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
      <label>{t(S.assignee, lang)}<select value={form.assigneeId} onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}>{people.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
      <label>{t(S.frequency, lang)}<select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as Frequency })}>{CREATABLE_FREQUENCIES.map((f) => <option key={f} value={f}>{t(S[f], lang)}</option>)}</select></label>
      <label>{t(S.start, lang)}<input type="text" dir="ltr" inputMode="numeric" placeholder="YYYY-MM-DD" pattern="\d{4}-\d{2}-\d{2}" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></label>
      <label>{t(S.endDate, lang)}<input type="text" dir="ltr" inputMode="numeric" placeholder="YYYY-MM-DD" pattern="\d{4}-\d{2}-\d{2}" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></label>
      <label>{t(S.reviewer, lang)}<select value={form.reviewerId} onChange={(e) => setForm({ ...form, reviewerId: e.target.value })}><option value="">{t(S.noReviewer, lang)}</option>{people.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
      <label>{t(S.interval, lang)}<input type="number" min={1} max={52} step="1" value={form.interval} onChange={(e) => setForm({ ...form, interval: Number(e.target.value) })} /></label>
      <label>{t(S.due, lang)}<input type="number" min={0} max={365} step="1" value={form.due} onChange={(e) => setForm({ ...form, due: Number(e.target.value) })} /></label>
      <label>{t(S.timezone, lang)}<select dir="ltr" value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}><option value="">{sites.find((x) => x.id === form.siteId)?.timezone}</option>{zones.map((z) => <option key={z} value={z}>{z}</option>)}</select></label>
      <small className="ux-muted">{t(S.tzHint, lang)}</small>
      <button type="button" className="ib-primary" onClick={() => run(() => { const tpl = templates.find((x) => x.id === form.templateId)!; const site = sites.find((x) => x.id === form.siteId)!
        const s = createSchedule({ id: `sch_${list.length + 1}`, template: tpl, siteId: site.id, siteTimezone: site.timezone, timezone: form.timezone || undefined, assigneeId: form.assigneeId, frequency: form.frequency, startDate: form.startDate, dueAfterDays: form.due, interval: form.interval, title: form.title.trim() || tpl.title, endDate: form.endDate.trim() || undefined, reviewerId: form.reviewerId || undefined, actor })
        setList([...list, s]); setOpenId(s.id) })}>{t(S.save, lang)}</button>
    </fieldset>
    {error && <p className="lc-error" role="alert">{error}</p>}
    {list.length === 0 ? <p className="ux-muted">{t(S.empty, lang)}</p> : <ul className="sch-list">{list.map((s) => { const od = overdueCount(s); return <li key={s.id}><button type="button" className="sch-row" aria-expanded={openId === s.id} onClick={() => setOpenId(openId === s.id ? null : s.id)}>
      <strong>{s.title}</strong><span>{name(sites, s.siteId)} · {t(S[s.frequency], lang)} · {name(people, s.assigneeId)}</span>
      <span>{t(S.reviewerShort, lang)}: {s.reviewerId ? name(people, s.reviewerId) : t(S.noReviewer, lang)} · {s.endDate ? <>{t(S.ends, lang)} <bdi dir="ltr">{s.endDate}</bdi></> : t(S.noEnd, lang)}</span>
      <span>{t(S.pinned, lang)} {localDigits(`v${s.pinnedVersion}`, lang)}</span><span className={od ? "sch-od" : "ux-muted"}>{od ? `${localDigits(String(od), lang)} ${t(S.overdue, lang)}` : t(S.none, lang)}</span></button></li> })}</ul>}
    {open && <div className="sch-detail">
      {open.status === "cancelled" && <p className="ux-muted">{t(S.cancelled, lang)}</p>}
      {open.status === "active" && <>
      {(latest(open)?.version ?? 0) > open.pinnedVersion && <div className="sch-upgrade"><button type="button" className="ib-secondary" onClick={() => { setConfirmSeries(false); run(() => update(upgradeToLatest(open, latest(open)!, actor, { expectedRevision: open.revision }))) }}>{t(S.useLatest, lang)}</button></div>}
      <label className="lc-field">{t(S.assignee, lang)}<select value={open.assigneeId} onChange={(e) => run(() => update(reassign(open, e.target.value, actor, { expectedRevision: open.revision })))}>{people.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
      <small className="ux-muted">{t(S.reassignNote, lang)}</small>
      <label className="lc-field">{t(S.reason, lang)}<textarea dir="auto" rows={2} value={reason} onChange={(e) => { setReason(e.target.value); setConfirmSeries(false) }} /></label>
      <small className="ux-muted">{t(S.cancelNote, lang)}</small>
      <button type="button" className="ib-secondary" onClick={() => { if (!confirmSeries) { setConfirmSeries(true); window.setTimeout(() => setConfirmSeries(false), 5000); return } setConfirmSeries(false); run(() => { update(cancel(open, reason, actor, { expectedRevision: open.revision })); setReason("") }) }}>{confirmSeries ? t(S.confirmSeries, lang) : t(S.cancelSeries, lang)}</button></>}
      <p className="ux-muted">{t(S.reviewerShort, lang)}: {open.reviewerId ? name(people, open.reviewerId) : t(S.noReviewer, lang)} · {open.endDate ? <>{t(S.ends, lang)} <bdi dir="ltr">{open.endDate}</bdi></> : t(S.noEnd, lang)}</p>
      <h3>{t(S.occurrences, lang)}</h3>
      <ol className="sch-occ">{open.occurrences.map((o) => <li key={o.id} className={isOverdueOccurrence(o) ? "is-overdue" : ""}>
        <strong><bdi>{formatDate(`${o.dueDate}T12:00:00`, lang)}</bdi></strong><span>{t(S[o.status === "open" ? "open" : o.status === "done" ? "done" : "cancelled"], lang)}{o.status === "open" && o.touched ? ` · ${t(S.started, lang)}` : ""} · {localDigits(`v${o.templateVersion}`, lang)}</span>
        <span>{t(S.assignee, lang)}: {name(people, o.assigneeId)}</span>
        {o.status === "cancelled" && o.cancelledOn && <small className="ux-muted">{t(S.cancelledOn, lang).replace("{date}", formatDate(`${o.cancelledOn}T12:00:00`, lang))}{o.cancelReason ? <>: <bdi>{o.cancelReason}</bdi></> : null}</small>}</li>)}</ol>
    </div>}
    <p className="ux-muted">{t(S.note, lang)}</p>
  </section>
}

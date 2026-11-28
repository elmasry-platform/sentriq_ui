"use client"
// DEMO ONLY. Mock data in this browser (localStorage). Not a product page. Lets QA reach states that are hard to reach by hand:
// every photo/file type, a returned inspection with flagged questions, a queued outbox entry for each blocking reason, the no-change resubmit box.
// Built only with NEXT_PUBLIC_DEMO_FIXTURE=1 (off by default). Open /demo-fixture?s=reviews12 (12 review rows, then opens /app/reviews) or /demo-fixture?s=types|returned|approved|compare|queued|conflict|blocked&code=NOT_FOUND|empty. Language: the button here sets the same key the app uses.
import { applyLanguage, storedLanguage } from "@/lib/sentriq/language"
import { defaultReviewerValid } from "@/lib/inspections/policy"
import { useEffect, useState } from "react"
import { SchedulesPanel } from "@/components/sentriq/schedules-panel"
import { createSchedule } from "@/lib/schedules/model"
import { MyWorkInspections } from "@/components/sentriq/my-work-inspections"
import { formRepository } from "@/lib/forms/repository"
import { inspectionHref, runHref } from "@/lib/sentriq/routes"
import { toMyWorkRow, type MyWorkRow } from "@/lib/inspections/my-work"
import { myWorkWords } from "@/lib/sentriq/my-work-i18n"
import { people } from "@/components/sentriq/inspection-shared"
import { InspectionDetail } from "@/components/sentriq/inspections"
import { CompareVersionsDialog } from "@/components/sentriq/compare-versions-dialog"
import { Inspections } from "@/components/sentriq/inspections"
import { FormsLibrary } from "@/components/sentriq/forms-library"
import { InspectionBuilder } from "@/components/sentriq/inspection-builder"
import { InspectionRunner } from "@/components/sentriq/inspection-runner"
import { emptyForm, createQuestion, RUNNER_FIELD_TYPES, type FormDefinition } from "@/lib/forms/domain"
import { inspectionRepository, type InspectionRecord } from "@/lib/inspections/repository"
import { createOutbox, BLOCKING_CODES } from "@/lib/inspections/outbox"
import { resetDemoData, resetDemoBlobs } from "@/lib/inspections/demo-reset"
import { createIndexedDbBlobStore } from "@/lib/inspections/blob-store"

const SCENARIOS: { id: string; label: string }[] = [
  { id: "types", label: "All question types (photo, file, flag, signature, GPS)" },
  { id: "overdue_both", label: "Inspection Overdue only (draft, returned: not on the server). Review Overdue is OFF: no per-stage review due date exists yet. &view=reviews for the review inbox (mock)" },
  { id: "critical_block", label: "Critical flag, 0 review stages, the only final reviewers are the inspector, inactive, or on another site: send is blocked (mock company data)" },
  { id: "schedule_cancel_started", label: "Same schedule, but day 3 already has a STARTED inspection (answers, evidence, history): cancel leaves it open, the empty drafts become Cancelled (mock)" },
  { id: "schedule_cancel", label: "Schedules panel with one daily schedule: open it, write a reason, cancel the series (mock)" },
  { id: "returned", label: "Returned to the inspector, 2 flagged questions" },
  { id: "queued", label: "Queued (offline entry)" },
  { id: "conflict", label: "Conflict (STALE_REVISION)" },
  { id: "expiring", label: "Queued 12 days ago (warning before it is removed)" },
  { id: "wait429", label: "Queued, server busy (429)" },
  { id: "queue3", label: "Queue of 3, the middle one blocked" },
  { id: "hidden", label: "Hidden question: say Yes to a leak, flag the description, then say No (hide dialog)" },
  { id: "returned_sig", label: "Returned with a flagged signature question" },
  { id: "mywork", label: "My Work list (mock rows shaped like v_inspections, grouped by status)" },
  { id: "mywork_expiring", label: "My Work list with the purge warning on the returned card (mock: 2 days left)" },
  { id: "mywork_due", label: "My Work list with the due-date groups switched on (mock due dates)" },
  { id: "mywork_many", label: "My Work list with 35 rows, long titles and one unknown site" },
  { id: "all17", label: "All 17 question types in one form" },
  { id: "review_stage2", label: "Reviewer 2 screen: open Return, flag questions (question number + text), mock" },
  { id: "returned_stage2", label: "Returned by reviewer 2 (stage 2), 2 flagged questions: inspector view" },
  { id: "resumed_stage2", label: "After return from stage 2, only a flagged answer changed: History shows it resumes at reviewer 2" },
  { id: "restarted_stage2", label: "After return from stage 2, another answer also changed: History shows it restarts at reviewer 1" },
  { id: "approved", label: "Approved record: reopen menu and server/device time (20 min skew)" },
  { id: "compare", label: "Form with 2 published versions: Compare versions" },
  { id: "empty", label: "Form with no questions" },
  { id: "inspections_list", label: "Inspections list (real list; press New inspection for the dialog; use role company_admin)" },
  { id: "library", label: "Forms library (opens the real library and builder; send a template for approval, close, reopen)" },
  { id: "builder_published", label: "Builder: a Published template (locked banner, first edit starts v2)" },
  { id: "builder_in_approval", label: "Builder: a template In approval (locked)" },
  { id: "builder_broken", label: "Builder: broken rules (no title, bad formula, review stages 7), press Publish or Send for approval" },
  { id: "forms151", label: "Builder: a form with 151 answerable questions (written past the 150 cap, mock only), press Publish" },
  { id: "held_noreviewer", label: "Queued and HELD: no eligible reviewer (no_independent_reviewer), not retried in the background (mock)" },
  ...BLOCKING_CODES.map((code) => ({ id: `blocked:${code}`, label: `Blocked: ${code}` })),
]

function buildForm(empty: boolean, all = false, hidden = false) {
  const form = emptyForm(); form.title = { en: "Demo inspection form", ar: "نموذج فحص تجريبي" }; const sec = form.sections[0]
  if (hidden) {
    const mk = (type: Parameters<typeof createQuestion>[0], id: string, en: string, ar: string, required = false) => ({ ...createQuestion(type, sec.id), id, required, title: { en, ar } })
    const q1 = mk("boolean", "h1", "Is there a leak?", "هل يوجد تسرب؟", true)
    q1.conditions = [{ id: "c1", sourceQuestionId: "h1", operator: "equals", value: true, targetQuestionId: "h2", effect: "show" }]
    const qs = [q1, mk("long_text", "h2", "Describe the leak", "صف التسرب"), mk("long_text", "h3", "Other notes", "ملاحظات أخرى")]
    form.questions = qs; sec.questionIds = qs.map((q) => q.id); return form
  }
  if (all) {
    const qs = RUNNER_FIELD_TYPES.map((type, i) => ({ ...createQuestion(type, sec.id), id: `t${i + 1}`, required: i % 4 === 0 && type !== "instruction" && type !== "calculated", title: { en: `${type.replaceAll("_", " ")}`, ar: `${type.replaceAll("_", " ")}` } }))
    form.questions = qs; sec.questionIds = qs.map((q) => q.id); return form
  }
  if (empty) { form.questions = []; sec.questionIds = []; return form }
  const mk = (type: Parameters<typeof createQuestion>[0], id: string, en: string, ar: string, required = false) => ({ ...createQuestion(type, sec.id), id, required, title: { en, ar } })
  const qs = [
    mk("single_select", "q1", "Is the area safe?", "هل المنطقة آمنة؟", true),
    mk("photo", "q2", "Photo of the exit door", "صورة باب الخروج"),
    mk("file", "q3", "Attach the permit (PDF)", "أرفق التصريح (PDF)"),
    mk("long_text", "q4", "Notes", "ملاحظات"),
    mk("signature", "q5", "Inspector signature", "توقيع المفتش"),
    mk("gps", "q6", "Location", "الموقع"),
    mk("attestation", "q7", "I confirm the checks were done", "أؤكد إجراء الفحوصات"),
  ]
  const q1 = qs[0].config.choices; if (q1) q1.forEach((c, i) => { c.id = `q1_choice_${i + 1}` })
  form.questions = qs; sec.questionIds = qs.map((q) => q.id)
  return form
}

/** Demo only: write template fixtures straight into the local forms store. forms151 goes past the 150 cap on purpose (the normal save refuses it). */
function seedBuilderFixture(scenario: string): { formId: string; demoState?: "in_approval" } {
  const KEY = "sentriq.forms.repository.v2"
  const mkForm = (id: string, title: string, titleAr: string, n: number, calc = false) => {
    const f = emptyForm(); f.id = id; f.title = { en: title, ar: titleAr }; f.category = "Demo"
    const sec = { id: `${id}_s1`, title: { en: "Section 1", ar: "القسم 1" }, description: { en: "", ar: "" }, questionIds: [] as string[] }
    f.sections = [sec]; f.questions = []
    for (let i = 0; i < n; i++) { const q = createQuestion("short_text", sec.id); q.title = { en: `Check ${i + 1}`, ar: `فحص ${i + 1}` }; f.questions.push(q); sec.questionIds.push(q.id) }
    if (calc) { const q = createQuestion("calculated", sec.id); q.title = { en: "Total", ar: "المجموع" }; q.config = { ...q.config, formula: "{{nope}} + 1", dependencies: ["nope"] }; f.questions.push(q); sec.questionIds.push(q.id) }
    return f
  }
  let form: FormDefinition, demoState: "in_approval" | undefined
  if (scenario === "builder_published") { form = mkForm("fx_published", "Fixture: published template", "قالب منشور تجريبي", 3); form.status = "Published"; form.publishedVersions = [{ id: "fx_pv1", version: 1, publishedAt: new Date().toISOString(), snapshot: structuredClone(form) }] }
  else if (scenario === "builder_in_approval") { form = mkForm("fx_in_approval", "Fixture: template in approval", "قالب بانتظار الاعتماد", 3); demoState = "in_approval" }
  else if (scenario === "builder_broken") { form = mkForm("fx_broken", "", "", 2, true); form.reviewStages = 7 }
  else { form = mkForm("fx_151", "Fixture: 151 questions", "نموذج بـ 151 سؤالًا", 151) }
  const data = (() => { try { const x = JSON.parse(localStorage.getItem(KEY) ?? "null"); return x && x.schemaVersion === 2 && Array.isArray(x.forms) ? x : { schemaVersion: 2, forms: [] } } catch { return { schemaVersion: 2, forms: [] } } })()
  data.forms = [form, ...data.forms.filter((x: { id: string }) => x.id !== form.id)]
  localStorage.setItem(KEY, JSON.stringify(data))
  return { formId: form.id, demoState }
}

export function DemoFixture() {
  const [builder, setBuilder] = useState<{ formId: string; demoState?: "in_approval"; language: "en" | "ar" } | null>(null)
  const [libLang, setLibLang] = useState<"en" | "ar" | null>(null)
  const [listLang, setListLang] = useState<"en" | "ar" | null>(null)
  const [listRoute, setListRoute] = useState("/app/inspections")
  const [backOnline, setBackOnline] = useState(false)
  const [showCompare, setShowCompare] = useState(false)
  const [state, setState] = useState<{ record: InspectionRecord; template: never; language: "en" | "ar"; scenario: string } | null>(null)
  useEffect(() => {
    const p = new URLSearchParams(location.search)
    // Demo only: &reviewers=0 means the company has no other independent reviewer (publish is blocked); &reviewers=2 means it has some. Mock only.
    if (p.get("reviewers") !== null) { try { sessionStorage.setItem("sentriq-demo-reviewers", String(Number(p.get("reviewers")) || 0)) } catch { /* mock only */ } }
    const scenario = p.get("s") === "blocked" ? `blocked:${p.get("code") ?? "NOT_FOUND"}` : (p.get("s") ?? "types")
    if (scenario === "reviews12") {
      // Demo only: 12 submitted inspections in the demo workspace, so the reviewer inbox (/app/reviews) has a long list. Local data, mock only. Open as a reviewer role.
      const WS = "ws_northstar", titles = ["Daily site safety walk", "Scaffold check", "Fire extinguisher round", "Forklift pre-use", "Housekeeping audit", "Electrical panel check", "PPE compliance", "Chemical store check", "Excavation inspection", "Crane daily check", "Emergency exit check", "First aid kit check"]
      const siteIds = people.find((x) => x.id === "u_r1")?.siteIds ?? [] // the reviewer's own sites, so all 12 rows show
      if (inspectionRepository.list(WS).filter((x) => x.title.startsWith("Review demo")).length < 12) titles.forEach((title, k) => {
        const day = 86_400_000, dueAt = new Date(Date.now() + (k % 3 === 0 ? -(k + 1) : k + 1) * day).toISOString()
        const rec = inspectionRepository.create({ workspaceId: WS, siteId: siteIds[k % siteIds.length] ?? "s1", templateId: "form_demo", templateVersion: 1, title: `Review demo ${String(k + 1).padStart(2, "0")}: ${title}`, inspectorId: "u_inspector", dueAt })
        try { inspectionRepository.submit(rec.id, [], rec.revision) } catch { /* mock only */ }
      })
      location.replace("/app/reviews"); return
    }
    const language = (storedLanguage()) as "en" | "ar"
    if (scenario === "overdue_both") {
      // Demo only, mock data in this browser: past-due records in every state. Due days are in the assignment zone (Africa/Cairo).
      const WS = "ws_northstar", insp = people.find((x) => x.id === "u_inspector"), site = insp?.siteIds?.[0] ?? "s1", day = 86_400_000
      const due = (n: number) => new Date(Date.now() + n * day).toISOString()
      if (!inspectionRepository.list(WS).some((x) => x.title.startsWith("Overdue demo"))) {
        const mk = (title: string, n: number) => inspectionRepository.create({ workspaceId: WS, siteId: site, templateId: "form_demo", templateVersion: 1, title: `Overdue demo: ${title}`, inspectorId: "u_inspector", dueAt: due(n) })
        mk("draft, not sent, 3 days late", -3); mk("draft, due in 2 days", 2)
        const ret = mk("returned, 1 day late", -1); try { const s = inspectionRepository.submit(ret.id, [], ret.revision); inspectionRepository.review(ret.id, { decision: "returned", actorId: "u_r1", reason: "Please check again.", flaggedQuestionIds: [], expectedRevision: s.revision } as never) } catch { /* mock only */ }
        const sub = mk("submitted, inspection due 2 days ago (not Overdue: it reached the server)", -2); try { inspectionRepository.submit(sub.id, [], sub.revision) } catch { /* mock only */ }
        const sub2 = mk("submitted, due in 4 days", 4); try { inspectionRepository.submit(sub2.id, [], sub2.revision) } catch { /* mock only */ }
      }
      setListRoute(p.get("view") === "reviews" ? "/app/reviews" : "/app/inspections")
      document.documentElement.lang = language; document.documentElement.dir = language === "ar" ? "rtl" : "ltr"; setListLang(language); return
    }
    if (scenario === "inspections_list") { document.documentElement.lang = language; document.documentElement.dir = language === "ar" ? "rtl" : "ltr"; setListLang(language); return }
    if (scenario === "library") { document.documentElement.lang = language; document.documentElement.dir = language === "ar" ? "rtl" : "ltr"; setLibLang(language); return }
    if (scenario.startsWith("builder_") || scenario === "forms151") { document.documentElement.lang = language; document.documentElement.dir = language === "ar" ? "rtl" : "ltr"; setBuilder({ ...seedBuilderFixture(scenario), language }); return }
    document.documentElement.lang = language; document.documentElement.dir = language === "ar" ? "rtl" : "ltr"
    const form = buildForm(scenario === "empty", scenario === "all17", scenario === "hidden")
    const template = { id: "form_demo", title: form.title, version: 1, snapshot: form }
    const ws = `ws_demo_${scenario}`; const userId = "u_demo"
    // Demo only: put the fixture form in the local forms library, so detail and history pages can name its questions (not "q1, q2").
    if (form.questions.some((q) => q.type !== "instruction")) formRepository.save({ ...structuredClone(form), id: "form_demo", status: "Published", publishedVersions: [{ id: "pv_demo", version: 1, publishedAt: new Date().toISOString(), snapshot: structuredClone(form) as never }] } as never)
    let r = inspectionRepository.list(ws)[0]
    if (!r) r = inspectionRepository.create({ workspaceId: ws, siteId: people.find((person) => person.id === "u_inspector")?.siteIds[0] ?? "s1", templateId: "form_demo", templateVersion: 1, title: "DEMO inspection", inspectorId: "u_inspector" })
    if (scenario === "critical_block" && r.status === "draft" && !(r.findings?.length)) {
      r = inspectionRepository.saveDraft(r.id, [{ questionId: "q1", value: form.questions[0]?.config.choices?.[0]?.id ?? "" }], r.revision, [{ id: "fnd_demo", questionId: "q1", title: "Gas smell near the dock", description: "", priority: "critical" }])
    }
    if (scenario === "returned_sig" && r.status === "draft") {
      const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
      let x = inspectionRepository.submit(r.id, [{ questionId: "q1", value: form.questions[0].config.choices?.[1]?.id ?? "" }, { questionId: "q5", value: png }], r.revision)
      for (const stage of ["reviewer_1", "reviewer_2"] as const) x = inspectionRepository.review(r.id, { decision: "approved", actorId: ({ reviewer_1: "u_r1", reviewer_2: "u_r2", final_reviewer: "u_final" } as const)[stage], expectedRevision: x.revision, stage } as never)
      x = inspectionRepository.review(r.id, { decision: "returned", actorId: "u_r1", reason: "Please sign again.", flaggedQuestionIds: ["q5"], expectedRevision: x.revision } as never)
      r = x
    }
    if (scenario === "returned" && r.status === "draft") {
      let x = inspectionRepository.submit(r.id, [{ questionId: "q1", value: form.questions[0].config.choices?.[1]?.id ?? "" }, { questionId: "q4", value: "Fire exit was blocked by boxes." }], r.revision)
      for (const stage of ["reviewer_1", "reviewer_2"] as const) x = inspectionRepository.review(r.id, { decision: "approved", actorId: ({ reviewer_1: "u_r1", reviewer_2: "u_r2", final_reviewer: "u_final" } as const)[stage], expectedRevision: x.revision, stage } as never)
      x = inspectionRepository.review(r.id, { decision: "returned", actorId: "u_r1", reason: "Photo is not clear, please check again.", flaggedQuestionIds: ["q1", "q2"], expectedRevision: x.revision } as never)
      r = x
    }
    if (scenario.endsWith("_stage2") && r.status === "draft") {
      const tick = () => { const t = Date.now(); while (Date.now() - t < 3) { /* demo only: distinct timestamps so History keeps the real order */ } }
      const C = form.questions[0].config.choices ?? []
      let x = inspectionRepository.submit(r.id, [{ questionId: "q1", value: C[1]?.id ?? "" }, { questionId: "q4", value: "Fire exit was blocked by boxes." }], r.revision)
      tick(); x = inspectionRepository.review(r.id, { decision: "approved", actorId: "u_r1", expectedRevision: x.revision, stage: "reviewer_1" } as never)
      if (scenario !== "review_stage2") {
        tick(); x = inspectionRepository.review(r.id, { decision: "returned", actorId: "u_r2", reason: "Photo is not clear, please check again.", flaggedQuestionIds: ["q1", "q2"], expectedRevision: x.revision } as never)
        tick(); if (scenario !== "returned_stage2") x = inspectionRepository.submit(r.id, [{ questionId: "q1", value: C[0]?.id ?? "" }, { questionId: "q4", value: scenario === "restarted_stage2" ? "Fire exit was cleared and checked." : "Fire exit was blocked by boxes." }], x.revision)
      }
      r = x
    }
    if (scenario === "approved" && r.status === "draft") {
      let x = inspectionRepository.submit(r.id, [{ questionId: "q1", value: form.questions[0].config.choices?.[0]?.id ?? "" }], r.revision, [], undefined, { deviceAt: new Date(Date.now() - 20 * 60000).toISOString() })
      for (const stage of ["reviewer_1", "reviewer_2", "final_reviewer"] as const) x = inspectionRepository.review(r.id, { decision: "approved", actorId: ({ reviewer_1: "u_r1", reviewer_2: "u_r2", final_reviewer: "u_final" } as const)[stage], expectedRevision: x.revision, stage } as never)
      r = x
    }
    const ob = createOutbox({ userId, workspaceId: ws })
    const queuedLike = scenario === "queued" || scenario === "wait429" || scenario === "expiring" || scenario === "conflict" || scenario === "held_noreviewer" || scenario.startsWith("blocked:")
    if (queuedLike && !ob.entry(r.id)) {
      ob.enqueue({ inspectionId: r.id, expectedRevision: r.revision, answers: [{ questionId: "q1", value: scenario.startsWith("blocked:evidence_ref") ? ["ev_demo_1", "ev_demo_2"] : form.questions[0]?.config.choices?.[0]?.id ?? "" }], findings: [] })
      const code = scenario === "wait429" ? "rate_limited" : scenario === "conflict" ? "STALE_REVISION" : scenario === "held_noreviewer" ? "no_independent_reviewer" : scenario.startsWith("blocked:") ? scenario.slice(8) : ""
      if (scenario === "expiring") { const k = Object.keys(localStorage).find((x) => x.includes("outbox.v2")); if (k) { const rows = JSON.parse(localStorage.getItem(k) ?? "[]"); rows.forEach((row: { queuedAt: string }) => { row.queuedAt = new Date(Date.now() - 12.5 * 86_400_000).toISOString() }); localStorage.setItem(k, JSON.stringify(rows)) } }
      if (code) ob.flush({ submit: () => { throw Object.assign(new Error("demo"), { code, ...(code.startsWith("evidence_ref") ? { questionId: "q1", evidenceId: "ev_demo_2" } : {}) }) } } as never, true)
    }
    setState({ record: inspectionRepository.get(r.id) ?? r, template: template as never, language, scenario })
  }, [])
  if (listLang) return <main style={{ padding: 16 }} dir={listLang === "ar" ? "rtl" : "ltr"}><Inspections route={listRoute} language={listLang} role={sessionStorage.getItem("sentriq-demo-role") || "company_admin"} /></main>
  if (libLang) return <main style={{ padding: 16 }} dir={libLang === "ar" ? "rtl" : "ltr"}><FormsLibrary language={libLang} /></main>
  if (builder) return <InspectionBuilder formId={builder.formId} demoState={builder.demoState} language={builder.language} onClose={() => { location.href = "/demo-fixture?s=types" }} />
  if (!state) return null
  if (state.scenario === "schedule_cancel" || state.scenario === "schedule_cancel_started") return <SchedDemo language={state.language} started={state.scenario === "schedule_cancel_started"} />
  if (state.scenario.startsWith("mywork")) return <MyWorkDemo scenario={state.scenario} targetId={state.record.id} language={state.language} setLang={(l) => { applyLanguage(l); location.reload() }} />
  if (state.scenario === "queue3") return <QueueDemo language={state.language} setLang={(l) => { applyLanguage(l); location.reload() }} />
  const setLang = (l: "en" | "ar") => { applyLanguage(l); location.reload() }
  const compareForm = (() => {
    if (state.scenario !== "compare") return null
    const f = buildForm(false); const { publishedVersions: _omit, ...snap1 } = structuredClone(f)
    const snap2 = structuredClone(snap1); snap2.questions[0].title.en = "Is the whole area safe?"; snap2.questions[3].required = true; snap2.questions.splice(6, 1); snap2.sections[0].questionIds = snap2.questions.map((q) => q.id)
    return { ...f, status: "Published" as const, publishedVersions: [{ id: "v1", version: 1, publishedAt: "2026-01-01T00:00:00.000Z", snapshot: snap1 }, { id: "v2", version: 2, publishedAt: "2026-02-01T00:00:00.000Z", snapshot: snap2 }] } as never
  })()
  const reset = async () => { resetDemoData(localStorage); try { await resetDemoBlobs(createIndexedDbBlobStore()) } catch { /* no IndexedDB: nothing to remove */ } location.reload() }
  return <main className="main-content">
    <div role="note" style={{ background: "#fff3cd", border: "1px solid #c9a227", padding: 8, margin: "8px 0", fontSize: 13, boxSizing: "border-box", maxWidth: "100%", overflowWrap: "anywhere" }}>
      <strong>DEMO ONLY</strong> · mock data in this browser · not a product page
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
        {SCENARIOS.map((s) => <a key={s.id} href={`/demo-fixture?s=${s.id.replace(":", "&code=")}`} style={{ textDecoration: s.id === state.scenario ? "underline" : "none" }}>{s.label}</a>)}
      </div>
      <div style={{ marginTop: 6, display: "flex", gap: 8 }}><button type="button" onClick={() => setLang("en")}>EN</button><button type="button" onClick={() => setLang("ar")}>AR</button><button type="button" onClick={reset}>Reset demo data</button></div>
      {state.scenario === "queued" && <p style={{ margin: "6px 0 0" }}><button type="button" onClick={() => { setBackOnline(true); window.setTimeout(() => window.dispatchEvent(new Event("online")), 50) }}>{backOnline ? "Device is online (demo)" : "Simulate: device back online"}</button></p>}
      {state.scenario === "returned" && <p style={{ margin: "6px 0 0" }}>No-change resubmit box: leave the answers as they are and press Submit.</p>}
    </div>
    {state.scenario === "compare" && compareForm && <p><button type="button" onClick={() => setShowCompare(true)}>Compare versions</button>{showCompare && <CompareVersionsDialog form={compareForm} language={state.language} onClose={() => setShowCompare(false)} />}</p>}
    {state.scenario === "approved" && <InspectionDetail record={state.record} template={state.template} language={state.language} role="company_superadmin" fromReviews={false} onChange={(r) => setState({ ...state, record: r })} />}
    {["review_stage2", "resumed_stage2", "restarted_stage2"].includes(state.scenario) && <InspectionDetail record={state.record} template={state.template} language={state.language} role="reviewer_2" fromReviews={true} onChange={(r) => setState({ ...state, record: r })} />}
    {state.scenario !== "approved" && state.scenario !== "compare" && !["review_stage2", "resumed_stage2", "restarted_stage2"].includes(state.scenario) && <InspectionRunner forceOffline={(state.scenario === "queued" && !backOnline) || state.scenario === "wait429" || state.scenario === "expiring" || state.scenario === "held_noreviewer"} userId="u_demo" reviewRouting={state.scenario === "critical_block" ? { templateStages: 0, defaultReviewerValid: defaultReviewerValid([{ id: "u_demo", companyId: "c1", active: true, permissions: ["final_reviewer"], siteIds: ["s1"] }, { id: "u_old", companyId: "c1", active: false, permissions: ["final_reviewer"], siteIds: ["s1"] }, { id: "u_far", companyId: "c1", active: true, permissions: ["final_reviewer"], siteIds: ["s9"] }], { companyId: "c1", siteId: "s1", inspectorId: "u_demo" }) } : undefined} record={state.record} template={state.template} language={state.language} onChange={(r) => setState({ ...state, record: r })} onExit={() => location.reload()} />}
  </main>
}

/** DEMO ONLY: three queued entries, the middle one is rejected (reply required). "Send all" must send 1 and 3 and block 2. Memory only, no storage. */
function QueueDemo({ language, setLang }: { language: "en" | "ar"; setLang: (l: "en" | "ar") => void }) {
  const [box] = useState(() => { const mem = new Map<string, string>(); const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }; const b = createOutbox({ userId: "u_demo", workspaceId: "ws_queue3" }, store); for (const id of ["INS-A", "INS-B", "INS-C"]) b.enqueue({ inspectionId: id, expectedRevision: 1, answers: [{ questionId: "q1", value: id }], findings: [] }); return b })
  const [rows, setRows] = useState<{ id: string; state: string; code: string }[]>(() => box.read().map((e) => ({ id: e.inspectionId, state: e.state, code: e.lastError ?? "" })))
  const [log, setLog] = useState("")
  const repo = { applyOps: (id: string) => id === "INS-B" ? [{ ok: false as const, code: "REPLY_REQUIRED" }] : [{ ok: true as const }] }
  const sendAll = () => { const results = box.flush(repo as never, true); setLog(results.map((r) => `${r.inspectionId}: ${r.outcome}`).join(", ")); setRows(["INS-A", "INS-B", "INS-C"].map((id) => { const e = box.entry(id); const r = results.find((x) => x.inspectionId === id); return { id, state: e ? e.state : (r?.outcome === "submitted" ? "submitted" : "gone"), code: e?.lastError ?? "" } })) }
  return <main className="main-content" dir={language === "ar" ? "rtl" : "ltr"}>
    <div role="note" style={{ background: "#fff3cd", border: "1px solid #c9a227", padding: 8, margin: "8px 0", fontSize: 13 }}><strong>DEMO ONLY</strong> · queue of 3, the middle one is blocked <button type="button" onClick={() => setLang("en")}>EN</button> <button type="button" onClick={() => setLang("ar")}>AR</button></div>
    <ul data-testid="queue3">{rows.map((r) => <li key={r.id} data-state={r.state}>{r.id}: {r.state}{r.code ? ` (${r.code})` : ""}</li>)}</ul>
    <button type="button" className="button-primary" onClick={sendAll}>{language === "ar" ? "إرسال الكل" : "Send all"}</button>
    {log && <p data-testid="queue3-log">{log}</p>}
  </main>
}

/** DEMO ONLY: My Work with mock rows. Column names are my guess at a v_inspections row, not DE's list. Dates are set from today so the groups stay filled. */
function SchedDemo({ language, started = false }: { language: "en" | "ar"; started?: boolean }) {
  const [initial] = useState(() => { const day = 86_400_000, iso = (n: number) => new Date(Date.now() + n * day).toISOString().slice(0, 10)
    const made = [createSchedule({ id: "sch_demo", template: { id: "t1", version: 1, state: "published", title: "Fire Prevention Checklist" }, siteId: "s1", siteTimezone: "Africa/Cairo", assigneeId: "u_inspector", frequency: "daily", startDate: iso(1), endDate: iso(5), dueAfterDays: 0, actor: "admin", title: "Daily fire check" })]
    // Mock only: day 3 is started (the inspector wrote answers), so cancel must leave it alone.
    if (started) made[0] = { ...made[0], occurrences: made[0].occurrences.map((o, k) => k === 2 ? { ...o, touched: true } : o) }
    return made })
  return <main className="main-content" dir={language === "ar" ? "rtl" : "ltr"}>
    <div role="note" style={{ background: "#fff3cd", border: "1px solid #c9a227", padding: 8, margin: "8px 0", fontSize: 13 }}><strong>DEMO ONLY</strong> · Schedules, mock only</div>
    <SchedulesPanel lang={language} actor="admin" templates={[{ id: "t1", version: 1, state: "published", title: "Fire Prevention Checklist" }]} sites={[{ id: "s1", label: "Warehouse B", timezone: "Africa/Cairo" }]} people={[{ id: "u_inspector", label: "Youssef Nabil" }, { id: "admin", label: "Admin" }]} initial={initial} />
  </main>
}
function MyWorkDemo({ scenario, targetId, language, setLang }: { scenario: string; targetId: string; language: "en" | "ar"; setLang: (l: "en" | "ar") => void }) {
  const ar = language === "ar"
  const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` }
  // Mock rows shaped like v_inspections (camelCase) plus the joined templateTitle, siteName, returnedReason, dueDate. In the real app these come from the forms list, the sites and the reviews call.
  const row = (id: string, templateTitle: string, siteName: string, status: string, dueDate: string | null = null, returnedReason: string | null = null, inspectorId = "u_inspector", revision = 1): MyWorkRow => ({ id, workspaceId: "ws_demo", siteId: "s1", templateId: "t1", templateVersion: 1, title: templateTitle, inspectorId, status, revision, createdAt: "2026-11-01T08:00:00Z", updatedAt: `2026-11-${String(10 + (Number(id.slice(-2)) % 18)).padStart(2, "0")}T08:00:00Z`, templateTitle, siteName, returnedReason, dueDate })
  const reason = ar ? "الصورة غير واضحة، يرجى المراجعة مرة أخرى." : "Photo is not clear, please check again."
  const base = [
    row("INS-9001", "Site Safety Walkthrough", "Central Operations", "draft", day(-3)),
    row("INS-9002", "Fire Prevention Checklist", "Warehouse B", "returned", day(-1), reason, "u_inspector", 3),
    row("INS-9003", "Environmental Controls Review", "Central Operations", "draft", day(0), null, "u_inspector", 4),
    row("INS-9004", "Site Safety Walkthrough", "Warehouse B", "draft", day(3)),
    row("INS-9005", "Forklift Pre-use Check", "Central Operations", "draft", day(20)),
    row("INS-9006", "Housekeeping Round", "Warehouse B", "draft"),
    row("INS-9007", "Site Safety Walkthrough", "Central Operations", "in_review", day(-2), null, "u_inspector", 5),
    row("INS-9008", "Fire Prevention Checklist", "Warehouse B", "draft", day(1), null, "u_other"),
  ]
  const longTitle = "Quarterly Hazardous Materials Storage and Handling Compliance Inspection for the Eastern Distribution Annex Building"
  const many = Array.from({ length: 34 }, (_, i) => row(`INS-91${String(i).padStart(2, "0")}`, i % 5 === 0 ? longTitle : `Routine Check ${i + 1}`, i % 3 === 0 ? "East Logistics Hub, Loading Dock Area Number Four" : "Warehouse B", i % 7 === 0 ? "returned" : i % 11 === 0 ? "submitted" : "draft", i % 4 === 0 ? null : day((i % 15) - 4), i % 7 === 0 ? reason : null, "u_inspector", i % 2 ? 1 : 2))
  // The real list has no due dates yet (none on inspections until 069). Only the mywork_due scenario (switch on) keeps the mock dates; the other two strip them.
  const noDue = (list: MyWorkRow[]) => (scenario === "mywork_due" ? list : list.map((r) => ({ ...r, dueDate: null })))
  // One row whose site is not in the sites list: it must show the plain word "Site" / "الموقع", never the id (built through the real mapper).
  const unknownSite = toMyWorkRow({ id: "INS-9199", workspaceId: "ws_demo", siteId: "3f2a9c1e-7b44-4d0e-9a51-c0ffee123456", templateId: "t1", templateVersion: 1, title: "Gate Security Round", inspectorId: "u_inspector", status: "returned", revision: 2, createdAt: "2026-11-01T08:00:00Z", updatedAt: "2026-12-31T08:00:00Z" }, { templates: {}, sites: {}, siteFallback: myWorkWords[language].site, reasons: { "INS-9199": reason } })
  const rows = noDue(scenario === "mywork_many" ? [unknownSite, ...many] : base)
  // Demo only: every Start, Continue and Fix link opens the one demo inspection that exists here, so the run page opens.
  const hrefFor = (_id: string, kind: "run" | "view") => (kind === "run" ? runHref(targetId) : inspectionHref(targetId))
  return <main className="main-content" dir={language === "ar" ? "rtl" : "ltr"}>
    <div role="note" style={{ background: "#fff3cd", border: "1px solid #c9a227", padding: 8, margin: "8px 0", fontSize: 13 }}><strong>DEMO ONLY</strong> · My Work, mock rows (mock only; links open the one demo inspection) <button type="button" onClick={() => setLang("en")}>EN</button> <button type="button" onClick={() => setLang("ar")}>AR</button></div>
    <MyWorkInspections rows={rows} inspectorId="u_inspector" language={language} hrefFor={hrefFor} dueGroups={scenario === "mywork_due"} expiring={scenario === "mywork_expiring" && rows.find((r) => r.status === "returned") ? { [rows.find((r) => r.status === "returned")!.id]: 2 } : undefined} />
  </main>
}

"use client"

import { appLocal } from "@/lib/storage-ns"
import { syncHeadingKey } from "@/lib/inspections/sync-heading"
import { validationMessage } from "@/lib/forms/validation-messages"
import { inspectionHref } from "@/lib/sentriq/routes"
import Link from "@/components/sentriq/app-link"
import { useEffect, useMemo, useRef, useState } from "react"
import { Clock3, AlertTriangle, CloudOff, RefreshCw, MapPin, ArrowLeft, Check, CheckCircle2, ChevronLeft, ChevronRight, Flag, Upload, WifiOff } from "lucide-react"
import { evaluateFormula, getQuestionRuntimeStates, roundCalculated, RUNNER_FIELD_TYPES, validateAnswer, type Question } from "@/lib/forms/domain"
import { inspectionRepository, type InspectionAnswer, type InspectionFinding, type InspectionRecord } from "@/lib/inspections/repository"
import { expiringNotice, purgedNotice } from "@/lib/inspections/messages"
import { OUTBOX_MAX_AGE_DAYS } from "@/lib/inspections/policy"
import { createOutbox } from "@/lib/inspections/outbox"
import { createIndexedDbBlobStore, evidenceBase, persistFiles, restoreFiles, wipeInspectionFiles, type BlobStore } from "@/lib/inspections/blob-store"
import { FlagPhotoList } from "./flag-photo-list"
import { removeEvidenceId, inferBadEvidenceId, EVIDENCE_REF_CODES } from "@/lib/inspections/outbox"
import { EVIDENCE_PHOTO_ACCEPT, EVIDENCE_FILE_ACCEPT } from "@/lib/inspections/policy"
import { sha256Hex } from "@/lib/inspections/evidence"
import { heldBadge, heldSendAgain, heldLine, blockedReason, blockedReasonText, criticalFlagNote, criticalBlockedText } from "@/lib/inspections/messages"
import { minReviewStages, wipeFilesAfterSubmit, criticalSendBlocked, type ReviewRouting } from "@/lib/inspections/policy"
import { cleanupDone } from "@/lib/inspections/pending-wipe"
import { filterEvidence, usedEvidenceBytes, usedEvidenceCount } from "@/lib/inspections/evidence"
import { confirmedHiddenKey, droppedAnswers, effectiveAnswers, hiddenIdsForChange, loadConfirmedHidden, saveConfirmedHidden, visibilityAnswers } from "@/lib/inspections/hidden"
import { changedQuestions, MAX_REPLY_LENGTH, clampReply, resubmitCheck, type ResubmitCheck } from "@/lib/inspections/policy"
import { GPS_MANUAL_ENTRY_NEEDS_FORM_FLAG, HIDDEN_ANSWER_RULE } from "@/lib/inspections/policy"
import { differingAnswers, SyncConflict, type ConflictItem } from "@/components/sentriq/sync-conflict"
import { errorMessage, formatDateTime, formatTime, formatNumber, localDigits, normalizeNumberInput, NORMALIZED_INPUT_TYPES, plural, type Language } from "@/lib/sentriq/format"
import { words } from "@/lib/sentriq/inspections-i18n"
import { demoActorLabel } from "@/lib/sentriq/demo-permissions"
import { FINDING_TITLE_MAX, FLUSH_MIN_VISIBLE_MS } from "@/lib/inspections/policy"
import { createWaitResender } from "@/lib/inspections/resend"
import { MAX_AUTO_RETRIES, isWaitCode, retryAfterMs } from "@/lib/inspections/server-contract"
import { SignaturePad } from "@/components/sentriq/signature-pad"
import { Dialog } from "@/components/sentriq/dialog"
import { answersToRows, isAnswered, personName, questionLabel, type Template } from "@/components/sentriq/inspection-shared"

type SaveState = "clean" | "dirty" | "saving" | "saved"
type SyncState = "draft" | "queued" | "syncing" | "submitted" | "conflict" | "blocked"
type Props = { userId: string; record: InspectionRecord; template?: Template; language: Language; onChange: (record: InspectionRecord) => void; onExit: () => void; /** DEMO fixture only: treat the device as offline so a queued entry stays queued. */ forceOffline?: boolean; /** Company routing, from the caller. Undefined = not known yet: nothing is blocked. */ reviewRouting?: ReviewRouting }

function priorityText(priority: string, language: Language) { const ar: Record<string, string> = { low: "منخفضة", medium: "متوسطة", high: "عالية", critical: "حرجة" }; const en: Record<string, string> = { low: "Low", medium: "Medium", high: "High", critical: "Critical" }; return (language === "ar" ? ar : en)[priority] ?? priority }

export function InspectionRunner({ userId, record: initial, template, language, onChange, onExit, forceOffline = false, reviewRouting }: Props) {
  const isOnline = () => !forceOffline && navigator.onLine
  const rtl = language === "ar"
  const t = words[language]
  const form = template?.snapshot
  // Picked photos and files live in IndexedDB so a refresh or a closed tab does not lose them (G-3).
  const blobStore = useMemo<BlobStore | undefined>(() => { try { return typeof indexedDB === "undefined" ? undefined : createIndexedDbBlobStore() } catch { return undefined } }, [])
  const evidenceScope = evidenceBase({ userId, workspaceId: initial.workspaceId }, initial.id)
  const [storageNote, setStorageNote] = useState("")
  // One queue per user and company. Another person on the same phone never sees or sends it.
  const outbox = useMemo(() => createOutbox({ userId: userId, workspaceId: initial.workspaceId }), [userId, initial.inspectorId, initial.workspaceId])
  const [record, setRecord] = useState(initial)
  const [purged, setPurged] = useState(0)
  useEffect(() => { setPurged(outbox.takePurged()) }, [outbox])
  const purgeNote0 = purged > 0 ? <p className="inspection-offline" role="status">{purgedNotice(OUTBOX_MAX_AGE_DAYS, language)}</p> : null
  const expiring = useMemo(() => outbox.expiring([initial.id]).find((x) => x.inspectionId === initial.id), [outbox, initial.id])
  const expiringNote = expiring ? <p className="inspection-offline" role="status">{expiringNotice(expiring.daysLeft, language)}</p> : null
  const purgeNote = <>{purgeNote0}{expiringNote}{storageNote && <p className="inspection-offline" role="alert">{storageNote}</p>}</>
  const [sectionIndex, setSectionIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<string, unknown>>(() => Object.fromEntries(initial.answers.map((item) => [item.questionId, item.value])))
  const [touched, setTouched] = useState<Set<string>>(new Set())
  const [attempted, setAttempted] = useState(false)
  const [evidenceUrls, setEvidenceUrls] = useState<Record<string, string[]>>({})
  const [findings, setFindings] = useState<InspectionFinding[]>(initial.findings ?? [])
  const [reply, setReply] = useState("")
  const [replyAsked, setReplyAsked] = useState(false)
  const confirmedKey = confirmedHiddenKey({ workspaceId: initial.workspaceId, userId }, initial.id)
  const [confirmedHidden, setConfirmedHidden] = useState<string[]>(() => (!appLocal() ? [] : loadConfirmedHidden(appLocal()!, confirmedKey)))
  useEffect(() => { if (appLocal()) saveConfirmedHidden(appLocal()!, confirmedKey, confirmedHidden) }, [confirmedHidden, confirmedKey])
  const [pendingHide, setPendingHide] = useState<{ question: Question; value: unknown; hiddenIds: string[] } | null>(null)
  const [flagging, setFlagging] = useState<Question | null>(null)
  const [evidenceProblem, setEvidenceProblem] = useState<Record<string, string>>({})
  const [flagPhotoError, setFlagPhotoError] = useState("")
  const [draftFinding, setDraftFinding] = useState({ title: "", description: "", priority: "medium" as InspectionFinding["priority"], photos: [] as { name: string; size: number; sha256?: string; file?: File }[] })
  const [showReview, setShowReview] = useState(false)
  const [syncState, setSyncState] = useState<SyncState>(() => { if (initial.status === "submitted") return "submitted"; const entry = createOutbox({ userId: userId, workspaceId: initial.workspaceId }).entry(initial.id); return entry ? (entry.state === "conflict" ? "conflict" : entry.state === "blocked" ? "blocked" : "queued") : "draft" })
  const [conflictItems, setConflictItems] = useState<ConflictItem[] | null>(null)
  const [serverRows, setServerRows] = useState<InspectionAnswer[]>([])
  const [locationNote, setLocationNote] = useState("")
  const done = syncState !== "draft"
  const [conflict, setConflict] = useState(false)
  const [message, setMessage] = useState("")
  const [saveState, setSaveState] = useState<SaveState>("clean")
  const [savedTime, setSavedTime] = useState("")
  const [online, setOnline] = useState(!forceOffline)
  const [stillOffline, setStillOffline] = useState(false)
  const busyRetries = useRef(0)
  const [serverProblem, setServerProblem] = useState(false)
  const busyTimer = useRef<number | undefined>(undefined)
  const resender = useRef(createWaitResender())
  const flushTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => { resender.current.cancel(initial.id); window.clearTimeout(busyTimer.current); window.clearTimeout(flushTimer.current) }, [])
  const [signedAt, setSignedAt] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const sending = useRef(false)
  const topRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setRecord(initial) }, [initial])
  useEffect(() => {
    const update = () => setOnline(isOnline())
    update()
    window.addEventListener("online", update); window.addEventListener("offline", update)
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update) }
  }, [])

  const sections = form?.sections ?? []
  const currentSection = sections[sectionIndex]
  // Calculated questions are filled from the other answers. Keep them out of the typed state so they always match.
  const values = useMemo(() => {
    if (!form) return answers
    const next = { ...answers }
    for (const question of form.questions) {
      if (question.type !== "calculated") continue
      try { next[question.id] = roundCalculated(evaluateFormula(String(question.config.formula ?? ""), next, form.questions), Number(question.config.precision ?? 2), (question.config.rounding as "half_up" | "half_even" | "truncate" | undefined) ?? "half_up") } catch { delete next[question.id] }
    }
    return next
  }, [form, answers])
  const runtime = useMemo(() => (form ? getQuestionRuntimeStates(form, visibilityAnswers(form, values)) : {}), [form, values])
  const shown = (question: Question) => Boolean(runtime[question.id]?.visible)
  const answerable = (question: Question) => question.type !== "instruction" && shown(question)
  const questionsOf = (sectionId: string) => (sections.find((section) => section.id === sectionId)?.questionIds ?? []).map((id) => form?.questions.find((item) => item.id === id)).filter((question): question is Question => Boolean(question && answerable(question)))
  const errorOf = (question: Question) => !RUNNER_FIELD_TYPES.includes(question.type) ? undefined : validationMessage(validateAnswer({ ...question, required: runtime[question.id]?.required ?? question.required }, values[question.id]), language)
  const visibleQuestions = currentSection ? (currentSection.questionIds.map((id) => form?.questions.find((item) => item.id === id)).filter((question): question is Question => Boolean(question && shown(question)))) : []
  const allQuestions = sections.flatMap((section) => questionsOf(section.id))
  const errors = allQuestions.map((question) => ({ question, message: errorOf(question) })).filter((item) => item.message)
  const answeredCount = allQuestions.filter((question) => isAnswered(values[question.id])).length
  const totalCount = allQuestions.length
  const progress = totalCount ? Math.round((answeredCount / totalCount) * 100) : 0
  const sectionMissing = (sectionId: string) => questionsOf(sectionId).filter((question) => errorOf(question)).length

  const mark = (id: string) => setTouched((current) => new Set(current).add(id))
  const applyAnswer = (question: Question, value: unknown) => { setAnswers((current) => ({ ...current, [question.id]: value })); mark(question.id); setSaveState("dirty") }
  // Hiding a question that has a finding never deletes the finding. The person confirms first.
  const setAnswer = (question: Question, rawValue: unknown) => {
    const value = typeof rawValue === "string" && NORMALIZED_INPUT_TYPES.includes(question.type) ? normalizeNumberInput(rawValue) : rawValue // typed Arabic-Indic digits become ASCII before validation and storage
    { const hiddenIds = form ? hiddenIdsForChange(form, values, question.id, value, findings) : []; if (form && hiddenIds.length) { setPendingHide({ question, value, hiddenIds }); return } }
    applyAnswer(question, value)
  }

  // Hidden questions: kept on the device while drafting, never sent and never scored (HIDDEN_ANSWER_RULE).
  const rowsFor = (forSubmission: boolean) => {
    if (!form || !forSubmission && HIDDEN_ANSWER_RULE === "keep_on_device_exclude_from_submission") return answersToRows(values)
    return answersToRows(effectiveAnswers(form, values))
  }

  const persist = () => {
    setSaveState("saving")
    try {
      const next = inspectionRepository.saveDraft(record.id, rowsFor(false), record.revision, findings)
      setRecord(next); onChange(next); setConflict(false); setMessage("")
      setSavedTime(formatTime(new Date().toISOString(), language))
      setSaveState("saved")
      return next
    } catch (error) {
      setSaveState("dirty")
      if ((error as { code?: string }).code === "STALE_REVISION") setConflict(true)
      else setMessage(errorMessage(language, error))
      return undefined
    }
  }

  const runFlush = (current: InspectionRecord) => {
    setSyncState("syncing"); setStillOffline(false)
    window.clearTimeout(busyTimer.current)
    flushTimer.current = window.setTimeout(() => {
      const result = outbox.flush(inspectionRepository, isOnline(), current.id)[0]
      if (result?.outcome === "busy") { if (busyRetries.current < MAX_AUTO_RETRIES) { busyRetries.current += 1; busyTimer.current = window.setTimeout(() => flushRef.current(current), retryAfterMs(undefined)) } else { setSyncState("queued"); setStillOffline(true); setServerProblem(result.code === "database_error"); resender.current.schedule(current.id, result.code, () => flushRef.current(current), result.retryAfter) } }
      else if (!result || result.outcome === "offline") { setSyncState("queued"); setStillOffline(true); if (result && isWaitCode(result.code)) resender.current.schedule(current.id, result.code, () => flushRef.current(current), result.retryAfter) }
      else if (result.outcome === "submitted") { resender.current.cancel(current.id); if (result.record) { setRecord(result.record); onChange(result.record) } setSyncState("submitted"); setConfirmedHidden([]); if (blobStore && wipeFilesAfterSubmit(result.outcome)) wipeInspectionFiles(blobStore, evidenceScope).catch((e) => console.error("could not remove saved files after submit", e)) } // only after the server accepted it
      else { resender.current.cancel(current.id); setSyncState(result.outcome === "conflict" ? "conflict" : "blocked") }
    }, FLUSH_MIN_VISIBLE_MS)
  }
  const flushRef = useRef(runFlush); flushRef.current = runFlush
  const persistRef = useRef(persist); persistRef.current = persist
  const dirtyRef = useRef(false); dirtyRef.current = saveState === "dirty" && !done

  useEffect(() => {
    const onOnline = () => { if (syncState === "queued") flushRef.current(record) }
    window.addEventListener("online", onOnline)
    return () => window.removeEventListener("online", onOnline)
  }, [syncState, record])
  useEffect(() => { if (syncState === "queued" && isOnline()) flushRef.current(record) }, [])  // eslint-disable-line react-hooks/exhaustive-deps
  // A draft must survive leaving the page, a call, or closing the app.
  useEffect(() => {
    const save = () => { if (dirtyRef.current) persistRef.current() }
    const hidden = () => { if (document.visibilityState === "hidden") save() }
    window.addEventListener("pagehide", save); document.addEventListener("visibilitychange", hidden)
    return () => { window.removeEventListener("pagehide", save); document.removeEventListener("visibilitychange", hidden); save() }
  }, [])

  useEffect(() => {
    if (done || saveState !== "dirty") return
    const timer = window.setTimeout(() => persist(), 10000)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, findings, saveState, done])

  const updateEvidence = (question: Question, files: File[]) => {
    setEvidenceUrls((current) => { current[question.id]?.forEach((url) => URL.revokeObjectURL(url)); return { ...current, [question.id]: files.map((file) => URL.createObjectURL(file)) } })
    setAnswer(question, files)
    if (blobStore) persistFiles(blobStore, evidenceScope, question.id, files).catch(() => setStorageNote(language === "ar" ? "تعذر حفظ الصور على هذا الهاتف. أبقِ هذه الصفحة مفتوحة." : "Could not save the photos on this phone. Keep this page open."))
  }
  // After a refresh the answers hold file names only. Bring the files back from the device; a name with no stored file is said, not invented.
  useEffect(() => {
    if (!blobStore || !form) return
    let cancelled = false
    ;(async () => {
      await cleanupDone() // a restore never races a wipe
      let lost = 0
      for (const question of form.questions) {
        if (question.type !== "photo" && question.type !== "file") continue
        const names = (answers[question.id] as unknown[] | undefined)?.filter((v): v is string => typeof v === "string") ?? []
        if (names.length === 0) continue
        const { files, missing } = await restoreFiles(blobStore, evidenceScope, question.id, names); lost += missing.length
        if (cancelled || files.length === 0) continue
        setEvidenceUrls((current) => { current[question.id]?.forEach((url) => URL.revokeObjectURL(url)); return { ...current, [question.id]: files.map((file) => URL.createObjectURL(file)) } })
        setAnswers((current) => ({ ...current, [question.id]: files }))
      }
      if (!cancelled && lost > 0) setStorageNote(language === "ar" ? `${lost} من الملفات لم تعد على هذا الهاتف. أضفها مرة أخرى.` : `${lost} file(s) are no longer on this phone. Add them again.`)
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blobStore, evidenceScope])
  useEffect(() => () => Object.values(evidenceUrls).flat().forEach((url) => URL.revokeObjectURL(url)), [evidenceUrls])

  const goToSection = (index: number) => { setShowReview(false); setSectionIndex(index); topRef.current?.scrollIntoView({ block: "start" }) }
  const goNext = () => { persist(); if (sectionIndex < sections.length - 1) { setTouched((current) => new Set([...current, ...visibleQuestions.map((item) => item.id)])); goToSection(sectionIndex + 1) } else { setAttempted(true); setShowReview(true); topRef.current?.scrollIntoView({ block: "start" }) } }
  const jumpTo = (question: Question) => { setAttempted(true); goToSection(Math.max(0, sectionOfQuestion(question.id))); window.setTimeout(() => { const target = document.getElementById(`question-${question.id}`); target?.scrollIntoView({ block: "center" }); target?.querySelector<HTMLElement>("input,textarea,button")?.focus({ preventScroll: true }) }, 60) }
  const criticalBlocked = criticalSendBlocked(reviewRouting, findings)
  const submitNow = () => {
    if (sending.current || criticalBlocked) return
    if (errors.length) { jumpTo(errors[0].question); return }
    if (resubmit !== "ok") { setReplyAsked(true); setMessage(""); return } // blocked: nothing is sent and nothing is lost
    sending.current = true; setSubmitting(true)
    const saved = persist()
    if (!saved) { sending.current = false; setSubmitting(false); return }
    // Write to the device queue first, then send. Same client id on every retry.
    try {
      outbox.enqueue({ inspectionId: saved.id, expectedRevision: saved.revision, answers: rowsFor(true), findings, meta: { ...(openReturn && reply.trim() ? { reply: reply.trim() } : {}), confirmHiddenQuestionIds: confirmedHidden.filter((id) => findings.some((finding) => finding.questionId === id)), droppedHidden: form ? droppedAnswers(form, values) : [] } })
    } catch (error) { sending.current = false; setSubmitting(false); if ((error as { code?: string }).code === "SAME_FAILED_PAYLOAD") { setMessage(t.sameFailedPayload); return }; throw error }
    sending.current = false; setSubmitting(false)
    runFlush(saved)
  }
  // An open return: the reviewer returned it in this cycle and it has not been sent again yet.
  const openReturn = useMemo(() => {
    const last = [...record.reviewHistory].reverse().find((entry) => entry.decision === "returned" || entry.decision === "reopened")
    return last && (last.cycle ?? 0) === (record.cycle ?? 0) && record.status !== "submitted" ? last : undefined
  }, [record])
  const flaggedIds = new Set(openReturn?.flaggedQuestionIds ?? [])
  const lockedQuestion = (id: string) => !!openReturn && flaggedIds.size > 0 && !flaggedIds.has(id)
  const resubmit: ResubmitCheck = openReturn && form !== undefined ? resubmitCheck([...flaggedIds], changedQuestions({ answers: openReturn.answersAtReturn ?? [], findings: openReturn.findingsAtReturn }, { answers: rowsFor(true), findings })) : "ok"
  const sectionOfQuestion = (questionId: string) => sections.findIndex((section) => section.questionIds.includes(questionId))

  const addFinding = () => {
    if (!flagging) return
    const findingId = `FND-${Date.now()}`
    setConfirmedHidden((current) => current.filter((id) => id !== flagging.id)) // a new finding on this question: ask again before hiding it
    // Flag photos are NOT saved on the device yet (no restore, no upload). Build save, restore and upload together with M05.
    setFindings((current) => [...current, { id: findingId, questionId: flagging.id, title: (draftFinding.title.trim() || questionLabel(flagging, language)).slice(0, FINDING_TITLE_MAX), description: draftFinding.description.trim(), priority: draftFinding.priority, photoName: draftFinding.photos[0]?.name, photos: draftFinding.photos.map(({ name, size, sha256 }) => ({ name, size, ...(sha256 ? { sha256 } : {}), status: "on_device" as const })) }])
    setSaveState("dirty"); setFlagging(null); setDraftFinding({ title: "", description: "", priority: "medium", photos: [] as { name: string; size: number; sha256?: string; file?: File }[] })
  }

  const [locating, setLocating] = useState("")
  const manualAllowed = (question: Question) => !GPS_MANUAL_ENTRY_NEEDS_FORM_FLAG || question.config.manualEntry === true
  const locate = (question: Question) => {
    const typeHint = manualAllowed(question) ? t.typeInstead : ""
    setLocationNote("")
    if (typeof navigator === "undefined" || !navigator.geolocation) { setLocationNote(t.locationOff + typeHint); return }
    setLocating(question.id)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        try {
          const digits = Math.min(8, Math.max(0, Math.trunc(Number(question.config.precision ?? 6)) || 0))
          setAnswer(question, `${position.coords.latitude.toFixed(digits)}, ${position.coords.longitude.toFixed(digits)}`)
        } catch { setLocationNote(t.locationOff + typeHint) }
        setLocating("")
      },
      (error) => { setLocating(""); setLocationNote((error.code === 1 ? t.locationBlocked : error.code === 3 ? t.locationTimeout : t.locationOff) + typeHint) },
      { enableHighAccuracy: true, timeout: 15000 })
  }

  const field = (question: Question) => {
    const value = answers[question.id] ?? ""
    const name = questionLabel(question, language)
    const id = `input-${question.id}`
    if (!RUNNER_FIELD_TYPES.includes(question.type)) return <p className="runner-unsupported" role="note">{t.notSupported}</p>
    if (question.type === "boolean") return <div className="runner-choice-row" role="group" aria-label={name}>{[true, false].map((option) => <button type="button" key={String(option)} className={answers[question.id] === option ? "selected" : ""} aria-pressed={answers[question.id] === option} onClick={() => setAnswer(question, option)}>{answers[question.id] === option && <Check size={16} aria-hidden="true" />}{option ? t.yes : t.no}</button>)}</div>
    if (question.type === "single_select" || question.type === "multi_select") return <div className="runner-options" role={question.type === "single_select" ? "radiogroup" : "group"} aria-label={name}>{(question.config.choices ?? []).map((choice) => {
      const selected = question.type === "multi_select" ? Array.isArray(value) && value.includes(choice.id) : value === choice.id
      return <label className={`runner-option${selected ? " selected" : ""}`} key={choice.id}><input type={question.type === "multi_select" ? "checkbox" : "radio"} name={question.id} checked={selected} onChange={() => setAnswer(question, question.type === "multi_select" ? (selected ? (value as string[]).filter((item) => item !== choice.id) : [...(Array.isArray(value) ? value : []), choice.id]) : choice.id)} /><span>{choice.label[language] || choice.label.en}</span></label>
    })}</div>
    if (question.type === "photo" || question.type === "file") return <div className="runner-evidence"><label className="runner-file" htmlFor={id}><Upload size={20} aria-hidden="true" /><span>{question.type === "photo" ? t.addPhoto : t.addFile}</span><input id={id} aria-label={name} type="file" accept={question.type === "photo" ? EVIDENCE_PHOTO_ACCEPT : EVIDENCE_FILE_ACCEPT} capture={question.type === "photo" ? "environment" : undefined} multiple={Number(question.config.maxFiles ?? 1) > 1} onChange={(event) => { const { kept, problem } = filterEvidence(Array.from(event.target.files ?? []), usedEvidenceBytes(answers, findings, question.id), language, usedEvidenceCount(answers, findings, question.id)); setEvidenceProblem((c) => ({ ...c, [question.id]: problem })); updateEvidence(question, kept); event.target.value = "" }} /></label>{evidenceProblem[question.id] && <small className="runner-error" role="alert">{evidenceProblem[question.id]}</small>}
      {Array.isArray(value) && value.length > 0 && <div className="runner-evidence-list">{value.map((file, index) => { const fileName = typeof file === "string" ? file : (file as File).name; return <div className="runner-evidence-item" key={`${fileName}-${index}`}>{question.type === "photo" && evidenceUrls[question.id]?.[index] && <img src={evidenceUrls[question.id][index]} alt={language === "ar" ? `معاينة ${index + 1}` : `Evidence ${index + 1} preview`} />}<span>{fileName}</span><button type="button" aria-label={`${t.remove} ${fileName}`} onClick={() => updateEvidence(question, (value as File[]).filter((_, fileIndex) => fileIndex !== index))}>{t.remove}</button></div> })}</div>}</div>
    if (question.type === "calculated") return <p className="runner-calculated" id={id} role="status"><small>{t.calculatedLabel}</small><strong>{isAnswered(values[question.id]) ? formatNumber(Number(values[question.id]), language) : t.calculatedWait}</strong></p>
    if (question.type === "signature") return <SignaturePad value={typeof value === "string" ? value : ""} label={name} hint={t.signHere} clearLabel={t.clearSignature} signedLabel={t.signed} onChange={(data) => { setAnswer(question, data); setSignedAt((current) => { const next = { ...current }; if (data) next[question.id] = new Date().toISOString(); else delete next[question.id]; return next }) }} />
    if (question.type === "gps") return <div className="runner-gps"><button type="button" className="button-outline" onClick={() => locate(question)}><MapPin size={16} aria-hidden="true" />{locating === question.id ? t.locating : t.useLocation}</button><input id={id} aria-label={name} dir="ltr" inputMode="text" placeholder={t.coordsHint} readOnly={!manualAllowed(question)} value={String(value)} onChange={(event) => setAnswer(question, event.target.value)} />{locationNote && <small className="runner-error" role="alert">{locationNote}</small>}</div>
    if (question.type === "attestation") return <label className="runner-option"><input id={id} type="checkbox" checked={value === true} onChange={(event) => setAnswer(question, event.target.checked)} /><span>{(question.config.statement as { en?: string; ar?: string } | undefined)?.[language] ?? name}</span></label>
    if (question.type === "long_text") return <textarea id={id} aria-label={name} value={String(value)} onChange={(event) => setAnswer(question, event.target.value)} rows={4} />
    const type = question.type === "integer" || question.type === "decimal" ? "number" : question.type === "date" ? "date" : question.type === "time" ? "time" : question.type === "datetime" ? "datetime-local" : "text"
    return <input id={id} aria-label={name} type={type} inputMode={type === "number" ? "decimal" : undefined} value={String(value)} onChange={(event) => setAnswer(question, type === "number" ? (event.target.value === "" ? "" : Number(event.target.value)) : event.target.value)} />
  }

  const startResolve = () => {
    const latest = inspectionRepository.get(record.id); if (!latest) { setMessage(errorMessage(language, new Error("NOT_FOUND"))); return }
    const entry = outbox.entry(record.id)
    const mine = entry ? entry.answers : rowsFor(false)
    const diffs = differingAnswers(mine, latest.answers)
    setRecord(latest); onChange(latest); setServerRows(latest.answers)
    setAnswers(Object.fromEntries(mine.map((row) => [row.questionId, row.value])))
    if (entry) { outbox.discard(record.id); setConfirmedHidden([]) }
    setSyncState("draft"); setConflict(false); setSaveState("dirty")
    if (diffs.length) setConflictItems(diffs.map((id) => { const question = form?.questions.find((item) => item.id === id); const pick = (rows: InspectionAnswer[]) => question ? formatReviewAnswer(question, rows.find((row) => row.questionId === id)?.value, language) : String(rows.find((row) => row.questionId === id)?.value ?? "—"); return { questionId: id, label: question ? questionLabel(question, language) : id, mine: pick(mine), server: pick(latest.answers) } }))
  }
  const resolveChoices = (choices: Record<string, "mine" | "server">) => {
    setAnswers((current) => { const next = { ...current }; for (const [id, side] of Object.entries(choices)) if (side === "server") { const row = serverRows.find((item) => item.questionId === id); if (row) next[id] = row.value; else delete next[id] } return next })
    setConflictItems(null); setSaveState("dirty")
  }
  // Back to editing without losing anything: the answers are already in the draft record.
  const backToEdit = () => { resender.current.cancel(record.id); outbox.discard(record.id); const latest = inspectionRepository.get(record.id); if (latest) { setRecord(latest); onChange(latest) } setSyncState("draft"); setSaveState("dirty") }
  /** evidence_ref_invalid / duplicate: drop the refused id from that question, go back to edit. The old payload stays remembered, so only the changed one can be sent. */
  const removeRefusedEvidence = () => {
    const entryNow = outbox.entry(record.id), detail = entryNow?.detail; if (!detail?.questionId) return
    const fromEntry = entryNow?.answers.find((a) => a.questionId === detail.questionId)?.value
    const value = Array.isArray(answers[detail.questionId]) ? answers[detail.questionId] : fromEntry; if (!Array.isArray(value)) return
        const bad = inferBadEvidenceId(value as string[], entryNow?.lastError ?? "", detail.evidenceId); if (!bad) return
    resender.current.cancel(record.id); outbox.discard(record.id); setAnswers((current) => ({ ...current, [detail.questionId!]: removeEvidenceId([{ questionId: detail.questionId!, value }], detail.questionId!, bad)[0].value })); mark(detail.questionId); setSyncState("draft"); setSaveState("dirty")
  }
  const saveCopy = () => { const text = outbox.exportBlocked(record.id) ?? JSON.stringify({ inspectionId: record.id, answers: rowsFor(false), findings }, null, 2); const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); link.download = `${record.id}-answers.json`; link.click(); URL.revokeObjectURL(link.href) }
  const held = syncState === "queued" && outbox.entry(record.id)?.lastError === "no_independent_reviewer" // own state: waiting for a reviewer, not offline
  const stateLabel: Record<SyncState, string> = { draft: record.status === "returned" ? t.returned : t.stateDraft, queued: held ? heldBadge(language) : t.stateQueued, syncing: t.stateSyncing, submitted: t.stateSubmitted, conflict: t.conflictShort, blocked: t.blockedShort }

  if (conflictItems) return <section className="inspection-runner" dir={rtl ? "rtl" : "ltr"}><SyncConflict items={conflictItems} language={language} onResolve={resolveChoices} /></section>

  if (done) return <section className="inspection-runner ux-success" dir={rtl ? "rtl" : "ltr"} aria-live="polite">
    {purgeNote}
    <span className="ux-success-mark">{syncState === "submitted" ? <CheckCircle2 size={34} aria-hidden="true" /> : syncState === "syncing" ? <RefreshCw size={34} aria-hidden="true" /> : held ? <Clock3 size={34} aria-hidden="true" /> : <CloudOff size={34} aria-hidden="true" />}</span>
    <span className={`sync-badge is-${syncState}`} data-testid="sync-state">{stateLabel[syncState]}</span>
    <h1 className={syncState === "blocked" ? "ux-success-title-small" : undefined}>{t[syncHeadingKey(syncState)]}</h1>
    <p className="ux-success-meta">{template?.title[language] ?? record.title} · <bdi dir="ltr" className="record-id-text">{record.id}</bdi></p>
    {syncState === "submitted" && <p>{t.submittedHint}</p>}
    {syncState === "queued" && outbox.entry(record.id)?.lastError === "no_independent_reviewer" && <p>{heldLine(language)}</p>}
    {syncState === "queued" && outbox.entry(record.id)?.lastError !== "no_independent_reviewer" && <p>{stillOffline ? (serverProblem ? t.serverProblem : t.stillOffline) : t.syncing}</p>}
    {syncState === "syncing" && <p role="status">{t.sendingNow}</p>}

    {syncState === "conflict" && <button type="button" className="button-primary" onClick={startResolve}>{t.reload}</button>}
    {syncState === "queued" && outbox.entry(record.id)?.lastError === "no_independent_reviewer" && <p role="status">{blockedReasonText("no_reviewer", language)}</p>}
    {syncState === "queued" && isWaitCode(outbox.entry(record.id)?.lastError) && <p role="status">{blockedReasonText("wait_rate", language)}</p>}
    {syncState === "queued" && <div className="ux-success-actions"><button type="button" className="button-primary" onClick={() => { busyRetries.current = 0; setServerProblem(false); runFlush(record) }}>{held ? heldSendAgain(language) : t.retryNow}</button><button type="button" className="button-outline" onClick={backToEdit}>{t.changeAnswers}</button></div>}
    {syncState === "blocked" && <p role="alert">{blockedReasonText(blockedReason(outbox.entry(record.id)?.lastError), language)}</p>}
    {syncState === "blocked" && outbox.entry(record.id)?.lastError && <small className="ux-ref-code">{t.referenceLabel}: <bdi dir="ltr">{outbox.entry(record.id)?.lastError}</bdi></small>}
    {syncState === "blocked" && EVIDENCE_REF_CODES.includes(outbox.entry(record.id)?.lastError ?? "") && (() => { const d = outbox.entry(record.id)?.detail; const q = form?.questions.find((item) => item.id === d?.questionId); return d?.questionId ? <p role="status" data-testid="evidence-ref-question">{language === "ar" ? "السؤال: " : "Question: "}<strong>{q ? questionLabel(q, language) : d.questionId}</strong>{d.evidenceId && <> <small className="ux-ref-code"><bdi dir="ltr">{d.evidenceId}</bdi></small></>}</p> : null })()}
    {syncState === "blocked" && EVIDENCE_REF_CODES.includes(outbox.entry(record.id)?.lastError ?? "") && (() => { const en = outbox.entry(record.id), d = en?.detail, v = d?.questionId ? (Array.isArray(answers[d.questionId]) ? answers[d.questionId] : en?.answers.find((a) => a.questionId === d.questionId)?.value) : undefined; return Array.isArray(v) && !!inferBadEvidenceId(v as string[], en?.lastError ?? "", d?.evidenceId) })() && <div className="ux-success-actions"><button type="button" className="button-primary" data-testid="remove-evidence-id" onClick={removeRefusedEvidence}>{language === "ar" ? "إزالة هذا الملف من السؤال" : "Remove this file from the question"}</button></div>}
    {syncState === "blocked" && (["needs_reply", "reply_required_when_unchanged", "reply_invalid"].includes(blockedReason(outbox.entry(record.id)?.lastError))
      ? <div className="ux-success-actions"><button type="button" className="button-primary" onClick={backToEdit}>{t.openInspection}</button><button type="button" className="button-outline" onClick={saveCopy}>{t.saveCopy}</button></div>
      : <div className="ux-success-actions"><button type="button" className="button-primary" onClick={saveCopy}>{t.saveCopy}</button><button type="button" className="button-outline" onClick={backToEdit}>{t.keepDraft}</button></div>)}
    <dl className="ux-success-stats"><div><dt>{t.answered.charAt(0).toUpperCase() + t.answered.slice(1)}</dt><dd>{formatNumber(outbox.entry(record.id) ? outbox.entry(record.id)!.answers.filter((a) => isAnswered(a.value)).length : answeredCount, language)}/{formatNumber(totalCount, language)}</dd></div><div><dt>{t.findingsTab}</dt><dd>{plural(language, "finding", findings.length)}</dd></div></dl>
    <div className="ux-success-actions">
      <Link className={syncState === "conflict" ? "button-outline" : "button-primary"} href="/app/inspections">{t.backWork}</Link>
      {syncState === "submitted" && <Link className="button-outline" href={inspectionHref(record.id)}>{t.viewInspection}</Link>}
    </div>
  </section>

  const saveText = saveState === "saving" ? t.saving : saveState === "dirty" ? t.unsaved : saveState === "saved" ? `${t.saved} ${savedTime}` : t.noChanges

  return <section className="inspection-runner" dir={rtl ? "rtl" : "ltr"}>
    <div ref={topRef} />
    {purgeNote}
    {!online && <p className="inspection-offline" role="status"><WifiOff size={15} aria-hidden="true" />{t.offline}</p>}
    {openReturn && <div className="runner-returned" role="note"><strong>{t.returnedTitle}</strong><p dir="auto">{openReturn.reason}</p><small>{flaggedIds.size ? t.returnedFlagged : t.returnedAny}</small>
      {resubmit !== "ok" && <p id="resubmit-block" role={replyAsked ? "alert" : "note"} className={replyAsked ? "inspection-alert" : "inspection-hint"}>{resubmit === "only_unflagged" ? t.noChangeOnlyUnflagged : flaggedIds.size ? t.noChangeFlagged : t.noChangeAny}</p>}
      <label>{t.replyOptional}<textarea value={reply} maxLength={MAX_REPLY_LENGTH} onChange={(event) => setReply(clampReply(event.target.value))} aria-describedby="reply-hint" /><small id="reply-hint">{t.replyOptionalHint}</small></label></div>}
    {message && <p className="inspection-alert" role="alert">{message}</p>}
    {conflict && <div className="inspection-conflict" role="alert"><strong>{t.conflict}</strong>
      <button type="button" onClick={startResolve}>{t.reload}</button>
      <button type="button" onClick={() => { try { const copy = inspectionRepository.create({ workspaceId: record.workspaceId, siteId: record.siteId, templateId: record.templateId, templateVersion: record.templateVersion, title: `${record.title} — ${language === "ar" ? "نسخة" : "copy"}`, inspectorId: record.inspectorId, dueAt: record.dueAt }); const savedCopy = inspectionRepository.saveDraft(copy.id, answersToRows(answers), copy.revision, findings); setRecord(savedCopy); onChange(savedCopy); setConflict(false); setMessage(`${t.copyChanges}: ${savedCopy.id}`) } catch (error) { setMessage(errorMessage(language, error)) } }}>{t.copyChanges}</button></div>}

    <header className="runner-header">
      <button type="button" className="inspection-back" onClick={onExit}><ArrowLeft size={16} aria-hidden="true" />{t.backWork}</button>
      <p className="eyebrow"><bdi dir="ltr" className="record-id-text">{record.id}</bdi> · <bdi dir="ltr">v{record.templateVersion}</bdi> <span className={`sync-badge is-${syncState}`}>{stateLabel[syncState]}</span></p>
      <h1>{template?.title[language] ?? record.title}</h1>
      <div className="runner-progress-copy"><span>{formatNumber(answeredCount, language)}/{formatNumber(totalCount, language)} {t.answered}</span><span>{formatNumber(progress, language)}%</span></div>
      <div className="runner-progress-track" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${answeredCount}/${totalCount} ${t.answered}`}><span style={{ width: `${progress}%` }} /></div>
      <nav className="ux-section-nav" aria-label={t.sectionsLabel}>{sections.map((section, index) => {
        const missing = sectionMissing(section.id); const active = !showReview && index === sectionIndex
        return <button type="button" key={section.id} className={`${active ? "is-active" : ""}${missing === 0 && questionsOf(section.id).length ? " is-complete" : ""}`} aria-current={active ? "step" : undefined} onClick={() => goToSection(index)} title={section.title[language] || section.title.en}>{missing === 0 && questionsOf(section.id).length ? <Check size={14} aria-hidden="true" /> : formatNumber(index + 1, language)}<span>{section.title[language] || section.title.en}</span></button>
      })}<button type="button" className={`ux-section-review${showReview ? " is-active" : ""}`} aria-current={showReview ? "step" : undefined} onClick={() => { setAttempted(true); setShowReview(true) }}>{t.reviewSubmit}</button></nav>
    </header>

    {showReview ? <div className="runner-review">
      <h2>{t.reviewSubmit}</h2>
      <p className="ux-review-summary">{formatNumber(answeredCount, language)}/{formatNumber(totalCount, language)} {t.answered} · {plural(language, "finding", findings.length)}</p>
      {errors.length > 0 && <div role="alert" className="runner-errors"><strong>{(errors.length === 1 ? t.missingOne : t.missingN).replace("{n}", formatNumber(errors.length, language))}</strong><ul>{errors.map(({ question, message: error }) => <li key={question.id}><button type="button" onClick={() => jumpTo(question)}>{questionLabel(question, language)}</button><span>{error}</span></li>)}</ul></div>}
      {sections.map((section, index) => <section key={section.id} className="ux-review-section"><div className="ux-review-section-head"><h3>{section.title[language] || section.title.en}</h3><button type="button" className="ux-link" onClick={() => goToSection(index)}>{t.editSection}</button></div>
        {questionsOf(section.id).map((question) => <div className="inspection-answer-row" key={question.id}><strong>{questionLabel(question, language)}</strong>{question.type === "signature" && typeof values[question.id] === "string" && values[question.id] ? <span className="runner-review-signature"><img src={String(values[question.id])} alt={questionLabel(question, language)} /><small>{t.signedDrawn}. {t.signedBy} {personName(record.inspectorId) !== "—" ? personName(record.inspectorId) : demoActorLabel(record.inspectorId)}{signedAt[question.id] ? ` ${t.signedOn} `: ""}{signedAt[question.id] ? <bdi>{new Intl.DateTimeFormat(language === "ar" ? "ar" : "en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(signedAt[question.id]))}</bdi> : null}</small></span> : <span>{question.type === "gps" || question.type === "date" || question.type === "time" || question.type === "datetime" ? <bdi>{formatReviewAnswer(question, values[question.id], language)}</bdi> : formatReviewAnswer(question, values[question.id], language)}</span>}</div>)}</section>)}
      {findings.length > 0 && <section className="ux-review-section"><h3>{t.findingsTab}</h3>{minReviewStages(0, findings) > 0 && !criticalBlocked && <p className="inspection-offline" role="note">{criticalFlagNote(language)}</p>}{findings.map((finding) => <div className="inspection-answer-row" key={finding.id}><strong>{finding.title}</strong><span>{priorityText(finding.priority, language)}</span><FlagPhotoList language={language} photos={finding.photos ?? []} showStatus={false} /></div>)}</section>}
      <p className="ux-submit-hint" role="status">{errors.length ? t.submitBlocked : ""}</p>
      {criticalBlocked && <p className="inspection-offline" role="alert">{criticalBlockedText(language)}</p>}
    </div> : <>
      {sections.length > 0 && <div className="runner-section-heading"><span>{t.start} {formatNumber(sectionIndex + 1, language)} {t.of} {formatNumber(sections.length, language)}</span><h2>{currentSection?.title[language] || currentSection?.title.en}</h2><p>{currentSection?.description[language] || currentSection?.description.en}</p></div>}
      {visibleQuestions.length ? <div className="runner-questions">{visibleQuestions.map((question) => {
        const error = errorOf(question); const show = error && (touched.has(question.id) || attempted)
        if (question.type === "instruction") return <aside className="runner-instruction" key={question.id}>{(question.config.content as { en?: string; ar?: string } | undefined)?.[language] || (question.config.content as { en?: string } | undefined)?.en || questionLabel(question, language)}</aside>
        const flagged = findings.filter((finding) => finding.questionId === question.id).length
        return <article className={`runner-question${show ? " has-error" : ""}`} id={`question-${question.id}`} key={question.id}>
          <div className="runner-question-title"><span className="ux-qnum">{localDigits(String(visibleQuestions.filter((item) => item.type !== "instruction").indexOf(question) + 1).padStart(2, "0"), language)}</span><label htmlFor={`input-${question.id}`}>{questionLabel(question, language)}{runtime[question.id]?.required && <b aria-label={t.required}> *</b>}</label>
</div>
          {question.help[language] && <p className="ux-help">{question.help[language]}</p>}
          {flaggedIds.has(question.id) && <p className="runner-flagged-chip">{t.flaggedByReviewer}</p>}
          {lockedQuestion(question.id) ? <fieldset disabled className="runner-locked"><legend className="sr-only">{t.lockedNotFlagged}</legend>{field(question)}<small>{t.lockedNotFlagged}</small></fieldset> : field(question)}
          {show && <small className="runner-error" role="alert"><AlertTriangle size={13} aria-hidden="true" />{error}</small>}
        <button type="button" className={`runner-raise${flagged ? " is-flagged" : ""}`} onClick={() => { setFlagging(question); setDraftFinding({ title: "", description: "", priority: "medium", photos: [] as { name: string; size: number; sha256?: string; file?: File }[] }) }} aria-label={`${t.flagIssue}: ${questionLabel(question, language)}`}><Flag size={14} aria-hidden="true" />{flagged ? `${formatNumber(flagged, language)} ${t.flagged}` : t.flagIssue}</button>
        </article> })}</div> : <p className="inspection-empty">{t.noQuestions}</p>}
    </>}

    <footer className="runner-footer">
      <span className={`ux-save-state ux-save-${saveState}`} role="status">{saveText}</span>
      <div className="ux-footer-buttons">
        <button type="button" className="button-outline" disabled={!showReview && sectionIndex === 0} onClick={() => (showReview ? goToSection(sections.length - 1) : goToSection(sectionIndex - 1))}>{rtl ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronLeft size={16} aria-hidden="true" />}{t.back}</button>
        <button type="button" className="button-outline" onClick={() => persist()}>{t.save}</button>
        {showReview ? <button type="button" className="button-primary" disabled={submitting || criticalBlocked} aria-busy={submitting} onClick={submitNow}>{submitting ? t.submitting : t.submit}</button>
          : <button type="button" className="button-primary" onClick={goNext}>{sectionIndex < sections.length - 1 ? t.next : t.reviewSubmit}{rtl ? <ChevronLeft size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}</button>}
      </div>
    </footer>

    {pendingHide && <Dialog title={t.hideFindingTitle} closeLabel={t.cancel} onClose={() => setPendingHide(null)}>
      <p>{t.hideFindingBody.replace("{q}", pendingHide.hiddenIds.map((id) => { const hidden = form?.questions.find((item) => item.id === id); return hidden ? questionLabel(hidden, language) : id }).join(language === "ar" ? "، " : ", "))}</p>
      <div className="inspection-modal-actions"><button type="button" className="button-outline" onClick={() => setPendingHide(null)}>{t.cancel}</button><button type="button" className="button-primary" onClick={() => { setConfirmedHidden((ids) => [...new Set([...ids, ...pendingHide.hiddenIds])]); applyAnswer(pendingHide.question, pendingHide.value); setPendingHide(null) }}>{t.hideConfirm}</button></div>
    </Dialog>}
    {flagging && <Dialog title={t.raise} closeLabel={t.cancel} onClose={() => setFlagging(null)}>
      <label>{t.title}<input data-autofocus maxLength={FINDING_TITLE_MAX} placeholder={flagging ? questionLabel(flagging, language) : undefined} value={draftFinding.title} onChange={(event) => setDraftFinding({ ...draftFinding, title: event.target.value })} /></label>
      <label>{t.description}<textarea value={draftFinding.description} onChange={(event) => setDraftFinding({ ...draftFinding, description: event.target.value })} /></label>
      <label>{t.priority}<select value={draftFinding.priority} onChange={(event) => setDraftFinding({ ...draftFinding, priority: event.target.value as InspectionFinding["priority"] })}><option value="low">{priorityText("low", language)}</option><option value="medium">{priorityText("medium", language)}</option><option value="high">{priorityText("high", language)}</option><option value="critical">{priorityText("critical", language)}</option></select></label>
      {draftFinding.priority === "critical" && <p className="inspection-offline" role="note">{criticalFlagNote(language)}</p>}
      <label>{t.photo}<input type="file" accept={EVIDENCE_PHOTO_ACCEPT} capture="environment" multiple onChange={(event) => { const { kept, problem } = filterEvidence(Array.from(event.target.files ?? []), usedEvidenceBytes(answers, findings) + draftFinding.photos.reduce((n, p) => n + p.size, 0), language, usedEvidenceCount(answers, findings) + draftFinding.photos.length); setFlagPhotoError(problem); setDraftFinding({ ...draftFinding, photos: [...draftFinding.photos, ...kept.map((f) => ({ name: f.name, size: f.size, file: f as File }))] }); kept.forEach((f) => { sha256Hex(f as File).then((hash) => setDraftFinding((d) => ({ ...d, photos: d.photos.map((p) => p.file === f && hash ? { ...p, sha256: hash } : p) }))).catch(() => undefined) }); event.target.value = "" }} /></label>
      {flagPhotoError && <p className="lc-error" role="alert">{flagPhotoError}</p>}
      <FlagPhotoList language={language} showStatus={false} photos={draftFinding.photos.map((p) => ({ ...p, status: "on_device" as const }))} onRemove={(i) => setDraftFinding({ ...draftFinding, photos: draftFinding.photos.filter((_, j) => j !== i) })} />
      {draftFinding.photos.length > 0 && <small className="ux-help" role="note">{language === "ar" ? "صور الملاحظة غير محفوظة على الجهاز بعد. إن أغلقت التطبيق قبل الإرسال ستفقدها." : "Flag photos are not saved on the device yet. If you close the app before sending, they are lost."}</small>}
      <div className="inspection-modal-actions"><button type="button" className="button-outline" onClick={() => setFlagging(null)}>{t.cancel}</button><button type="button" className="button-primary" onClick={addFinding}>{t.saveFinding}</button></div>
    </Dialog>}
  </section>
}

function formatReviewAnswer(question: Question, value: unknown, language: Language) {
  const t = words[language]
  if (!isAnswered(value)) return "—"
  if (typeof value === "boolean") return value ? t.yes : t.no
  if (question.type === "single_select" || question.type === "multi_select") return (Array.isArray(value) ? value : [value]).map((id) => question.config.choices?.find((choice) => choice.id === id)?.label[language] ?? String(id)).join(language === "ar" ? "، " : ", ")
  if (Array.isArray(value)) return value.map((file) => (typeof file === "string" ? file : (file as File).name ?? "Evidence")).join(language === "ar" ? "، " : ", ")
  if (question.type === "datetime" && typeof value === "string") { const d = new Date(value); if (!Number.isNaN(d.getTime())) return formatDateTime(d.toISOString(), language) }
  return String(value)
}

import { appLocal } from "../storage-ns.ts"
import { OUTBOX_MAX_AGE_DAYS, OUTBOX_WARN_DAYS, SERVER_ACCEPTS_FINDINGS, SERVER_ACCEPTS_REPLY, clampReply } from "./policy.ts"
import { countsAsStuck, isRetryable, normalizeServerCode, planFindings, UNKNOWN_CODE_MAX_ATTEMPTS } from "./server-contract.ts"
import { payloadFingerprint, type SubmitMeta, type InspectionAnswer, type InspectionFinding, type InspectionRecord, type InspectionRepository } from "./repository.ts"

// A device-side queue for submissions, one queue per user AND company. An entry is written BEFORE the first send,
// so an app restart, a lost connection or a double tap retries the same client id. The server (or the local
// repository standing in for it) treats the same client id with the same payload as the same submission.
//
// Real build: this must move to IndexedDB (with a persistent-storage request) and carry photo blobs with their own
// upload status. Server contract: the payload fingerprint must be SHA-256 of the canonical answers, not this 32-bit hash.
/** Only revision_conflict (and the local STALE_REVISION) means "someone else wrote first" = needs refresh.
 *  previous_op_rejected is NOT a reason: the server returns it after ANY earlier rejection in the batch, so the reason shown is the FIRST rejected op. */
export const CONFLICT_CODES = ["STALE_REVISION", "revision_conflict", "inspection_revision_conflict", "P0409"]
/** Server reasons that stop a submission (answers stay on the device). Names are the ones DE listed; not confirmed as final. */
/** The reply that is stored and sent never holds a lone surrogate (clampReply). */
export const cleanMeta = <T extends { reply?: string } | undefined>(meta: T): T => (meta && typeof meta.reply === "string" ? { ...meta, reply: clampReply(meta.reply) } : meta)
/** Never auto-deleted (Mohamed 28 Nov): blocked entries, held entries (waiting for server support, or holding flags/reply while the server flags are off) and conflicts. */
export const isProtectedFromPurge = (row: Pick<OutboxEntry, "state" | "lastError" | "findings" | "meta">): boolean =>
  row.state === "blocked" || row.state === "conflict" || row.lastError === WAITING_FOR_SERVER || row.lastError === NO_REVIEWER_CODE || (!SERVER_ACCEPTS_FINDINGS && (row.findings?.length ?? 0) > 0) || (!SERVER_ACCEPTS_REPLY && !!row.meta?.reply)
/** The purge needs the warning to have been shown at least this long before. */
export const OUTBOX_WARN_MIN_HOURS = 24
/** Purge rule: older than the limit AND warned at least 24 h ago. Protected entries never. An entry that was never warned is kept (and warned on next show). */
export const isPurgeable = (row: OutboxEntry, now = Date.now()): boolean =>
  !isProtectedFromPurge(row) && Date.parse(row.queuedAt) < now - OUTBOX_MAX_AGE_DAYS * 86_400_000 && !!row.warnedAt && Date.parse(row.warnedAt) <= now - OUTBOX_WARN_MIN_HOURS * 3_600_000
/** Entries that will be purged soon: whole days left (at least 1) when they are within OUTBOX_WARN_DAYS of the limit. Protected entries never appear. */
export function expiringSoon(rows: OutboxEntry[], now = Date.now()): Array<{ inspectionId: string; daysLeft: number }> {
  const day = 86_400_000
  return rows.filter((row) => !isProtectedFromPurge(row)).map((row) => ({ inspectionId: row.inspectionId, daysLeft: Math.max(1, Math.ceil((Date.parse(row.queuedAt) + OUTBOX_MAX_AGE_DAYS * day - now) / day)), age: now - Date.parse(row.queuedAt) }))
    .filter((x) => x.age >= (OUTBOX_MAX_AGE_DAYS - OUTBOX_WARN_DAYS) * day).map(({ inspectionId, daysLeft }) => ({ inspectionId, daysLeft }))
}
export const BLOCKING_CODES = ["finding_on_hidden_question", "payload_too_large", "23514", "NOT_EDITABLE", "NOT_FOUND", "CLIENT_ID_PAYLOAD_MISMATCH", "REPLY_REQUIRED", "reply_required_when_unchanged", "reply_invalid", "duplicate_client_op_id", "invalid_uuid", "tenant_mismatch", "not_permitted", "inspection_already_submitted", "inspection_already_exists", "template_version_retired_or_missing", "validation_failed", "evidence_ref_invalid", "evidence_ref_duplicate", "site_access_lost", "assignment_revoked", "inspection_returned"]
/** Batch plan, DECISION: "rev, rev+1 in one flush". The entry stores the revision it was based on (expectedRevision). The answers op sends
 *  expectedRevision = base; each applied op raises the revision by 1, so the submit op sends base + 1. A merged single op per flush was not chosen
 *  because the server contract (061 amend) already defines the rev, rev+1 batch. */
export type StartInput = { templateId: string; siteId: string; title: string }
export type BatchOp = { kind: "start"; clientId: string; start: StartInput; expectedRevision?: undefined } | { kind: "answers"; expectedRevision: number; answers: InspectionAnswer[]; findings: InspectionFinding[]; clientId: string } | { kind: "findings"; expectedRevision: number; findings: InspectionFinding[]; removeFindingIds: string[]; confirmHiddenQuestionIds: string[]; clientId: string } | { kind: "submit"; expectedRevision: number; meta?: SubmitMeta; clientId: string }
/** The server keeps one row per (tenant, clientOpId): two ops must NOT share an id. Each op gets its own id derived from the entry's clientId and the op
 *  name, so a retry sends the same ids. It is a "stable id": name-based, UUID-shaped, made with a 4 x 32-bit FNV hash. It is not a UUID v5 and not cryptographic. */
export function opClientId(clientId: string, kind: "start" | "answers" | "findings" | "submit"): string {
  const words = [0x811c9dc5, 0x01000193, 0x9e3779b1, 0x85ebca6b].map((seed) => { let h = seed >>> 0; for (const ch of `${clientId}|${kind}|${seed}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0 } return h })
  const hex = words.map((w) => w.toString(16).padStart(8, "0")).join("")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${"89ab"[parseInt(hex[16], 16) % 4]}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}
export const planOps = (e: Pick<OutboxEntry, "expectedRevision" | "answers" | "findings" | "meta" | "clientId"> & { start?: StartInput; serverFindingIds?: string[] }, sendFindings: boolean = SERVER_ACCEPTS_FINDINGS): BatchOp[] => {
  const withFindings = sendFindings && (e.findings.length > 0 || (e.serverFindingIds?.length ?? 0) > 0)
  return [
  ...(e.start ? [{ kind: "start" as const, clientId: opClientId(e.clientId, "start"), start: e.start }] : []),
  { kind: "answers", expectedRevision: e.expectedRevision, answers: e.answers, findings: e.findings, clientId: opClientId(e.clientId, "answers") },
  ...(withFindings ? [{ kind: "findings" as const, expectedRevision: e.expectedRevision + 1, findings: e.findings, removeFindingIds: e.serverFindingIds ?? [], confirmHiddenQuestionIds: (e.meta?.confirmHiddenQuestionIds ?? []).filter((id) => e.findings.some((finding) => finding.questionId === id)), clientId: opClientId(e.clientId, "findings") }] : []),
  { kind: "submit", expectedRevision: e.expectedRevision + 1 + (withFindings ? 1 : 0), meta: e.meta, clientId: opClientId(e.clientId, "submit") },
  ]
}
/** The ONE place that maps a UI op to the real server fields (061 amend): op, tenantId, inspectionId, clientOpId, expectedRevision, answers, confirmHiddenQuestionIds.
 *  The server ops are start, answers, submit; the UI plans answers and submit (a start op is not planned here yet).
 *  NOT SENT, because the server side is drafted (DB 062, plus Backend routes) but is not on TEST yet: findings (flags), the 10-character "nothing changed" reply, and the return-rule fields. The UI holds them until it is applied and the switch in policy.ts is turned on.
 *  They stay in the outbox entry on the device. confirmHiddenQuestionIds is sent empty until the hidden-with-finding confirmation is wired to it.
 *  confirmHiddenQuestionIds now rides on the findings op too (a finding on a hidden question is otherwise rejected: finding_on_hidden_question). Only ids that have a finding are sent. */
export function toServerOp(op: BatchOp, ctx: { tenantId: string; inspectionId: string; deviceNowAtSend?: string }) {
  // deviceNowAtSend: the device clock (ISO UTC) when the request leaves, on EVERY sync op. DE's final name. Note only: the server computes skew against its own receive time.
  // It is NOT queuedAt (when the entry was filled in): an offline entry synced hours later with a correct clock must not look skewed.
  if (op.kind === "start") return { op: "start" as const, tenantId: ctx.tenantId, inspectionId: ctx.inspectionId, clientOpId: op.clientId, templateId: op.start.templateId, siteId: op.start.siteId, title: op.start.title, deviceNowAtSend: ctx.deviceNowAtSend ?? new Date().toISOString() }
  const base = { tenantId: ctx.tenantId, inspectionId: ctx.inspectionId, clientOpId: op.clientId, expectedRevision: op.expectedRevision, deviceNowAtSend: ctx.deviceNowAtSend ?? new Date().toISOString() }
  if (op.kind === "findings") { const plan = planFindings(op.findings, []); return { op: "findings" as const, ...base, findings: plan.findings, removeFindingIds: [...new Set(op.removeFindingIds)], confirmHiddenQuestionIds: [...new Set(op.confirmHiddenQuestionIds)] } }
  return op.kind === "answers" ? { op: "answers" as const, ...base, answers: op.answers } : { op: "submit" as const, ...base, confirmHiddenQuestionIds: op.meta?.confirmHiddenQuestionIds ?? [] }
}
export type OpResult = { ok: true; record?: InspectionRecord; /** revision the server returned for this op (start returns 1) */ revision?: number } | { ok: false; code: string; /** evidence_ref_*: which question and which evidence id the server refused (when it says) */ questionId?: string; evidenceId?: string; /** Backend: rejected for a cause that retrying cannot fix (status rejected + reason validation_failed). Blocks the entry for ANY reason. */ blocking?: boolean }
/** After a start op the server sets the revision (DE 067: start returns 1, answers sends 1 and gets 2, findings 3, submit 4). Start sends no expectedRevision.
 *  Read the revision from the start RESULT, never hardcode it: answers sends it, submit sends it + 1 (findings sends start + 1; submit then sends start + 2). */
export function reviseAfterStart(ops: BatchOp[], startRevision: number): BatchOp[] {
  const findingsSent = ops.some((op) => op.kind === "findings")
  return ops.map((op) => op.kind === "answers" ? { ...op, expectedRevision: startRevision } : op.kind === "findings" ? { ...op, expectedRevision: startRevision + 1 } : op.kind === "submit" ? { ...op, expectedRevision: startRevision + 1 + (findingsSent ? 1 : 0) } : op)
}
/** A server that takes the whole batch. Returns one result per op, in order. */
export type BatchRepository = { applyOps(inspectionId: string, ops: BatchOp[]): OpResult[] }
/** The reason to show: the code of the FIRST rejected op. previous_op_rejected only if nothing earlier explains it. */
export const firstRejection = (results: OpResult[]): string | undefined => { const bad = results.filter((r): r is { ok: false; code: string } => !r.ok); return (bad.find((r) => r.code !== "previous_op_rejected") ?? bad[0])?.code }
export const WAITING_FOR_SERVER = "waiting_for_server_support"
/** Server rejected: no eligible Default Reviewer yet (REVIEW 350). HELD: entry kept as queued, message shown, not retried in the background (only the person pressing Retry sends it again, the same payload is allowed), never purged. Not the validation_failed fingerprint rule. */
/** Server refused an evidence id in a file/photo answer (REVIEW 367/370, Backend codes). The entry is kept, the unchanged payload is refused here (same fingerprint rule as validation_failed),
 *  and the person removes the id from that question. A rejected or superseded id keeps failing later saves until it is removed. Re-adding the same bytes (same sha256) is not a change. */
export const EVIDENCE_REF_CODES: string[] = ["evidence_ref_invalid", "evidence_ref_duplicate"]
/** Read the refused question and evidence id from any of the server shapes (DE/Backend, relayed by Main; Backend has not confirmed the final names):
 *  - flat: { questionId, evidenceId? } (mock)   - 422: { code, details: [{ questionId, evidenceId? }] }   - sync errors[] as DE writes them: [{ code, question_id, detail }] where detail may hold the evidence id (076 v4).
 *  Today only the question is named; the evidence id may be missing. */
export function parseEvidenceRefDetail(source: unknown, code?: string): { questionId?: string; evidenceId?: string } {
  const pick = (x: unknown): { questionId?: string; evidenceId?: string } | undefined => {
    if (!x || typeof x !== "object") return undefined
    const r = x as Record<string, unknown>
    const own = typeof r.code === "string" ? r.code : code // an item without its own code takes the caller's code
    if (!own || !own.startsWith("evidence_ref_") || (code && own !== code)) return undefined // other codes (e.g. resubmit_no_real_change "q1,q3") are never read as evidence ids
    const q = r.questionId ?? r.question_id, e = r.evidenceId ?? r.evidence_id ?? (typeof r.detail === "string" && r.detail ? r.detail : undefined)
    return typeof q === "string" || typeof e === "string" ? { ...(typeof q === "string" ? { questionId: q } : {}), ...(typeof e === "string" ? { evidenceId: e } : {}) } : undefined
  }
  const list = Array.isArray(source) ? source : Array.isArray((source as { details?: unknown })?.details) ? (source as { details: unknown[] }).details : Array.isArray((source as { errors?: unknown })?.errors) ? (source as { errors: unknown[] }).errors : [source]
  for (const item of list) { const p = pick(item); if (p) return p }
  return {}
}
/** Which id to remove when the server names only the question: the id the server marks (evidenceId), else the id listed twice (duplicate), else the only id whose status is not ready, else none (never guess). */
export function inferBadEvidenceId(ids: string[], code: string, evidenceId?: string, statusOf?: (id: string) => string | undefined): string | undefined {
  if (evidenceId && ids.includes(evidenceId)) return evidenceId
  if (code === "evidence_ref_duplicate") { const dup = ids.find((id, i) => ids.indexOf(id) !== i); if (dup) return dup }
  if (statusOf) { const bad = ids.filter((id) => { const s = statusOf(id); return s !== undefined && s !== "ready" && s !== "active" }); if (bad.length === 1) return bad[0] }
  return undefined
}
/** Remove one evidence id from one file/photo question (the answer is a string array of evidence ids). Pure. Other questions and other ids are untouched. */
export function removeEvidenceId(answers: InspectionAnswer[], questionId: string, evidenceId: string): InspectionAnswer[] {
  return answers.map((a) => a.questionId === questionId && Array.isArray(a.value) ? { ...a, value: (a.value as unknown[]).filter((v) => v !== evidenceId) } : a)
}
export const NO_REVIEWER_CODE = "no_independent_reviewer"
export type OutboxState = "queued" | "syncing" | "conflict" | "blocked"
export type OutboxEntry = { /** evidence_ref_*: the question and evidence id the server named, for the remove-id action */ detail?: { questionId?: string; evidenceId?: string }; clientId: string; inspectionId: string; expectedRevision: number; answers: InspectionAnswer[]; findings: InspectionFinding[]; meta?: SubmitMeta; fingerprint: string; state: OutboxState; attempts: number; queuedAt: string; lastError?: string; /** When the person was first shown the purge warning. An entry is purged only 24 h after this. */ warnedAt?: string }
export type FlushResult = { inspectionId: string; outcome: "submitted" | "conflict" | "blocked" | "offline" | "busy"; record?: InspectionRecord; code?: string; retryAfter?: string }
export type OutboxScope = { userId: string; workspaceId: string }
type Store = Pick<Storage, "getItem" | "setItem"> & Partial<Pick<Storage, "removeItem" | "key" | "length">>

const PREFIX = "sentriq.inspections.outbox.v2:"
const NOTICE = "sentriq.inspections.outbox.notice:"
/** Fingerprint of the last payload the server refused with validation_failed, per inspection. Survives discard / back to edit, so the same payload cannot be sent again unchanged (Mohamed 28 Nov 5:28 PM, relayed by Main). */
const FAILED = "sentriq.inspections.failed.v1:"
export const SAME_FAILED_PAYLOAD = "SAME_FAILED_PAYLOAD"
const newClientId = () => globalThis.crypto?.randomUUID?.() ?? `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
const defaultStore = (): Store | undefined => (appLocal())

/** Remove every queue on this device (sign out). Also removes the old shared queue key. */
export function wipeAllOutboxes(store: Store | undefined = defaultStore()) {
  if (!store?.key || !store.removeItem || store.length === undefined) return
  const keys: string[] = []
  for (let i = 0; i < store.length; i++) { const key = store.key(i); if (key && (key.startsWith(PREFIX) || key === "sentriq.inspections.outbox.v1")) keys.push(key) }
  for (let i = 0; i < store.length; i++) { const key = store.key(i); if (key && (key.startsWith(NOTICE) || key.startsWith(FAILED) || key.startsWith("sentriq.inspections.confirmed.v1:"))) keys.push(key) }
  keys.forEach((key) => store.removeItem!(key))
}

const allKeys = (store: Store | undefined) => { const keys: string[] = []; if (store?.key && store.length !== undefined) for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && k.startsWith(PREFIX)) keys.push(k) } return keys }
/** How many submissions wait on this device, over every queue. Used for the sign out warning. */
export function pendingCount(store: Store | undefined = defaultStore()): number {
  return allKeys(store).reduce((sum, key) => { try { const rows = JSON.parse(store!.getItem(key) ?? "[]"); return sum + (Array.isArray(rows) ? rows.length : 0) } catch { return sum } }, 0)
}
/** On sign in: remove queues that belong to anyone else (a session that ended without a sign out). */
export function wipeOtherUsers(userId: string, store: Store | undefined = defaultStore()) {
  const mine = `:${encodeURIComponent(userId)}`
  allKeys(store).filter((key) => !key.endsWith(mine)).forEach((key) => store!.removeItem?.(key))
  // Confirmed-hidden keys are workspace:user:inspection. Remove other users' too.
  const CONF = "sentriq.inspections.confirmed.v1:"
  if (store?.key && store.length !== undefined) { const stale: string[] = []; for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && k.startsWith(CONF) && k.slice(CONF.length).split(":")[1] !== encodeURIComponent(userId)) stale.push(k) } stale.forEach((k) => store!.removeItem?.(k)) }
  // Notice keys are workspace:user. Remove other users' too.
  if (store?.key && store.length !== undefined) { const stale: string[] = []; for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && (k.startsWith(NOTICE) || k.startsWith(FAILED)) && !k.endsWith(mine)) stale.push(k) } stale.forEach((k) => store!.removeItem?.(k)) }
}

export function createOutbox(scope: OutboxScope, store: Store | undefined = defaultStore()) {
  if (!scope.userId || !scope.workspaceId) throw new Error("An outbox needs a user and a company.")
  const key = `${PREFIX}${encodeURIComponent(scope.workspaceId)}:${encodeURIComponent(scope.userId)}`
  const noticeKey = `${NOTICE}${encodeURIComponent(scope.workspaceId)}:${encodeURIComponent(scope.userId)}`
  const failedKey = `${FAILED}${encodeURIComponent(scope.workspaceId)}:${encodeURIComponent(scope.userId)}`
  const readFailed = (): Record<string, { fingerprint: string; code: string }> => { try { return JSON.parse(store?.getItem(failedKey) ?? "{}") ?? {} } catch { return {} } }
  const writeFailed = (m: Record<string, { fingerprint: string; code: string }>) => { store?.setItem(failedKey, JSON.stringify(m)) }
  const read = (): OutboxEntry[] => {
    if (!store) return []
    try {
      const parsed = JSON.parse(store.getItem(key) ?? "[]"); if (!Array.isArray(parsed)) return []
      const fresh = (parsed as OutboxEntry[]).filter((row) => !isPurgeable(row))
      if (fresh.length !== parsed.length) {
        store.setItem(key, JSON.stringify(fresh))
        // Remember that answers were removed, so the person is told (never a silent loss). The draft record stays.
        store.setItem(noticeKey, String(Number(store.getItem(noticeKey) ?? 0) + (parsed.length - fresh.length)))
      }
      return fresh
    } catch { return [] }
  }
  const write = (entries: OutboxEntry[]) => { store?.setItem(key, JSON.stringify(entries)) }
  const entry = (inspectionId: string) => read().find((item) => item.inspectionId === inspectionId)

  /** Queue a submission. Same payload: the existing entry (same client id). Changed payload: the entry is replaced and gets a NEW client id, so edits are never lost. */
  const enqueue = (input: { inspectionId: string; expectedRevision: number; answers: InspectionAnswer[]; findings: InspectionFinding[]; meta?: SubmitMeta }): OutboxEntry => {
    const entries = read()
    const fingerprint = payloadFingerprint(input.answers, input.findings)
    const failed = readFailed()[input.inspectionId]
    // validation_failed: the same payload is refused here and never sent again unchanged. A changed payload is a new attempt (never automatic: the person presses Send).
    if (failed && failed.fingerprint === fingerprint) throw Object.assign(new Error(SAME_FAILED_PAYLOAD), { code: SAME_FAILED_PAYLOAD, failedCode: failed.code })
    if (failed) { const m = readFailed(); delete m[input.inspectionId]; writeFailed(m) }
    const existing = entries.find((item) => item.inspectionId === input.inspectionId)
    if (existing && existing.fingerprint === fingerprint && (existing.state === "queued" || existing.state === "syncing")) return existing
    const next: OutboxEntry = { clientId: newClientId(), inspectionId: input.inspectionId, expectedRevision: input.expectedRevision, answers: structuredClone(input.answers), findings: structuredClone(input.findings), meta: input.meta ? cleanMeta(structuredClone(input.meta)) : undefined, fingerprint, state: "queued", attempts: 0, queuedAt: new Date().toISOString() }
    write([...entries.filter((item) => item.inspectionId !== input.inspectionId), next])
    return next
  }
  /** Drop a queued or blocked entry. The answers stay in the draft record. */
  const discard = (inspectionId: string) => write(read().filter((item) => item.inspectionId !== inspectionId))
  /** Export what is stuck, so nothing on a blocked entry is ever trapped on the device. */
  const exportBlocked = (inspectionId: string): string | undefined => { const found = entry(inspectionId); return found ? JSON.stringify({ inspectionId: found.inspectionId, answers: found.answers, findings: found.findings, queuedAt: found.queuedAt, lastError: found.lastError }, null, 2) : undefined }

  /** Send what is queued. Offline: nothing is sent and entries stay queued. A conflict keeps the answers on the device. */
  const flush = (repository: InspectionRepository, online: boolean, only?: string): FlushResult[] => {
    const results: FlushResult[] = []
    for (const item of read()) {
      if (only && item.inspectionId !== only) continue
      if (item.state === "conflict" || item.state === "blocked") continue
      if (item.lastError === NO_REVIEWER_CODE && !only) continue // held: background flushes leave it alone, a person pressing Retry (only) sends it again
      if (!online) { results.push({ inspectionId: item.inspectionId, outcome: "offline" }); continue }
      write(read().map((row) => row.clientId === item.clientId ? { ...row, state: "syncing" as const, attempts: row.attempts + 1 } : row))
      try {
        let record: InspectionRecord | undefined
        if ("applyOps" in repository) {
          // The server cannot take findings or the reply yet: sending would drop them silently. Hold the whole entry, keep it queued, send nothing.
          if ((!SERVER_ACCEPTS_FINDINGS && item.findings.length > 0) || (!SERVER_ACCEPTS_REPLY && item.meta?.reply)) {
            write(read().map((row) => row.clientId === item.clientId ? { ...row, state: "queued" as const, attempts: row.attempts - 1, lastError: WAITING_FOR_SERVER } : row))
            results.push({ inspectionId: item.inspectionId, outcome: "offline", code: WAITING_FOR_SERVER }); continue
          }
          const opResults = (repository as unknown as BatchRepository).applyOps(item.inspectionId, planOps(item))
          const code = firstRejection(opResults)
          if (code) throw Object.assign(new Error(code), { code, blocking: opResults.some((r) => !r.ok && r.blocking === true), ...((): { questionId?: string; evidenceId?: string } => { const b = opResults.find((r) => !r.ok && r.code === code); return b && !b.ok ? parseEvidenceRefDetail(b, code) : {} })() })
          record = opResults.map((r) => (r.ok ? r.record : undefined)).filter(Boolean).pop()
        } else record = repository.submit(item.inspectionId, item.answers, item.expectedRevision, item.findings, item.clientId, { ...cleanMeta(item.meta), deviceAt: new Date().toISOString() /* device time when the request leaves, NOT queuedAt (filled in at): an offline entry synced hours later with a correct clock must not look skewed */ })
        write(read().filter((row) => row.clientId !== item.clientId))
        { const m = readFailed(); if (m[item.inspectionId]) { delete m[item.inspectionId]; writeFailed(m) } }
        results.push({ inspectionId: item.inspectionId, outcome: "submitted", record })
      } catch (error) {
        const code = normalizeServerCode((error as { code?: string }).code)
        const conflict = code !== NO_REVIEWER_CODE && CONFLICT_CODES.includes(code) && (error as { blocking?: boolean }).blocking !== true
        const retryable = code !== NO_REVIEWER_CODE && isRetryable(code) && (error as { blocking?: boolean }).blocking !== true
        const stuck = !conflict && !BLOCKING_CODES.includes(code) && !retryable && countsAsStuck(code, item.attempts + 1)
        const serverBlocking = (error as { blocking?: boolean }).blocking === true // the server said retrying cannot help, whatever the reason
        const held = code === NO_REVIEWER_CODE
        const blocked = !held && (BLOCKING_CODES.includes(code) || stuck || serverBlocking)
        if (code === "validation_failed" || EVIDENCE_REF_CODES.includes(code)) writeFailed({ ...readFailed(), [item.inspectionId]: { fingerprint: item.fingerprint, code } }) // remember WHAT failed, not only that it failed
        write(read().map((row) => row.clientId === item.clientId ? { ...row, state: conflict ? "conflict" as const : blocked ? "blocked" as const : "queued" as const, lastError: code, ...(EVIDENCE_REF_CODES.includes(code) ? { detail: parseEvidenceRefDetail(error, code) } : {}) } : row))
        results.push({ inspectionId: item.inspectionId, outcome: conflict ? "conflict" : blocked ? "blocked" : retryable ? "busy" : "offline", code, retryAfter: (error as { retryAfter?: string }).retryAfter })
      }
    }
    return results
  }
  /** How many queued submissions the purge removed since the person last saw the message. Reading clears it. */
  const takePurged = (): number => { if (!store) return 0; read(); const n = Number(store.getItem(noticeKey) ?? 0); if (n > 0) store.setItem(noticeKey, "0"); return n }
  /** Warn before deletion: entries of this person that the purge will remove within OUTBOX_WARN_DAYS. */
  /** Pass the inspection ids whose warning the caller is about to RENDER. Only those are returned and stamped (warnedAt).
   *  Without ids it only reads: nothing is stamped, because nothing was shown. */
  const expiring = (shownIds?: string[]): Array<{ inspectionId: string; daysLeft: number }> => {
    const rows = read(), all = expiringSoon(rows)
    if (!shownIds) return all
    const soon = all.filter((x) => shownIds.includes(x.inspectionId)), ids = new Set(soon.map((x) => x.inspectionId))
    const stamp = rows.filter((row) => ids.has(row.inspectionId) && !row.warnedAt)
    if (stamp.length) { const at = new Date().toISOString(); write(rows.map((row) => (stamp.includes(row) ? { ...row, warnedAt: at } : row))) } // the warning is being shown now
    return soon
  }
  return { takePurged, read, entry, enqueue, discard, exportBlocked, flush, expiring }
}
export type Outbox = ReturnType<typeof createOutbox>

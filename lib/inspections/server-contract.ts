import type { InspectionFinding } from "./repository.ts"

// One place for how the UI talks to the server. Source: Main relayed Backend's dry-build notes on F30 (not checked by me against the DB). Pure functions, no network.
// Nothing here is called by the mock screens yet. A real adapter must use these.

/** Server limits: photoRefs is a string[] of at most 10. questionId and description are optional on the server. */
export const SERVER_FINDING_MAX_PHOTO_REFS = 10

/** Server reasons come as lowercase DB names, or as the Postgres code (P0409, 23514, 55P03). The UI also has older uppercase local names.
 *  This maps both to the one name the UI uses. Unknown names pass through unchanged. */
const CODE_ALIASES: Record<string, string> = {
  stale_revision: "STALE_REVISION", not_editable: "NOT_EDITABLE", not_found: "NOT_FOUND", reply_required: "REPLY_REQUIRED",
  client_id_payload_mismatch: "CLIENT_ID_PAYLOAD_MISMATCH", access_revoked: "ACCESS_REVOKED", forbidden: "FORBIDDEN", template_retired: "TEMPLATE_RETIRED",
  P0409: "revision_conflict", "55P03": "form_locked_try_again", busy_retry: "busy_retry",
}
export const normalizeServerCode = (code: string | undefined): string => (code ? CODE_ALIASES[code] ?? CODE_ALIASES[code.toLowerCase()] ?? code : "UNKNOWN")

/** Do not retry: P0409 (revision conflict) and 23514 (check violation). */
export const NO_RETRY_CODES = ["revision_conflict", "STALE_REVISION", "23514", "validation_failed"]
/** Retry once or twice, then keep the entry queued: 55P03 (form_locked_try_again) and HTTP 503 busy_retry (Retry-After 1). */
export const RETRY_CODES = ["form_locked_try_again", "busy_retry"]
export const MAX_AUTO_RETRIES = 2
export const DEFAULT_RETRY_AFTER_SECONDS = 1
export const isRetryable = (code: string | undefined) => RETRY_CODES.includes(normalizeServerCode(code))

/** An HTTP answer to a code. 503 with busy_retry is "try again"; the wait is Retry-After seconds (default 1, at most 10). */
export function codeFromHttp(status: number, body: { code?: string; reason?: string } | undefined): string {
  if (status === 503) return "busy_retry"
  return normalizeServerCode(body?.code ?? body?.reason)
}
export const retryAfterMs = (header: string | null | undefined): number => { const n = Number(header); return (Number.isFinite(n) && n > 0 ? Math.min(n, 10) : DEFAULT_RETRY_AFTER_SECONDS) * 1000 }

export type ServerFinding = { id: string; questionId?: string; title: string; description?: string; photoRefs: string[] }
/** UI flag to server finding. photoRefs are the server evidence ids of photos that are uploaded (a photo with a `ref`); the first 10 only.
 *  `pendingPhotos` counts photos with no server id yet: the caller must upload them first, or keep the entry queued. */
export function toServerFinding(finding: InspectionFinding): { finding: ServerFinding; pendingPhotos: number; droppedOverLimit: number } {
  const refs = (finding.photos ?? []).map((photo) => photo.ref).filter((ref): ref is string => typeof ref === "string" && ref.length > 0)
  const total = (finding.photos ?? []).length
  return {
    finding: { id: finding.id, questionId: finding.questionId || undefined, title: finding.title, description: finding.description?.trim() ? finding.description.trim() : undefined, photoRefs: refs.slice(0, SERVER_FINDING_MAX_PHOTO_REFS) },
    pendingPhotos: total - refs.length,
    droppedOverLimit: Math.max(0, refs.length - SERVER_FINDING_MAX_PHOTO_REFS),
  }
}
/** Findings to send, and the ids to remove on the server: those the server has (`serverIds`) that the UI no longer has. */
export function planFindings(findings: InspectionFinding[], serverIds: string[]) {
  const mapped = findings.map((finding) => toServerFinding(finding))
  return { findings: mapped.map((m) => m.finding), removeFindingIds: serverIds.filter((id) => !findings.some((f) => f.id === id)), pendingPhotos: mapped.reduce((n, m) => n + m.pendingPhotos, 0) }
}

/** The server has no reopen function. The UI must never send a reopen op. Reopen in the screens is the local mock only. */
export const SERVER_HAS_REOPEN = false
/** 062 api.inspection_resubmit(uuid, integer, text) is not on TEST yet. Until it is, a resubmit stays queued, nothing is sent. */
export const SERVER_HAS_RESUBMIT = false

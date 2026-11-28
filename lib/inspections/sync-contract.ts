// Sync queue rules from Backend (relayed by Main, Backend head df34d0b). Pure functions, no network. Mock only: no screen calls a real sync route yet.

/** The server stores these answers and replays them FOREVER for the same clientOpId. After the cause is fixed, rebuild the op with a NEW clientOpId. */
export const STORED_REJECTION_CODES = ["revision_conflict", "validation_failed", "reply_required_when_unchanged", "assignment_revoked", "site_access_lost", "not_permitted", "inspection_already_submitted", "inspection_already_exists", "template_version_retired_or_missing"]
/** Not stored by the server, same advice: build a new op with a new clientOpId. */
export const NOT_STORED_REJECTION_CODES = ["op_malformed"]
export const needsNewClientOpId = (code: string | undefined) => !!code && (STORED_REJECTION_CODES.includes(code) || NOT_STORED_REJECTION_CODES.includes(code))
/** HTTP 400 refuses the WHOLE batch. These carry a clientOpId: block and park that op (client bug), resend the rest. Never resend the batch unchanged. */
export const PARK_CODES = ["invalid_uuid", "reply_invalid", "duplicate_client_op_id", "tenant_mismatch"]
export const isParkCode = (code: string | undefined) => !!code && PARK_CODES.includes(code)
/** attach_evidence is NEVER queued (the database always refuses it). */
export const NEVER_QUEUED_OPS = ["attach_evidence"]

export const MAX_BATCH_OPS = 100
export const MAX_OP_BYTES = 900_000
export const opBytes = (op: unknown): number => new TextEncoder().encode(JSON.stringify(op)).length
/** An op over 900,000 bytes is parked and the user is told. */
export const isOpTooBig = (op: unknown) => opBytes(op) > MAX_OP_BYTES

/** The bad op from a 400 DTO message "ops.N.field ...". Returns the index, or undefined. */
export const badOpIndex = (message: string | undefined): number | undefined => { const m = /ops\.(\d+)\./.exec(message ?? ""); return m ? Number(m[1]) : undefined }
/** After a 400: park the bad op (by clientOpId or by DTO index) and return the rest to resend. */
export function parkBadOp<T extends { clientOpId: string }>(ops: T[], bad: { clientOpId?: string; message?: string }): { parked?: T; rest: T[] } {
  const index = bad.clientOpId ? ops.findIndex((op) => op.clientOpId === bad.clientOpId) : (badOpIndex(bad.message) ?? -1)
  if (index < 0 || index >= ops.length) return { rest: ops }
  return { parked: ops[index], rest: ops.filter((_, i) => i !== index) }
}
/** 413: split the batch in two. A single op that is too big is parked (never sent again). */
export function splitForTooLarge<T>(ops: T[]): { send: T[][]; parked: T[] } {
  const parked = ops.filter((op) => isOpTooBig(op)), fit = ops.filter((op) => !isOpTooBig(op))
  if (fit.length <= 1) return { send: fit.length ? [fit] : [], parked }
  const half = Math.ceil(fit.length / 2)
  return { send: [fit.slice(0, half), fit.slice(half)], parked }
}
/** Results come back in the same order as the ops. Match by position only. Returns undefined when the counts differ (do not guess). */
export function matchByPosition<O, R>(ops: O[], results: R[]): Array<{ op: O; result: R }> | undefined {
  return ops.length === results.length ? ops.map((op, i) => ({ op, result: results[i] })) : undefined
}
/** Rebuild a rejected op: a new clientOpId, the latest expectedRevision (result.revision of the last applied op). Never change content under an old id. */
export function rebuildOp<T extends { clientOpId: string; expectedRevision?: number }>(op: T, latestRevision: number | undefined, newId: () => string = () => crypto.randomUUID()): T {
  return { ...op, clientOpId: newId(), ...(latestRevision === undefined ? {} : { expectedRevision: latestRevision }) }
}
/** The same clientOpId is reused only to resend the SAME bytes after a transport failure, 429, 502 or 503. */
export const mayResendSameId = (httpStatus: number | undefined) => httpStatus === undefined || httpStatus === 429 || httpStatus === 502 || httpStatus === 503

export type WaitPlan = { action: "wait" | "park" | "refresh_token" | "sign_out" | "stop_keep_queue" | "reread"; delayMs?: number }
const MIN = 60_000
/** What to do with a whole-call answer. attempt counts from 1.
 *  429 (incl. sync_log_cap_reached): wait at least Retry-After (60 s default; more than 10 s is allowed), then back off in minutes while it repeats.
 *  503 busy_retry: Retry-After (1 s default), then back off. 502 database_error: minutes, park after 3 tries. 401: refresh once, then sign out. 403: stop, keep the queue. 409: re-read. */
export function syncWaitPlan(status: number, retryAfterHeader: string | null | undefined, attempt: number, refreshedAlready = false): WaitPlan {
  const header = Number(retryAfterHeader), headerMs = Number.isFinite(header) && header > 0 ? header * 1000 : undefined
  if (status === 429) return { action: "wait", delayMs: Math.max(headerMs ?? MIN, MIN) + Math.max(0, attempt - 1) * MIN }
  if (status === 503) return { action: "wait", delayMs: (headerMs ?? 1000) * (attempt <= 1 ? 1 : 2 ** (attempt - 1)) }
  if (status === 502) return attempt >= 3 ? { action: "park" } : { action: "wait", delayMs: attempt * MIN }
  if (status === 401) return refreshedAlready ? { action: "sign_out" } : { action: "refresh_token" }
  if (status === 403) return { action: "stop_keep_queue" }
  if (status === 409) return { action: "reread" }
  return { action: "wait", delayMs: MIN }
}

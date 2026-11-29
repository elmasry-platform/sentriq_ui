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
type OpLike = { clientOpId: string; inspectionId?: string }
/** When one op is parked, every LATER op of the same inspection waits behind it: its expectedRevision would skip the parked change and come back revision_conflict (stored forever). */
export function holdBehind<T extends OpLike>(ops: T[], parked: T[]): { send: T[]; held: T[] } {
  const firstParked = new Map<string, number>()
  parked.forEach((p) => { const at = ops.indexOf(p); if (p.inspectionId !== undefined && at >= 0) firstParked.set(p.inspectionId, Math.min(at, firstParked.get(p.inspectionId) ?? Infinity)) })
  const held = ops.filter((op, i) => !parked.includes(op) && op.inspectionId !== undefined && (firstParked.get(op.inspectionId) ?? Infinity) < i)
  return { send: ops.filter((op) => !parked.includes(op) && !held.includes(op)), held }
}
/** After a 400 (not duplicate_client_op_id): park the bad op (by clientOpId or DTO index); later ops of the same inspection are held behind it. */
export function parkBadOp<T extends OpLike>(ops: T[], bad: { clientOpId?: string; message?: string }): { parked?: T; rest: T[]; held: T[] } {
  const index = bad.clientOpId ? ops.findIndex((op) => op.clientOpId === bad.clientOpId) : (badOpIndex(bad.message) ?? -1)
  if (index < 0 || index >= ops.length) return { rest: ops, held: [] }
  const parked = ops[index], { send, held } = holdBehind(ops, [parked])
  return { parked, rest: send, held }
}
/** duplicate_client_op_id: do NOT park the first op (that would drop a real change). A later op with the same id and the same bytes is dropped;
 *  a later op with different content gets a new clientOpId. Order is kept. */
export function fixDuplicateClientOpIds<T extends { clientOpId: string }>(ops: T[], newId: () => string = () => crypto.randomUUID()): { ops: T[]; dropped: T[]; renewed: T[] } {
  const seen = new Map<string, string>(), out: T[] = [], dropped: T[] = [], renewed: T[] = []
  for (const op of ops) {
    const bytes = JSON.stringify(op), first = seen.get(op.clientOpId)
    if (first === undefined) { seen.set(op.clientOpId, bytes); out.push(op) }
    else if (first === bytes) dropped.push(op)
    else { const next = rebuildOp(op, undefined, newId); seen.set(next.clientOpId, JSON.stringify(next)); renewed.push(next); out.push(next) }
  }
  return { ops: out, dropped, renewed }
}
/** 413: split the batch in two. A single op that is too big is parked (never sent again); later ops of the same inspection are held behind it. */
export function splitForTooLarge<T extends OpLike>(ops: T[]): { send: T[][]; parked: T[]; held: T[] } {
  const parked = ops.filter((op) => isOpTooBig(op)), { send: fit, held } = holdBehind(ops, parked)
  if (fit.length <= 1) return { send: fit.length ? [fit] : [], parked, held }
  const half = Math.ceil(fit.length / 2)
  return { send: [fit.slice(0, half), fit.slice(half)], parked, held }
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
export const mayResendSameId = (httpStatus: number | undefined) => httpStatus === undefined || httpStatus === 429 || httpStatus === 502 || httpStatus === 503 || httpStatus === 504

export type WaitPlan = { action: "wait" | "park" | "refresh_token" | "sign_out" | "stop_keep_queue" | "reread"; delayMs?: number }
const MIN = 60_000
/** What to do with a whole-call answer. attempt counts from 1.
 *  429 (incl. sync_log_cap_reached): wait at least Retry-After (60 s default; the wait is capped at 60 s, same rule as retryAfterMs), then back off in minutes while it repeats.
 *  503 busy_retry: Retry-After (1 s default), then back off. 504 database_timeout: resend the same batch, 5 s steps. 502 database_error: minutes, park after 3 tries. 401: refresh once, then sign out. 403: stop, keep the queue. 409: re-read. */
export function syncWaitPlan(status: number, retryAfterHeader: string | null | undefined, attempt: number, refreshedAlready = false): WaitPlan {
  const header = Number(retryAfterHeader), headerMs = Number.isFinite(header) && header > 0 ? header * 1000 : undefined
  if (status === 429) return { action: "wait", delayMs: Math.max(headerMs ?? MIN, MIN) + Math.max(0, attempt - 1) * MIN }
  if (status === 503) return { action: "wait", delayMs: (headerMs ?? 1000) * (attempt <= 1 ? 1 : 2 ** (attempt - 1)) }
  // 504 database_timeout: the DB replays by clientOpId, so the SAME batch is resent unchanged. 5 s, 10 s, ... capped at 60 s. Keep batches small (body limit 900000 bytes, 413).
  if (status === 504) return { action: "wait", delayMs: Math.min(attempt, 12) * 5000 }
  if (status === 502) return attempt >= 3 ? { action: "park" } : { action: "wait", delayMs: attempt * MIN }
  if (status === 401) return refreshedAlready ? { action: "sign_out" } : { action: "refresh_token" }
  if (status === 403) return { action: "stop_keep_queue" }
  if (status === 409) return { action: "reread" }
  return { action: "wait", delayMs: MIN }
}

/** One element of the sync response results[]. The `blocking: true` field (exact key, boolean) on a "rejected" / "validation_failed" result is real (Backend 233c68f). Treating it as blocked and never retrying is the Reviewer's recommendation, not a decision by Mohamed. */
export type SyncResultItem = { status: string; reason?: string; blocking?: boolean; clientOpId?: string; inspectionId?: string }
/** Maps a rejected sync result to what the outbox needs. blocking is kept only when the server sent exactly true. Applied results are not mapped here. */
export function rejectedToOpResult(item: SyncResultItem): { ok: false; code: string; blocking?: boolean } | undefined {
  if (item.status !== "rejected") return undefined // only a rejected item can fail an op; an applied item with blocking:true is ignored
  return { ok: false, code: item.reason ?? "UNKNOWN", ...(item.blocking === true ? { blocking: true } : {}) }
}

/** Backend body limit for POST /v1/inspections/sync is 900,000 bytes (413 payload_too_large above it). Split ops into batches that stay under a margin.
 *  Order is kept; one op is never cut. An op that alone is over the limit goes out alone (the server will answer 413 and the entry is blocked as too large). */
export const SYNC_BODY_LIMIT_BYTES = 900_000
export function splitSyncBatches<T>(ops: T[], limitBytes = SYNC_BODY_LIMIT_BYTES - 20_000): T[][] {
  const size = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length + 1
  const out: T[][] = []; let cur: T[] = [], bytes = 0
  for (const op of ops) {
    const n = size(op)
    if (cur.length > 0 && bytes + n > limitBytes) { out.push(cur); cur = []; bytes = 0 }
    cur.push(op); bytes += n
  }
  if (cur.length > 0) out.push(cur)
  return out
}

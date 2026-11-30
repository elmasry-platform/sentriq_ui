import type { ApiErrorBody, CreateFormRequest, SaveFormRequest, SubmitFormRequest, ApproveFormRequest, ReturnFormRequest, FormStatusRequest, CloneFormRequest, ValidateFormRequest, InspectionDetail, InspectionListItem, ReviewDecisionRequest, SyncRequest, SyncResponse, EvidenceDiscardRequest } from "./contract-types.ts"
import { codeFromHttp, retryAfterMs } from "../inspections/server-contract.ts"

// Backend client for Forms & Inspections. Built against Backend's route doc rev 2 (DRAFT). MOCK-TESTED ONLY: no real call has been made.
// Rules from the doc: Bearer token on every route except /health; no cookies; one error shape; key on `code`, never on text; 401 has no code;
// 503 busy_retry is retried ONCE after Retry-After; 409 is never retried; unknown code is a stop. No file bytes go through the Backend.
// Evidence intent/confirm/download are NOT here: their request shapes are not typed yet (DB 068, spec only).

/** Evidence shapes from Backend's response-shape doc (TEST catalog + local migration text). NOT verified on a real database: 068 was not on TEST at the last check (3:20 PM Cairo, Main). Re-check. */
export type EvidenceIntentRequest = { tenantId: string; clientEvidenceId: string; linkedType: "inspection" | "finding" | "action" | "follow_up"; linkedId: string; fileName: string; mimeType: string; bytes: number; originalSha256?: string; supersedes?: string }
export type EvidenceScanState = "not_scanned" | "clean" | "rejected"
export type EvidenceDownload = { url: string; expiresInSeconds: number; evidenceId: string; fileName: string; mimeType: string; sizeBytes: number; sha256: string; supersededBy: string | null }

export type ClientFetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ status: number; headers: { get(name: string): string | null }; text(): Promise<string> }>
export type ApiFailure = { ok: false; kind: "auth" | "offline" | "timeout" | "retry_later" | "rejected" | "server"; status: number; code: string; retryAfterMs: number; /** true only when sending the same request again cannot double-apply: reads, and sync (every op carries a stable clientOpId). Review, confirm, discard and other writes are false: after a timeout re-read first. */ retrySafe?: boolean; /** 504 database_timeout: the write may have been applied. Re-read the record and revision before resending (never show a plain failure). */ outcomeUnknown?: boolean }
export type ApiResult<T> = { ok: true; status: number; data: T; /** Header X-Next-Cursor, null when absent (last page). Only lists send it. */ nextCursor?: string | null } | ApiFailure

export type BackendClientOptions = { baseUrl: string; getToken: () => Promise<string | null> | string | null; fetchImpl?: ClientFetch; sleep?: (ms: number) => Promise<void>; timeoutMs?: number }

export function createBackendClient(options: BackendClientOptions) {
  const base = options.baseUrl.replace(/\/+$/, "")
  const doFetch: ClientFetch = options.fetchImpl ?? ((url, init) => fetch(url, init))
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))

  const timeoutMs = options.timeoutMs ?? 20000
  // Reads and sync may be sent again after a timeout. Everything else is a write: never sent again automatically after a timeout.
  const safeToRepeat = (method: string, path: string, body: unknown) => {
    if (method === "GET") return true
    if (path === "/v1/inspections/sync") { const ops = (body as { ops?: { clientOpId?: string }[] } | undefined)?.ops; return Array.isArray(ops) && ops.length > 0 && ops.every((o) => typeof o?.clientOpId === "string" && o.clientOpId !== "") }
    return false
  }

  async function once<T>(method: string, path: string, body: unknown, auth: boolean): Promise<ApiResult<T>> {
    const headers: Record<string, string> = { accept: "application/json" }
    if (auth) {
      const token = await options.getToken()
      if (!token) return { ok: false, kind: "auth", status: 401, code: "http_401", retryAfterMs: 0 }
      headers.authorization = `Bearer ${token}`
    }
    if (body !== undefined) headers["content-type"] = "application/json"
    const ctl = new AbortController(); let timedOut = false
    const timer = setTimeout(() => { timedOut = true; ctl.abort() }, timeoutMs)
    const lost = (): ApiFailure => timedOut
      ? { ok: false, kind: "timeout", status: 0, code: "timeout", retryAfterMs: 0, retrySafe: safeToRepeat(method, path, body), outcomeUnknown: method !== "GET" }
      : { ok: false, kind: "offline", status: 0, code: "offline", retryAfterMs: 0, retrySafe: safeToRepeat(method, path, body), outcomeUnknown: method !== "GET" }
    // The timer covers the headers AND the body read: a server that answers and then stalls is also a timeout.
    const aborted = new Promise<never>((_, rej) => ctl.signal.addEventListener("abort", () => rej(new Error("aborted"))))
    aborted.catch(() => undefined)
    let res, raw: string
    try {
      res = await Promise.race([doFetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl.signal }), aborted])
      raw = await Promise.race([res.text().catch(() => ""), aborted])
    } catch { clearTimeout(timer); return lost() }
    clearTimeout(timer)
    let json: unknown
    try { json = raw ? JSON.parse(raw) : undefined } catch { json = undefined }
    if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status, data: json as T, nextCursor: res.headers.get("x-next-cursor") || null }
    const err = (json && typeof json === "object" ? json : {}) as Partial<ApiErrorBody>
    const wait = retryAfterMs(res.headers.get("retry-after"))
    if (res.status === 401) return { ok: false, kind: "auth", status: 401, code: "http_401", retryAfterMs: 0 }
    const code = res.status === 429 && !err.code ? "rate_limited" : codeFromHttp(res.status, { code: err.code })
    if (res.status === 504) return { ok: false, kind: "timeout", status: 504, code: "database_timeout", retryAfterMs: 0, retrySafe: safeToRepeat(method, path, body), outcomeUnknown: true }
    if (code === "busy_retry" || res.status === 429) return { ok: false, kind: "retry_later", status: res.status, code, retryAfterMs: wait }
    if (res.status >= 500) return { ok: false, kind: "server", status: res.status, code: res.status === 503 ? "busy_retry" : "database_error", retryAfterMs: wait }
    return { ok: false, kind: "rejected", status: res.status, code, retryAfterMs: 0 }
  }

  /** 503 busy_retry is tried once more after Retry-After (the server answered and did not apply it). A timeout or offline is NEVER retried here: see retrySafe. 409 never. */
  async function request<T>(method: string, path: string, body?: unknown, auth = true): Promise<ApiResult<T>> {
    const first = await once<T>(method, path, body, auth)
    if (!first.ok && first.kind === "retry_later" && first.status === 503) { await sleep(first.retryAfterMs); return once<T>(method, path, body, auth) }
    return first
  }
  type QueryValue = string | string[] | undefined
  // A list value repeats the key (status=a&status=b). Empty strings and undefined are left out.
  const q = (params: Record<string, QueryValue>) => { const p = Object.entries(params).flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).filter((x) => x !== undefined && x !== "").map((x) => `${encodeURIComponent(k)}=${encodeURIComponent(x as string)}`)).join("&"); return p ? `?${p}` : "" }
  const MAX_LIST_PAGES = 1000
  /** All pages of a keyset list (Backend contract, feat/inspections-keyset-cursor d7f0fb34, NOT deployed, mock only): body is an array, the next page cursor is in X-Next-Cursor,
   *  an EMPTY page with a cursor is valid and the loop keeps going, the loop ends only when the header is absent. The same filters go on every page; offset is never sent (cursor + offset = 400).
   *  Rows with a null or empty id are skipped. A repeated cursor or MAX_LIST_PAGES pages stops with code "cursor_loop" / "too_many_pages". A failed page returns the failure plus the rows read so far. */
  async function listAll<T extends { id?: string | null }>(path: string, params: Record<string, QueryValue> = {}, onPage?: (rows: T[], page: number) => void): Promise<{ ok: true; rows: T[]; pages: number } | (ApiFailure & { rows: T[]; pages: number })> {
    const { offset: _offset, cursor: _cursor, ...filters } = params
    const rows: T[] = []; const seen = new Set<string>(); let cursor: string | undefined; let pages = 0
    for (;;) {
      const r = await request<T[]>("GET", `${path}${q(cursor ? { ...filters, cursor } : filters)}`)
      if (!r.ok) return { ...r, rows, pages }
      pages += 1
      const got = (Array.isArray(r.data) ? r.data : []).filter((row) => row && typeof row.id === "string" && row.id !== "")
      rows.push(...got); onPage?.(got, pages)
      if (!r.nextCursor) return { ok: true, rows, pages }
      if (seen.has(r.nextCursor)) return { ok: false, kind: "server", status: 200, code: "cursor_loop", retryAfterMs: 0, rows, pages }
      if (pages >= MAX_LIST_PAGES) return { ok: false, kind: "server", status: 200, code: "too_many_pages", retryAfterMs: 0, rows, pages }
      seen.add(r.nextCursor); cursor = r.nextCursor
    }
  }

  return {
    request,
    health: () => request<unknown>("GET", "/health", undefined, false),
    listInspections: (params: Record<string, QueryValue> = {}) => request<InspectionListItem[]>("GET", `/v1/inspections${q(params)}`),
    /** Every page of GET /v1/inspections (mine=true, status list, siteId, limit are plain params). See listAll. */
    listAllInspections: (params: Record<string, QueryValue> = {}, onPage?: (rows: InspectionListItem[], page: number) => void) => listAll<InspectionListItem>("/v1/inspections", params, onPage),
    getInspection: (id: string) => request<InspectionDetail>("GET", `/v1/inspections/${encodeURIComponent(id)}`),
    sync: (body: SyncRequest) => request<SyncResponse>("POST", "/v1/inspections/sync", body),
    review: (id: string, body: ReviewDecisionRequest) => request<unknown>("POST", `/v1/inspections/${encodeURIComponent(id)}/review`, body),
    listForms: (params: Record<string, string | undefined> = {}) => request<unknown[]>("GET", `/v1/forms${q(params)}`),
    getForm: (id: string) => request<unknown>("GET", `/v1/forms/${encodeURIComponent(id)}`),
    validateForm: (body: ValidateFormRequest) => request<unknown>("POST", "/v1/forms/validate", body),
    createForm: (body: CreateFormRequest) => request<{ id: string }>("POST", "/v1/forms", body),
    saveForm: (id: string, body: SaveFormRequest) => request<unknown>("PUT", `/v1/forms/${encodeURIComponent(id)}`, body),
    submitForm: (id: string, body: SubmitFormRequest) => request<undefined>("POST", `/v1/forms/${encodeURIComponent(id)}/submit`, body),
    returnForm: (id: string, body: ReturnFormRequest) => request<undefined>("POST", `/v1/forms/${encodeURIComponent(id)}/return`, body),
    approveForm: (id: string, body: ApproveFormRequest) => request<{ version: number }>("POST", `/v1/forms/${encodeURIComponent(id)}/approve`, body),
    setFormStatus: (id: string, body: FormStatusRequest) => request<undefined>("POST", `/v1/forms/${encodeURIComponent(id)}/status`, body),
    cloneForm: (id: string, body: CloneFormRequest = {}) => request<{ id: string }>("POST", `/v1/forms/${encodeURIComponent(id)}/clone`, body),
    listFormVersions: (id: string) => request<unknown[]>("GET", `/v1/forms/${encodeURIComponent(id)}/versions`),
    getFormVersion: (id: string, version: number) => request<unknown>("GET", `/v1/forms/${encodeURIComponent(id)}/versions/${version}`),
    compareForm: (id: string, params: Record<string, string | undefined>) => request<unknown>("GET", `/v1/forms/${encodeURIComponent(id)}/compare${q(params)}`),
    reviewQueue: (params: Record<string, QueryValue> = {}) => request<unknown[]>("GET", `/v1/inspections/review-queue${q(params)}`),
    listAllReviewQueue: (params: Record<string, QueryValue> = {}, onPage?: (rows: { id?: string | null }[], page: number) => void) => listAll<{ id?: string | null }>("/v1/inspections/review-queue", params, onPage),
    evidenceIntent: (body: EvidenceIntentRequest) => request<Record<string, unknown>>("POST", "/v1/evidence/intents", body),
    evidenceStatus: (id: string) => request<{ scanState: EvidenceScanState }>("GET", `/v1/evidence/${encodeURIComponent(id)}`),
    confirmEvidence: (id: string, body: { tenantId: string; sha256: string }) => request<Record<string, unknown>>("POST", `/v1/evidence/${encodeURIComponent(id)}/confirm`, body),
    evidenceDownload: (id: string, tenantId: string) => request<EvidenceDownload>("GET", `/v1/evidence/${encodeURIComponent(id)}/download${q({ tenantId })}`),
    discardEvidence: (id: string, body: EvidenceDiscardRequest) => request<undefined>("POST", `/v1/evidence/${encodeURIComponent(id)}/discard`, body),
  }
}

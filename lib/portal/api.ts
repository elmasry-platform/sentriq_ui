import { BACKEND_URL, SUPABASE_ANON_KEY, SUPABASE_URL } from "./supabase.ts"

export type MembershipLevel = "company_superadmin" | "company_admin" | "employee"

export interface CapabilitiesProfile {
  user: { id: string; email?: string }
  tenantId: string
  membership: {
    id: string
    level: MembershipLevel
    status: string
    displayName: string | null
    siteIds: string[]
    functionalRoles: string[]
  } | null
  entitlements: { entitlement_kind: string; entitlement_key: string; entitled: boolean }[] | null
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status; this.name = "ApiError" }
}

/** Every portal call has a 20 s limit. A hung server becomes ApiError "request_timeout" (a screen error with Retry), never an endless loader. */
export const PORTAL_TIMEOUT_MS = 20000
let timeoutMs = PORTAL_TIMEOUT_MS
/** Tests only. */
export function setPortalTimeoutForTest(ms: number) { timeoutMs = ms }
async function timedFetch(url: string, init: RequestInit): Promise<Response> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  try { return await fetch(url, { ...init, signal: ctl.signal }) }
  catch (e) { throw new ApiError(0, ctl.signal.aborted ? "request_timeout" : "request_offline") }
  finally { clearTimeout(timer) }
}

async function parse(res: Response) {
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    // Backend answers with a lowercase `code` (for example invalid_tenant_id). Key on it first; PostgREST codes (42501, P0001) are not used.
    const code = body && typeof body.code === "string" && /^[a-z][a-z0-9_]+$/.test(body.code) ? body.code : null
    const message = code ?? (body && typeof body.message === "string" ? body.message : `request_failed_${res.status}`)
    throw new ApiError(res.status, message)
  }
  return body
}

/** Capabilities profile from the trusted backend (verifies the token server-side). */
export async function getCapabilities(accessToken: string, tenantId: string): Promise<CapabilitiesProfile> {
  const res = await timedFetch(`${BACKEND_URL}/v1/me/capabilities?tenantId=${tenantId}`, {
    headers: { authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  })
  return parse(res)
}

export async function authorize(accessToken: string, tenantId: string, permissionKey: string, action: string): Promise<boolean> {
  const res = await timedFetch(`${BACKEND_URL}/v1/authorize`, {
    method: "POST",
    headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
    body: JSON.stringify({ tenantId, permissionKey, action }),
    cache: "no-store",
  })
  const body = await parse(res)
  return body.allowed === true
}

/** Three-way answer for one permission check. "denied" only when the server said allowed:false. Any failed call (network, timeout, 401, 403, 5xx, answer without a boolean) is "error": it is NOT a denial. */
export type AuthorizeOutcome = { state: "allowed" } | { state: "denied" } | { state: "error"; status: number; code: string }
export async function authorizeOutcome(accessToken: string, tenantId: string, permissionKey: string, action: string, siteId?: string): Promise<AuthorizeOutcome> {
  try {
    const res = await timedFetch(`${BACKEND_URL}/v1/authorize`, {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify(siteId ? { tenantId, permissionKey, action, siteId } : { tenantId, permissionKey, action }),
      cache: "no-store",
    })
    const body = await parse(res)
    if (body && body.allowed === true) return { state: "allowed" }
    if (body && body.allowed === false) return { state: "denied" }
    return { state: "error", status: res.status, code: "unexpected_answer" }
  } catch (e) {
    return e instanceof ApiError ? { state: "error", status: e.status, code: e.message } : { state: "error", status: 0, code: "request_failed" }
  }
}

/** Direct audited PostgREST RPC with the caller's own token (RLS enforced in the DB). */
export async function rpc<T>(fn: string, args: Record<string, unknown>, accessToken: string): Promise<T> {
  const res = await timedFetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_ANON_KEY,
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
      "Content-Profile": "api",
      "Accept-Profile": "api",
    },
    body: JSON.stringify(args),
    cache: "no-store",
  })
  return parse(res)
}

/** Real assigned-only signal: the database function api.is_assigned_only_inspection_reader(tenant). "yes" only when the answer is exactly true. A failed call is "unknown", never "no". */
export type AssignedOnlyState = "yes" | "no" | "unknown"
export async function assignedOnlyState(accessToken: string, tenantId: string): Promise<AssignedOnlyState> {
  try {
    const v = await rpc<unknown>("is_assigned_only_inspection_reader", { p_tenant_id: tenantId }, accessToken)
    return v === true ? "yes" : v === false ? "no" : "unknown"
  } catch { return "unknown" }
}

export async function select<T>(resource: string, query: Record<string, string>, accessToken: string): Promise<T> {
  const params = new URLSearchParams(query)
  const res = await timedFetch(`${SUPABASE_URL}/rest/v1/${resource}?${params}`, {
    headers: { apikey: SUPABASE_ANON_KEY, authorization: `Bearer ${accessToken}`, "Accept-Profile": "api" },
    cache: "no-store",
  })
  return parse(res)
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** One read of api.v_sites with the user's token. The request is limited by construction: tenant AND id=in.(the user's own listed site ids, uuids only). It does not rely on row security to trim. Any failure = no names (short ids stay). Not Proven against a real account. */
export async function loadSiteNames(accessToken: string, tenantId: string, siteIds: string[]): Promise<Record<string, string>> {
  const ids = [...new Set(siteIds.filter((i) => typeof i === "string" && UUID_RE.test(i)))]
  if (ids.length === 0) return {}
  try {
    const rows = await select<{ id: string; name?: string | null }[]>("v_sites", { workspaceId: `eq.${tenantId}`, id: `in.(${ids.join(",")})`, select: "id,name" }, accessToken)
    const out: Record<string, string> = {}
    if (Array.isArray(rows)) for (const r of rows) if (r && typeof r.id === "string" && ids.includes(r.id) && typeof r.name === "string" && r.name.trim()) out[r.id] = r.name.trim()
    return out
  } catch { return {} }
}

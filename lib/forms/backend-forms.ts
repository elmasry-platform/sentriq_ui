import { emptyForm } from "./domain.ts"
import type { ApiResult, ApiFailure } from "../server/client.ts"

// Real Backend path for Forms (portal screen). Pure helpers, no network of their own: the screen passes a client.
// Shapes follow Backend's response-shape doc (4166589a, TEST catalog read of 3:22 PM) and route doc rev 2 (DRAFT). Only mock-tested here.

export type FormRow = {
  id: string; workspaceId: string; title: Record<string, string>; category: string; status: string; revision: number
  definition: Record<string, unknown>; ownerMembershipId: string; updatedAt: string; languages: string[]
  changeNote: string | null; returnReason: string | null; submittedBy: string | null; submittedAt: string | null; lastEditedBy: string | null
}
export type Lang = "en" | "ar"

/** Title in the reader's language, then the other one, then a plain fallback. Never empty. */
export function pickTitle(row: Pick<FormRow, "title">, lang: Lang, fallback = "—"): string {
  const t = row.title ?? {}
  const other = lang === "en" ? "ar" : "en"
  return [t[lang], t[other], ...Object.values(t)].find((v) => typeof v === "string" && v.trim() !== "")?.trim() ?? fallback
}

/** Counts for a one-line summary. The server definition is read defensively: any shape is accepted, missing parts count as 0. */
export function definitionSummary(definition: unknown): { sections: number; questions: number } {
  const d = (definition && typeof definition === "object" ? definition : {}) as { sections?: unknown; questions?: unknown }
  return { sections: Array.isArray(d.sections) ? d.sections.length : 0, questions: Array.isArray(d.questions) ? d.questions.length : 0 }
}

/** Status shown to people. Unknown server status shows as is (never hidden). */
export const KNOWN_STATUS = ["draft", "in_approval", "published", "retired", "archived"] as const
export const statusKnown = (s: string): boolean => (KNOWN_STATUS as readonly string[]).includes(s)

/** Which buttons to offer. The server is the judge (403, form_status_transition_not_allowed...); this only avoids offering the obviously wrong one.
 *  submit, return and status stay OFF until Backend's void-RPC fix is confirmed (Main, 5:03 PM). */
export function allowedActions(row: Pick<FormRow, "status">): { edit: boolean; validate: boolean; approve: boolean } {
  return { edit: row.status === "draft", validate: row.status === "draft", approve: row.status === "in_approval" }
}

export type NewFormInput = { titleEn: string; titleAr: string; category: string }
export type NewFormError = "title_required" | "category_too_long"
export function checkNewForm(input: NewFormInput): NewFormError | null {
  if (!input.titleEn.trim() && !input.titleAr.trim()) return "title_required"
  if (input.category.trim().length > 100) return "category_too_long"
  return null
}
/** Body for POST /v1/forms and /v1/forms/validate. The definition is the builder's own empty form (one section, no questions) without the parts the server keeps as columns. */
export function buildFormBody(input: NewFormInput) {
  const base = emptyForm()
  const title: Record<string, string> = {}
  if (input.titleEn.trim()) title.en = input.titleEn.trim()
  if (input.titleAr.trim()) title.ar = input.titleAr.trim()
  const { title: _t, category: _c, id: _i, draftId: _d, status: _s, revision: _r, modifiedAt: _m, publishedVersions: _p, ...definition } = base
  void _t; void _c; void _i; void _d; void _s; void _r; void _m; void _p
  return { title, category: input.category.trim() || "Custom", languages: Object.keys(title), definition: definition as Record<string, unknown> }
}

/** After a write whose outcome is unknown (timeout, offline, 504 database_timeout) the screen must NOT say "failed". It re-reads the record and compares the revision. */
export type RereadVerdict = "applied" | "not_applied" | "unknown"
export type Reader = (id: string) => Promise<ApiResult<{ revision?: number } | undefined>>
export async function verifyAfterUnknown(read: Reader, id: string, revisionBefore: number, expectedAfter: (row: { revision?: number; status?: string }) => boolean): Promise<RereadVerdict> {
  const r = await read(id)
  if (!r.ok || !r.data) return "unknown"
  const row = r.data as { revision?: number; status?: string }
  if (expectedAfter(row)) return "applied"
  return typeof row.revision === "number" && row.revision === revisionBefore ? "not_applied" : "unknown"
}
export const isOutcomeUnknown = (r: ApiResult<unknown>): r is ApiFailure => !r.ok && (r.outcomeUnknown === true || r.code === "database_timeout")

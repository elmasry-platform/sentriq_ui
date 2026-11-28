import { appLocal } from "../storage-ns.ts"
import { approveAndPublish, submitForApproval, LifecycleError, type Actor, type ApprovalContext, type FormLifecycle, type LifecycleErrorCode } from "./lifecycle.ts"

// Mock only: keeps the approval state of each template in this browser, so it survives close and reopen.
// The real state belongs to the server. Nothing here is sent anywhere.
const KEY = "sentriq.forms.lifecycle.v1"
type Store = Record<string, FormLifecycle>
function read(): Store { try { return !appLocal() ? {} : (JSON.parse(appLocal()!.getItem(KEY) || "{}") as Store) } catch { return {} } }
export function loadLifecycle(formId: string): FormLifecycle | undefined { return read()[formId] }
export function saveLifecycle(rec: FormLifecycle) { try { const all = read(); all[rec.formId] = rec; appLocal()!.setItem(KEY, JSON.stringify(all)) } catch { /* mock: ignore */ } }
export function isInApproval(formId: string) { return read()[formId]?.state === "in_approval" }

/** Stand-in until the real approve key is wired: the demo role decides who can approve. The creator is still blocked by the author rule. */
const NO_APPROVE = new Set(["inspector", "employee", "form_designer"])
export function demoActorForRole(role: string | null | undefined): Actor {
  const r = role || "company_admin"
  return { id: `demo-${r}`, canApprove: !NO_APPROVE.has(r), canRetire: !NO_APPROVE.has(r), canClone: true }
}
export function currentDemoRole(): string { try { return (typeof sessionStorage !== "undefined" && sessionStorage.getItem("sentriq-demo-role")) || "company_admin" } catch { return "company_admin" } }

/** MOCK ONLY. How many independent reviewers the company has. The real number must come from Backend in one server field (DB 062/064 + 075, not built). The demo fixture sets it with sessionStorage "sentriq-demo-reviewers"; when nothing is set the mock assumes 1. A caller that knows the real count passes it to the builder instead. */
export const MOCK_INDEPENDENT_REVIEWERS_DEFAULT = 1
export function mockIndependentReviewers(): number { try { const v = typeof sessionStorage !== "undefined" ? sessionStorage.getItem("sentriq-demo-reviewers") : null; const n = v === null ? NaN : Number(v); return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : MOCK_INDEPENDENT_REVIEWERS_DEFAULT } catch { return MOCK_INDEPENDENT_REVIEWERS_DEFAULT } }

/** Dry run before publishing: a blocked approver (for example the author) must not publish. Returns the new record, or the error code. */
export function tryApprove(rec: FormLifecycle, actor: Actor, ctx: ApprovalContext): { ok: true; next: FormLifecycle } | { ok: false; code: LifecycleErrorCode } {
  try { return { ok: true, next: approveAndPublish(rec, actor, ctx) } } catch (e) { return { ok: false, code: e instanceof LifecycleError ? e.code : "no_permission" } }
}

/** The toolbar Publish button never publishes by itself: it sends the template for approval. Every send needs a change note of at least 5
 *  characters (DB rule, form_change_note_required), also the first one. Without a note the caller opens Details and actions. Only a different person can approve. */
export function publishRequest(rec: FormLifecycle, actor: Actor, validationErrorCount: number, changeNote: string | undefined, ctx: ApprovalContext): { kind: "sent"; next: FormLifecycle } | { kind: "needs_note" } | { kind: "error"; code: LifecycleErrorCode } {
  try { return { kind: "sent", next: submitForApproval(rec, actor, changeNote, validationErrorCount, ctx) } } catch (e) {
    const code = e instanceof LifecycleError ? e.code : "no_permission"
    return code === "form_change_note_required" ? { kind: "needs_note" } : { kind: "error", code }
  }
}

/** A typed change note belongs to one send. When the state changes (sent, returned, withdrawn, approved) the note is cleared. */
export function noteAfterStateChange(prevState: string, nextState: string, note: string): string { return prevState === nextState ? note : "" }

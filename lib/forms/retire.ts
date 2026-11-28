// Retire and un-retire a template from the library or the builder. Retire replaces Archive (decision 28 Nov).
// Mock only: the state and the History live in this browser. A reason of 5+ characters is required to retire; un-retire is logged too.
import { formRepository } from "./repository.ts"
import { lifecycleFromForm, retire, unretire, UNRETIRE_TARGET, type Actor, type FormLifecycle } from "./lifecycle.ts"
import { loadLifecycle, saveLifecycle } from "./lifecycle-store.ts"

function current(formId: string, actor: Actor): { rec: FormLifecycle } | undefined {
  const form = formRepository.get(formId); if (!form) return undefined
  const base = lifecycleFromForm(form, actor.id), stored = loadLifecycle(formId)
  return { rec: stored && stored.state === base.state ? stored : base }
}
export function retireForm(formId: string, actor: Actor, reason: string): FormLifecycle {
  const found = current(formId, actor); if (!found) throw new Error("form_not_found")
  const next = retire(found.rec, actor, reason); saveLifecycle(next); formRepository.setStatus(formId, "Archived"); return next
}
export function unretireForm(formId: string, actor: Actor, reason?: string): FormLifecycle {
  const found = current(formId, actor); if (!found) throw new Error("form_not_found")
  const next = unretire(found.rec, actor, reason); saveLifecycle(next); formRepository.setStatus(formId, UNRETIRE_TARGET === "draft" ? "Draft" : "Published"); return next
}

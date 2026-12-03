import type { AuthorizeOutcome } from "./api.ts"

/** One permission checked on the user's sites. Pure: no network. */
export type SiteScope =
  | { kind: "all"; total: number }
  | { kind: "some"; allowed: string[]; denied: string[]; failed: string[] }
  | { kind: "none"; total: number }
  | { kind: "error"; total: number }
  | { kind: "needsSite" }

/**
 * siteOutcomes: answer per siteId, from calls that carried that siteId.
 * siteless: the answer of the one call without a site, used only when the user has no listed sites.
 * Rules: "denied" only from an answer allowed:false. A failed call is never counted as denied.
 * A siteless allowed:false does not say anything about a site, so it is "needsSite", not "none".
 */
export function summarizeScope(siteOutcomes: Record<string, AuthorizeOutcome> | null, siteless?: AuthorizeOutcome): SiteScope {
  if (!siteOutcomes || Object.keys(siteOutcomes).length === 0) {
    if (siteless && siteless.state === "allowed") return { kind: "all", total: 0 }
    if (siteless && siteless.state === "error") return { kind: "error", total: 0 }
    return { kind: "needsSite" }
  }
  const ids = Object.keys(siteOutcomes)
  const allowed = ids.filter((i) => siteOutcomes[i].state === "allowed")
  const denied = ids.filter((i) => siteOutcomes[i].state === "denied")
  const failed = ids.filter((i) => siteOutcomes[i].state === "error")
  if (allowed.length === ids.length) return { kind: "all", total: ids.length }
  if (allowed.length === 0 && failed.length === ids.length) return { kind: "error", total: ids.length }
  if (allowed.length === 0 && failed.length === 0) return { kind: "none", total: ids.length }
  return { kind: "some", allowed, denied, failed }
}

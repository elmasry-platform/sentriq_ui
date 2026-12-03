"use client"

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { AlertCircle, CheckCircle2, XCircle } from "lucide-react"
import { assignedOnlyState, authorizeOutcome, getCapabilities, loadSiteNames, type AssignedOnlyState, type AuthorizeOutcome, type CapabilitiesProfile } from "@/lib/portal/api"
import { useFriendlyError, useT, type CopyKey } from "@/lib/portal/i18n"
import { summarizeScope } from "@/lib/portal/site-scope"
import { PortalError, PortalLoading } from "./states"
import { LoadingState } from "@/components/sentriq/states"

const LEVEL_KEY: Record<string, CopyKey> = {
  company_superadmin: "role.superadmin",
  company_admin: "role.admin",
  employee: "role.employee",
}

const PROBE_PERMISSIONS: { key: string; action: string; labelKey: CopyKey }[] = [
  { key: "hse.dashboard.read", action: "read", labelKey: "probe.hse.dashboard.read" },
  { key: "hse.inspections.read", action: "read", labelKey: "probe.hse.inspections.read" },
  { key: "hse.inspections.create", action: "write", labelKey: "probe.hse.inspections.create" },
  { key: "hse.inspections.review", action: "write", labelKey: "probe.hse.inspections.review" },
  { key: "hse.actions.read", action: "read", labelKey: "probe.hse.actions.read" },
  { key: "hse.actions.manage", action: "write", labelKey: "probe.hse.actions.manage" },
  { key: "hse.forms.read", action: "read", labelKey: "probe.hse.forms.read" },
  { key: "hse.forms.manage", action: "write", labelKey: "probe.hse.forms.manage" },
  { key: "hse.evidence.upload", action: "write", labelKey: "probe.hse.evidence.upload" },
  { key: "hse.reports.read", action: "read", labelKey: "probe.hse.reports.read" },
  { key: "core.structure.manage", action: "write", labelKey: "probe.core.structure.manage" },
]

type CapsCtx = { caps: CapabilitiesProfile | null; error: string | null; retry: () => void }
const CapsContext = createContext<CapsCtx | null>(null)
function useCaps(): CapsCtx {
  const c = useContext(CapsContext)
  if (!c) throw new Error("CapabilitiesProvider is missing")
  return c
}

/** One GET /v1/me/capabilities per screen. The summary cards and the permission table both read this answer. */
export function CapabilitiesProvider({ accessToken, tenantId, children }: { accessToken: string; tenantId: string; children: ReactNode }) {
  const fe = useFriendlyError()
  const [caps, setCaps] = useState<CapabilitiesProfile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let active = true
    setError(null)
    getCapabilities(accessToken, tenantId)
      .then((c) => { if (active) setCaps(c) })
      .catch((e) => { if (active) setError(fe(e)) })
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, tenantId, tick])
  return <CapsContext.Provider value={{ caps, error, retry: () => setTick((v) => v + 1) }}>{children}</CapsContext.Provider>
}

export function CapabilitiesCard(_props: { accessToken?: string; tenantId?: string } = {}) {
  const t = useT()
  const { caps, error, retry } = useCaps()
  if (error) return <PortalError message={error} onRetry={retry} />
  if (!caps) return <PortalLoading label={t("caps.loading")} />
  if (!caps.membership) return null

  return (
    <div className="platform-metric-grid">
      <div className="metric-card platform-metric">
        <p className="platform-metric-label">{t("caps.membership")}</p>
        <strong>{LEVEL_KEY[caps.membership.level] ? t(LEVEL_KEY[caps.membership.level]) : caps.membership.level}</strong>
        <span className="platform-muted platform-capitalize">{["active", "suspended", "invited", "ended"].includes(caps.membership.status) ? t(`status.${caps.membership.status}` as CopyKey) : caps.membership.status}</span>
      </div>
      <div className="metric-card platform-metric">
        <p className="platform-metric-label">{t("caps.sites")}</p>
        <strong>{caps.membership.siteIds.length === 0 ? t("caps.allSites") : t("caps.siteCount", { count: caps.membership.siteIds.length })}</strong>
      </div>
      <div className="metric-card platform-metric">
        <p className="platform-metric-label">{t("caps.entitlements")}</p>
        <strong>{caps.entitlements ? t("caps.activeCount", { count: caps.entitlements.filter((e) => e.entitled).length }) : t("caps.na")}</strong>
      </div>
    </div>
  )
}

type RowResult = { siteless?: AuthorizeOutcome; bySite: Record<string, AuthorizeOutcome> }
const shortId = (id: string) => id.slice(0, 8)
const siteLabel = (names: Record<string, string>, id: string) => names[id] ?? shortId(id)

export function PermissionMatrix({ accessToken, tenantId }: { accessToken: string; tenantId: string }) {
  const t = useT()
  const { caps, error: capsError, retry: capsRetry } = useCaps()
  const fe = useFriendlyError()
  const [results, setResults] = useState<Record<string, RowResult> | null>(null)
  const [siteIds, setSiteIds] = useState<string[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [assigned, setAssigned] = useState<AssignedOnlyState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloading, setReloading] = useState(false)
  const [tick, setTick] = useState(0)
  const summaryRef = useRef<HTMLElement>(null)

  useEffect(() => {
    let active = true
    setNames({})
    // The sites come from the user's own capabilities answer (membership.siteIds), read once by the provider. No other source, no new endpoint.
    if (!caps) return
    const sites = caps.membership?.siteIds ?? []
    // Names: one non-blocking read limited to the listed site ids (not per site). Only when sites are listed. The permission rows never wait for it.
    if (sites.length > 0) loadSiteNames(accessToken, tenantId, sites).then((n) => { if (active) setNames(n) })
    // With listed sites every check carries a siteId and there is no siteless call. With none listed, one siteless call per permission (as before).
    Promise.all(PROBE_PERMISSIONS.map(async (p) => {
      if (sites.length === 0) return { id: `${p.key}:${p.action}`, row: { bySite: {}, siteless: await authorizeOutcome(accessToken, tenantId, p.key, p.action) } as RowResult }
      const per = await Promise.all(sites.map(async (sid) => [sid, await authorizeOutcome(accessToken, tenantId, p.key, p.action, sid)] as const))
      return { id: `${p.key}:${p.action}`, row: { bySite: Object.fromEntries(per) } as RowResult }
    }))
      .then((entries) => {
        if (!active) return
        setSiteIds(sites)
        setResults(Object.fromEntries(entries.map((e) => [e.id, e.row])))
        setReloading(false)
      })
      .catch((e) => { if (active) { setError(fe(e)); setReloading(false) } })
    // Separate, non-blocking read of the real assigned-only signal. It never changes the permission rows.
    assignedOnlyState(accessToken, tenantId).then((a) => { if (active) setAssigned(a) })
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, tenantId, tick, caps])

  // The panel stays mounted while a retry runs, so keyboard focus is moved to its heading and is not lost.
  const retry = () => { setReloading(true); setAssigned(null); summaryRef.current?.focus(); setTick((v) => v + 1) }

  if (error) return <PortalError message={error} onRetry={() => { setError(null); setResults(null); setTick((v) => v + 1) }} />
  if (!results && capsError) return <PortalError message={capsError} onRetry={capsRetry} />
  if (!results) return <LoadingState label={t("caps.checking")} />

  const scopes = PROBE_PERMISSIONS.map((p) => { const r = results[`${p.key}:${p.action}`]; return summarizeScope(r ? r.bySite : null, r?.siteless) })
  const failed = scopes.filter((s) => s.kind === "error" || (s.kind === "some" && s.failed.length > 0)).length
  const anyDenied = scopes.some((s) => s.kind === "none" || s.kind === "needsSite" || (s.kind === "some" && s.denied.length > 0))
  // Show assigned-only only when the database says so, no check failed, and company-wide access is actually missing.
  const assignedOnly = assigned === "yes" && failed === 0 && anyDenied
  const assignedUnknown = assigned === "unknown" && failed === 0 && anyDenied
  const withSites = siteIds.length > 0
  return (
    <details className="panel platform-panel platform-fold" open aria-busy={reloading}>
      <summary ref={summaryRef} tabIndex={-1}>{t("caps.matrix.title")}</summary>
      <p className="platform-muted" style={{ margin: "8px 12px", fontSize: 13 }}>{withSites ? t("caps.matrix.scopeNoteSites", { count: siteIds.length }) : t("caps.matrix.scopeNote")}</p>
      {assignedOnly && (
        <div role="status" className="caps-assigned" style={{ margin: 12, padding: "9px 12px", border: "1px solid var(--border)", borderRadius: 4, background: "#EAF0EC", fontSize: 13 }}>
          <strong>{t("caps.assignedOnly.title")}</strong>
          <p style={{ margin: "4px 0 0" }}>{t("caps.assignedOnly.body")}</p>
        </div>
      )}
      {assignedUnknown && <p role="status" className="platform-muted" style={{ margin: "8px 12px", fontSize: 13 }}>{t("caps.assignedOnly.unknown")}</p>}
      {reloading && <p role="status" className="platform-muted" style={{ margin: 12, fontSize: 13 }}>{t("caps.checking")}</p>}
      {failed > 0 && !reloading && (
        <div role="alert" className="caps-notice" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, margin: 12, padding: "9px 12px", border: "1px solid var(--danger)", borderRadius: 4, background: "#F6E4E1", color: "#8A2F29", fontSize: 13 }}>
          <span>{t("caps.matrix.someFailed", { count: failed })}</span>
          <button type="button" className="button-outline" onClick={retry}>{t("generic.retry")}</button>
        </div>
      )}
      <table className="data-table matrix-table">
        <tbody>
          {PROBE_PERMISSIONS.map((p, i) => {
            const sc = scopes[i]
            return (
              <tr key={p.key + p.action}>
                <td>{t(p.labelKey)}</td>
                <td>
                  {sc.kind === "all"
                    ? <span className="ux-badge ux-badge-approved"><CheckCircle2 size={13} /> {sc.total > 0 ? t("caps.allowedAllSites", { count: sc.total }) : t("caps.allowed")}</span>
                    : sc.kind === "none"
                      ? <span className="ux-badge ux-badge-returned"><XCircle size={13} /> {t("caps.deniedAllSites", { count: sc.total })}</span>
                      : sc.kind === "needsSite"
                        ? <span className="ux-badge"><AlertCircle size={13} /> {t("caps.needsSite")}</span>
                        : sc.kind === "some"
                          ? (
                            <div data-testid="scope-some">
                              <span className="ux-badge ux-badge-approved"><CheckCircle2 size={13} /> {t("caps.allowedSomeSites", { count: sc.allowed.length, total: siteIds.length })}</span>
                              <p className="platform-muted" style={{ margin: "4px 0 0", fontSize: 12 }}>
                                {sc.allowed.length > 0 && <span>{t("caps.sitesAllowed")}: {sc.allowed.map((id) => siteLabel(names, id)).join(", ")}. </span>}
                                {sc.denied.length > 0 && <span>{t("caps.sitesDenied")}: {sc.denied.map((id) => siteLabel(names, id)).join(", ")}. </span>}
                                {sc.failed.length > 0 && <span>{t("caps.sitesFailed")}: {sc.failed.map((id) => siteLabel(names, id)).join(", ")}.</span>}
                              </p>
                            </div>
                          )
                          : <span className="ux-badge"><AlertCircle size={13} /> {t("caps.couldNotCheck")}</span>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </details>
  )
}

/** The signed-in person's own access, folded: it is not the company directory. */
export function OwnAccessSection({ accessToken, tenantId }: { accessToken: string; tenantId: string }) {
  const t = useT()
  return (
    <details className="panel platform-panel more-options" data-testid="own-access">
      <summary>{t("people.ownAccess")}</summary>
      <div className="platform-stack">
        <CapabilitiesProvider accessToken={accessToken} tenantId={tenantId}>
          <CapabilitiesCard />
          <PermissionMatrix accessToken={accessToken} tenantId={tenantId} />
        </CapabilitiesProvider>
      </div>
    </details>
  )
}

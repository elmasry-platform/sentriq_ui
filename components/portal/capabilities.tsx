"use client"

import { useEffect, useRef, useState } from "react"
import { AlertCircle, CheckCircle2, XCircle } from "lucide-react"
import { assignedOnlyState, authorizeOutcome, getCapabilities, type AssignedOnlyState, type AuthorizeOutcome, type CapabilitiesProfile } from "@/lib/portal/api"
import { useFriendlyError, useT, type CopyKey } from "@/lib/portal/i18n"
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

export function CapabilitiesCard({ accessToken, tenantId }: { accessToken: string; tenantId: string }) {
  const t = useT()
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

  if (error) return <PortalError message={error} onRetry={() => setTick((v) => v + 1)} />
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

export function PermissionMatrix({ accessToken, tenantId }: { accessToken: string; tenantId: string }) {
  const t = useT()
  const fe = useFriendlyError()
  const [results, setResults] = useState<Record<string, AuthorizeOutcome> | null>(null)
  const [assigned, setAssigned] = useState<AssignedOnlyState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloading, setReloading] = useState(false)
  const [tick, setTick] = useState(0)
  const summaryRef = useRef<HTMLElement>(null)

  useEffect(() => {
    let active = true
    Promise.all(PROBE_PERMISSIONS.map(async (p) => ({ id: `${p.key}:${p.action}`, outcome: await authorizeOutcome(accessToken, tenantId, p.key, p.action) })))
      .then((entries) => {
        if (!active) return
        setResults(Object.fromEntries(entries.map((e) => [e.id, e.outcome])))
        setReloading(false)
      })
      .catch((e) => { if (active) { setError(fe(e)); setReloading(false) } })
    // Separate, non-blocking read of the real assigned-only signal. It never changes the permission rows.
    assignedOnlyState(accessToken, tenantId).then((a) => { if (active) setAssigned(a) })
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, tenantId, tick])

  // The panel stays mounted while a retry runs, so keyboard focus is moved to its heading and is not lost.
  const retry = () => { setReloading(true); setAssigned(null); summaryRef.current?.focus(); setTick((v) => v + 1) }

  if (error) return <PortalError message={error} onRetry={() => { setError(null); setResults(null); setTick((v) => v + 1) }} />
  if (!results) return <LoadingState label={t("caps.checking")} />

  const states = PROBE_PERMISSIONS.map((p) => results[`${p.key}:${p.action}`]?.state ?? "error")
  const failed = states.filter((s) => s !== "allowed" && s !== "denied").length
  const anyDenied = states.includes("denied")
  // Show assigned-only only when the database says so, no check failed, and company-wide access is actually missing.
  const assignedOnly = assigned === "yes" && failed === 0 && anyDenied
  const assignedUnknown = assigned === "unknown" && failed === 0 && anyDenied
  return (
    <details className="panel platform-panel platform-fold" open aria-busy={reloading}>
      <summary ref={summaryRef} tabIndex={-1}>{t("caps.matrix.title")}</summary>
      <p className="platform-muted" style={{ margin: "8px 12px", fontSize: 13 }}>{t("caps.matrix.scopeNote")}</p>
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
            const o = states[i]
            return (
              <tr key={p.key + p.action}>
                <td>{t(p.labelKey)}</td>
                <td>
                  {o === "allowed"
                    ? <span className="ux-badge ux-badge-approved"><CheckCircle2 size={13} /> {t("caps.allowed")}</span>
                    : o === "denied"
                      ? <span className={assignedOnly ? "ux-badge" : "ux-badge ux-badge-returned"}><XCircle size={13} /> {assignedOnly ? t("caps.assignedOnly.badge") : t("caps.denied")}</span>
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
        <CapabilitiesCard accessToken={accessToken} tenantId={tenantId} />
        <PermissionMatrix accessToken={accessToken} tenantId={tenantId} />
      </div>
    </details>
  )
}

"use client"

import { appSession } from "@/lib/storage-ns"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { RouteBaseContext } from "@/components/sentriq/app-link"
import { MyWork } from "@/components/sentriq/my-work"
import { FormsLibrary } from "@/components/sentriq/forms-library"
import { Inspections } from "@/components/sentriq/inspections"
import { Actions } from "@/components/sentriq/actions"
import { demoRoles, mockSentriqDashboardService, type DemoRole } from "@/lib/sentriq/dashboard-service"
import { canReviewAnyStage } from "@/lib/sentriq/demo-permissions"
import { normalizeDetailRoute } from "@/lib/sentriq/routes"
import { applyLanguage, storedLanguage, type SiteLanguage } from "@/lib/sentriq/language"

const DEMO_ROLE_VALUES: DemoRole[] = ["inspector", "reviewer_1", "reviewer_2", "final_reviewer", "company_admin", "form_designer"]
const NAV = [
  { href: "/demo/my-work", en: "My Work", ar: "مساحة عملي" },
  { href: "/demo/inspections", en: "Inspections", ar: "التفتيشات" },
  { href: "/demo/reviews", en: "Reviews", ar: "المراجعات", needsReview: true },
  { href: "/demo/forms", en: "Forms library", ar: "مكتبة النماذج" },
  { href: "/demo/actions", en: "Corrective actions", ar: "الإجراءات التصحيحية" },
] as const

/** The /demo shell. Own small shell, NOT the /app shell. Reuses the Forms & Inspections screens with route base "/demo". Sample data only, no sign-in, no link into /app. */
export function DemoShell({ route: demoRoute }: { route: string }) {
  const search = useSearchParams().toString()
  const route = normalizeDetailRoute("/app" + demoRoute.slice("/demo".length), search ? `?${search}` : "")
  const [language, setLanguage] = useState<SiteLanguage>("en")
  const [role, setRole] = useState<DemoRole>("inspector")
  useEffect(() => {
    setLanguage(storedLanguage())
    const saved = appSession()?.getItem("sentriq-demo-role") ?? null
    if (saved && demoRoles.some((r) => r.value === saved)) setRole(saved as DemoRole)
  }, [])
  const rtl = language === "ar"
  const data = useMemo(() => mockSentriqDashboardService.getDashboard("ws_northstar"), [])
  const roles = demoRoles.filter((r) => DEMO_ROLE_VALUES.includes(r.value))
  const t = rtl ? { role: "الدور", lang: "English", home: "صفحة العرض التجريبي", nav: "التنقل" } : { role: "Role", lang: "العربية", home: "Demo home", nav: "Navigation" }
  const active = (href: string) => demoRoute === href || demoRoute.startsWith(href + "/")
  return <RouteBaseContext.Provider value="/demo">
    <div className="demo-shell" dir={rtl ? "rtl" : "ltr"}>
      <header className="demo-shell-top">
        <Link className="public-brand" href="/demo"><span className="public-mark">S</span><span>SENTRIQ<span className="brand-period">.</span></span></Link>
        <div className="demo-shell-tools">
          <label>{t.role}<select value={role} onChange={(e) => { const next = e.target.value as DemoRole; setRole(next); appSession()?.setItem("sentriq-demo-role", next) }}>{roles.map((r) => <option key={r.value} value={r.value}>{rtl ? r.ar : r.en}</option>)}</select></label>
          <button type="button" onClick={() => { const next = rtl ? "en" : "ar"; setLanguage(next); applyLanguage(next) }}>{t.lang}</button>
        </div>
      </header>
      <nav className="demo-shell-nav" aria-label={t.nav}>{NAV.filter((item) => !("needsReview" in item) || canReviewAnyStage(role)).map((item) => <Link key={item.href} href={item.href} aria-current={active(item.href) ? "page" : undefined} className={active(item.href) ? "active" : ""}>{rtl ? item.ar : item.en}</Link>)}</nav>
      <main className="demo-shell-main">
        {route === "/app/my-work" ? <MyWork data={data} role={role} language={language} />
          : route === "/app/forms" ? <FormsLibrary language={language} />
          : route.startsWith("/app/inspections") || route.startsWith("/app/reviews") ? <Inspections route={route} language={language} workspaceId="ws_northstar" role={role} />
          : <Actions route={route} language={language} workspaceId="ws_northstar" role={role} />}
      </main>
    </div>
  </RouteBaseContext.Provider>
}

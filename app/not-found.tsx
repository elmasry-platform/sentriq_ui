"use client"

import { useEffect, useState } from "react"
import { legacyDetailTarget } from "@/lib/sentriq/routes"

/** Static export: an unknown path is served this page (Cloudflare Pages serves 404.html). An old detail link is sent to the fixed shell page; anything else shows "not found". */
export default function NotFound() {
  const [redirecting, setRedirecting] = useState(false)
  const [ar, setAr] = useState(false)
  useEffect(() => {
    try { setAr((window.localStorage.getItem("sentriq-demo-language") ?? window.sessionStorage.getItem("sentriq-demo-language")) === "ar") } catch { /* no storage: English */ }
    const target = legacyDetailTarget(window.location.pathname)
    if (target) { setRedirecting(true); window.location.replace(target) }
  }, [])
  if (redirecting) return <main style={{ padding: 24, fontFamily: "system-ui, sans-serif" }} role="status">Opening…</main>
  return <main dir={ar ? "rtl" : "ltr"} lang={ar ? "ar" : "en"} style={{ padding: 24, fontFamily: "system-ui, sans-serif" }}><h1 style={{ fontSize: 20 }}>{ar ? "الصفحة غير موجودة" : "Page not found"}</h1><p><a href="/app/inspections">{ar ? "العودة إلى التفتيشات" : "Back to inspections"}</a></p></main>
}

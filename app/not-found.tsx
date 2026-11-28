"use client"

import { useEffect, useState } from "react"
import { legacyDetailTarget } from "@/lib/sentriq/routes"

/** Static export: an unknown path is served this page (Cloudflare Pages serves 404.html). An old detail link is sent to the fixed shell page; anything else shows "not found". */
export default function NotFound() {
  const [redirecting, setRedirecting] = useState(false)
  useEffect(() => {
    const target = legacyDetailTarget(window.location.pathname)
    if (target) { setRedirecting(true); window.location.replace(target) }
  }, [])
  if (redirecting) return <main style={{ padding: 24, fontFamily: "system-ui, sans-serif" }} role="status">Opening…</main>
  return <main style={{ padding: 24, fontFamily: "system-ui, sans-serif" }}><h1 style={{ fontSize: 20 }}>Page not found</h1><p><a href="/app/inspections">Back to inspections</a></p></main>
}

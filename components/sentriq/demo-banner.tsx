"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { APP_SAMPLE_BANNER, DEMO_BANNER } from "@/lib/sentriq/demo-entry"
import { storedLanguage, type SiteLanguage } from "@/lib/sentriq/language"

/** On every /demo page (from the /demo layout). Not dismissible. Links to sign in. */
export function DemoBanner({ variant = "demo" }: { variant?: "demo" | "app" } = {}) {
  const [language, setLanguage] = useState<SiteLanguage>("en")
  useEffect(() => { setLanguage(storedLanguage()); const on = () => setLanguage(storedLanguage()); window.addEventListener("storage", on); window.addEventListener("sentriq-language", on); return () => { window.removeEventListener("storage", on); window.removeEventListener("sentriq-language", on) } }, [])
  return <div className="demo-banner" role="status" data-testid={variant === "app" ? "app-sample-banner" : "demo-banner"} dir={language === "ar" ? "rtl" : "ltr"}>{(variant === "app" ? APP_SAMPLE_BANNER : DEMO_BANNER)[language]} · <Link href={variant === "app" ? "/portal/forms" : "/portal/login"}>{language === "ar" ? "تسجيل الدخول" : "Sign in"}</Link></div>
}

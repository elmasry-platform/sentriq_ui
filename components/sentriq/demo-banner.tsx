"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { DEMO_BANNER } from "@/lib/sentriq/demo-entry"
import { storedLanguage, type SiteLanguage } from "@/lib/sentriq/language"

/** On every /demo page (from the /demo layout). Not dismissible. Links to sign in. */
export function DemoBanner() {
  const [language, setLanguage] = useState<SiteLanguage>("en")
  useEffect(() => { setLanguage(storedLanguage()); const on = () => setLanguage(storedLanguage()); window.addEventListener("storage", on); window.addEventListener("sentriq-language", on); return () => { window.removeEventListener("storage", on); window.removeEventListener("sentriq-language", on) } }, [])
  return <div className="demo-banner" role="status" data-testid="demo-banner" dir={language === "ar" ? "rtl" : "ltr"}>{DEMO_BANNER[language]} · <Link href="/portal/login">{language === "ar" ? "تسجيل الدخول" : "Sign in"}</Link></div>
}

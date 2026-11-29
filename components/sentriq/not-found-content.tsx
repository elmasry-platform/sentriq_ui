"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { applyLanguage, pickLanguage, saveLanguage, type Lang } from "@/lib/sentriq/language-key"
import { notFoundText } from "@/lib/sentriq/public-pages-text"

export function NotFoundContent() {
  const [language, setLanguage] = useState<Lang>("en")
  useEffect(() => { setLanguage(pickLanguage(window.localStorage)) }, [])
  const change = (next: Lang) => { setLanguage(next); saveLanguage(window.localStorage, next); applyLanguage(document.documentElement, next) }
  const t = notFoundText[language], rtl = language === "ar"
  const back = () => { if (window.history.length > 1) window.history.back(); else window.location.href = "/" }
  return <main className="login-page" dir={rtl ? "rtl" : "ltr"} lang={language}>
    <header className="login-header"><Link className="public-brand" href="/"><span className="public-mark">S</span><span>SENTRIQ<span className="brand-period">.</span></span></Link><div className="public-actions"><button type="button" className="language-switch" onClick={() => change(rtl ? "en" : "ar")} aria-label={t.switchLabel}>{t.switchText}</button></div></header>
    <section className="login-content" style={{ gridTemplateColumns: "1fr", maxWidth: 560 }}><div className="login-panel"><p className="public-eyebrow">404</p><h1 style={{ fontSize: "clamp(28px,6vw,40px)", margin: "10px 0" }}>{t.title}</h1><p className="login-description">{t.text}</p><button type="button" className="public-enter login-demo-button" onClick={back}>{t.back}</button><div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 12 }}><Link className="login-modules" href="/">{t.home}</Link><Link className="login-modules" href="/app/dashboard">{t.workspace}</Link></div></div></section>
  </main>
}

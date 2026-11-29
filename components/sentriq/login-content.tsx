"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { ArrowLeft, ArrowRight, ArrowUpRight, ShieldCheck } from "lucide-react"
import { applyLanguage, pickLanguage, saveLanguage, type Lang } from "@/lib/sentriq/language-key"
import { loginText } from "@/lib/sentriq/public-pages-text"

export function LoginContent() {
  const [language, setLanguage] = useState<Lang>("en")
  useEffect(() => { setLanguage(pickLanguage(window.localStorage)) }, [])
  const change = (next: Lang) => { setLanguage(next); saveLanguage(window.localStorage, next); applyLanguage(document.documentElement, next) }
  const t = loginText[language], rtl = language === "ar", Back = rtl ? ArrowRight : ArrowLeft
  return <main className="login-page" dir={rtl ? "rtl" : "ltr"} lang={language}>
    <header className="login-header"><Link className="public-brand" href="/"><span className="public-mark">S</span><span>SENTRIQ<span className="brand-period">.</span></span></Link><div className="public-actions"><button type="button" className="language-switch" onClick={() => change(rtl ? "en" : "ar")} aria-label={t.switchLabel}>{t.switchText}</button><Link className="login-back" href="/"><Back size={15} aria-hidden="true" />{t.back}</Link></div></header>
    <section className="login-content"><div className="login-aside"><p className="public-eyebrow"><span />{t.eyebrow}</p><h1>{t.h1}</h1><p>{t.lead}</p><div className="login-aside-foot"><ShieldCheck size={17} aria-hidden="true" /><span>{t.foot}</span></div></div><div className="login-panel"><p className="public-eyebrow">{t.access}</p><h2>{t.welcome}</h2><p className="login-description">{t.desc}</p><Link className="public-enter login-demo-button" href="/app/dashboard">{t.signIn} <ArrowUpRight size={16} aria-hidden="true" /></Link><div className="demo-notice"><span className="demo-label">{t.previewLabel}</span><strong>{t.previewTitle}</strong><p>{t.previewText}</p></div></div></section>
    <footer className="login-footer"><span>{t.copyright}</span><span>{t.tagline}</span></footer>
  </main>
}

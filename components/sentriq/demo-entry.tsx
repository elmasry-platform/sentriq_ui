"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { ArrowUpRight, RotateCcw } from "lucide-react"
import { DEMO_ENTRY_ROLES, DEMO_BANNER, demoEntryPath, resetDemoStorage } from "@/lib/sentriq/demo-entry"

/** /demo: no sign-in, sample data only, this page makes no network request. Mock only. */
export function DemoEntry() {
  const [language, setLanguage] = useState<"en" | "ar">("en")
  const [role, setRole] = useState(DEMO_ENTRY_ROLES[0].value)
  const [done, setDone] = useState(false)
  const rtl = language === "ar"
  useEffect(() => {
    const saved = window.localStorage.getItem("sentriq-demo-language")
    if (saved === "en" || saved === "ar") setLanguage(saved)
  }, [])
  useEffect(() => { document.documentElement.lang = language; document.documentElement.dir = rtl ? "rtl" : "ltr" }, [language, rtl])
  const t = rtl
    ? { title: "جرّب SENTRIQ", lead: "بيانات تجريبية فقط. لا يلزم تسجيل الدخول. أي تعديل يبقى على هذا الجهاز.", roleLabel: "ادخل بصفة", open: "افتح العرض التجريبي", reset: "إعادة ضبط بيانات العرض", resetDone: "تمت إعادة الضبط.", signIn: "تسجيل الدخول", lang: "English", back: "الرئيسية" }
    : { title: "Try SENTRIQ", lead: "Sample data only. No sign-in. Anything you change stays on this device.", roleLabel: "Enter as", open: "Open the demo", reset: "Reset demo data", resetDone: "Reset done.", signIn: "Sign in", lang: "العربية", back: "Home" }
  const open = () => { window.localStorage.setItem("sentriq-demo-language", language); window.sessionStorage.setItem("sentriq-demo-language", language); window.sessionStorage.setItem("sentriq-demo-role", role) }
  return <main className="login-page" dir={rtl ? "rtl" : "ltr"}>
    <div className="demo-banner" role="status" data-testid="demo-banner">{DEMO_BANNER[language]} · <Link href="/portal/login">{t.signIn}</Link></div>
    <header className="login-header"><Link className="public-brand" href="/"><span className="public-mark">S</span><span>SENTRIQ<span className="brand-period">.</span></span></Link><button type="button" className="login-back" onClick={() => { const next = language === "en" ? "ar" : "en"; setLanguage(next); window.localStorage.setItem("sentriq-demo-language", next) }}>{t.lang}</button></header>
    <section className="login-content"><div className="login-panel"><h1>{t.title}</h1><p className="login-description">{t.lead}</p>
      <label className="demo-field"><span>{t.roleLabel}</span><select value={role} onChange={(event) => setRole(event.target.value as typeof role)}>{DEMO_ENTRY_ROLES.map((item) => <option key={item.value} value={item.value}>{item[language]}</option>)}</select></label>
      <Link className="public-enter login-demo-button" href={demoEntryPath(role)} onClick={open}>{t.open} <ArrowUpRight size={16} /></Link>
      <button type="button" className="login-modules demo-reset" onClick={() => { resetDemoStorage(window.localStorage, window.sessionStorage); setDone(true) }}><RotateCcw size={14} /> {t.reset}</button>
      {done && <p role="status">{t.resetDone}</p>}
    </div></section>
  </main>
}

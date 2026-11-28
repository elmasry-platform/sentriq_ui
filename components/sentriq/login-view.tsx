"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { ArrowLeft, ArrowUpRight, ShieldCheck } from "lucide-react"
import { applyLanguage, storedLanguage, type SiteLanguage } from "@/lib/sentriq/language"

/** Arabic is a machine draft for native review. */
const text = {
  en: { back: "Back to SENTRIQ", eyebrow: "SECURE WORKSPACE ENTRY", h1: "Good operations start with a clear view.", lead: "Bring inspections, risks, and follow-through into one connected QHSE workspace.", foot: "Designed for enterprise QHSE operations", access: "WORKSPACE ACCESS", welcome: "Welcome to SENTRIQ", desc: "Sign in to your live workspace, or enter the workspace preview to explore the interface.", signIn: "Sign in to your workspace", preview: "PREVIEW ACCESS", previewTitle: "Workspace preview", previewText: "This path does not verify identity or enforce user permissions. No password is requested or stored.", enter: "Enter workspace preview", modules: "View the module directory", demo: "Open the sample-data demo", copy: "© 2026 SENTRIQ", tag: "FIELD INTELLIGENCE — OPERATIONAL PRECISION", lang: "عربي" },
  ar: { back: "العودة إلى SENTRIQ", eyebrow: "دخول آمن إلى مساحة العمل", h1: "العمليات الجيدة تبدأ برؤية واضحة.", lead: "اجمع التفتيشات والمخاطر والمتابعة في مساحة عمل واحدة متصلة للجودة والصحة والسلامة والبيئة.", foot: "مصمم لعمليات الجودة والصحة والسلامة في المؤسسات", access: "الدخول إلى مساحة العمل", welcome: "مرحبًا بك في SENTRIQ", desc: "سجّل الدخول إلى مساحة عملك، أو ادخل إلى المعاينة لاستكشاف الواجهة.", signIn: "تسجيل الدخول إلى مساحة عملك", preview: "دخول المعاينة", previewTitle: "معاينة مساحة العمل", previewText: "هذا المسار لا يتحقق من الهوية ولا يطبّق صلاحيات المستخدم. لا تُطلب كلمة مرور ولا تُحفظ.", enter: "ادخل إلى معاينة مساحة العمل", modules: "عرض دليل الوحدات", demo: "افتح العرض التجريبي ببيانات تجريبية", copy: "© 2026 SENTRIQ", tag: "ذكاء ميداني — دقة تشغيلية", lang: "English" },
} as const

export function LoginView() {
  const [language, setLanguage] = useState<SiteLanguage>("en")
  useEffect(() => { setLanguage(storedLanguage()) }, [])
  const t = text[language], rtl = language === "ar"
  return <main className="login-page" dir={rtl ? "rtl" : "ltr"}>
    <header className="login-header"><Link className="public-brand" href="/"><span className="public-mark">S</span><span>SENTRIQ<span className="brand-period">.</span></span></Link><span style={{ display: "flex", gap: 16, alignItems: "center" }}><button type="button" className="login-back" onClick={() => { const next = rtl ? "en" : "ar"; setLanguage(next); applyLanguage(next) }}>{t.lang}</button><Link className="login-back" href="/"><ArrowLeft size={15} style={rtl ? { transform: "scaleX(-1)" } : undefined} />{t.back}</Link></span></header>
    <section className="login-content"><div className="login-aside"><p className="public-eyebrow"><span />{t.eyebrow}</p><h1>{t.h1}</h1><p>{t.lead}</p><div className="login-aside-foot"><ShieldCheck size={17} /><span>{t.foot}</span></div></div><div className="login-panel"><p className="public-eyebrow">{t.access}</p><h2>{t.welcome}</h2><p className="login-description">{t.desc}</p><Link className="public-enter login-demo-button" href="/portal/login">{t.signIn} <ArrowUpRight size={16} /></Link><div className="demo-notice"><span className="demo-label">{t.preview}</span><strong>{t.previewTitle}</strong><p>{t.previewText}</p></div><Link className="login-modules" href="/demo">{t.demo} <ArrowUpRight size={14} /></Link><Link className="login-modules" href="/app/dashboard">{t.enter} <ArrowUpRight size={14} /></Link><Link className="login-modules" href="/app/modules">{t.modules} <ArrowUpRight size={14} /></Link></div></section>
    <footer className="login-footer"><span>{t.copy}</span><span>{t.tag}</span></footer>
  </main>
}

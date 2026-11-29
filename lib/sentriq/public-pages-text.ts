import type { Lang } from "./language-key"

/** Text for /login and the 404 page. AR is a machine draft for a native reader. */
export const loginText: Record<Lang, Record<string, string>> = {
  en: {
    back: "Back to SENTRIQ", eyebrow: "SECURE WORKSPACE ENTRY", h1: "Good operations start with a clear view.", lead: "Bring inspections, risks, and follow-through into one connected QHSE workspace.", foot: "Designed for enterprise QHSE operations",
    access: "WORKSPACE ACCESS", welcome: "Welcome to SENTRIQ", desc: "Open the workspace preview to explore the interface.", signIn: "Sign in to your workspace",
    previewLabel: "PREVIEW ACCESS", previewTitle: "Workspace preview", previewText: "This path does not verify identity or enforce user permissions. No password is requested or stored.",
    copyright: "© 2026 SENTRIQ", tagline: "FIELD INTELLIGENCE — OPERATIONAL PRECISION", switchLabel: "التغيير إلى العربية", switchText: "عربي",
  },
  ar: {
    back: "العودة إلى SENTRIQ", eyebrow: "دخول آمن إلى مساحة العمل", h1: "العمليات الجيدة تبدأ برؤية واضحة.", lead: "اجمع التفتيشات والمخاطر والمتابعة في مساحة عمل QHSE واحدة مترابطة.", foot: "مصمم لعمليات QHSE في المؤسسات",
    access: "الدخول إلى مساحة العمل", welcome: "مرحبًا بك في SENTRIQ", desc: "افتح معاينة مساحة العمل لاستكشاف الواجهة.", signIn: "تسجيل الدخول إلى مساحة عملك",
    previewLabel: "دخول المعاينة", previewTitle: "معاينة مساحة العمل", previewText: "لا يتحقق هذا المسار من الهوية ولا يطبّق صلاحيات المستخدمين. لا تُطلب كلمة مرور ولا تُخزَّن.",
    copyright: "© 2026 SENTRIQ", tagline: "ذكاء ميداني — دقة تشغيلية", switchLabel: "Switch to English", switchText: "EN",
  },
}
export const notFoundText: Record<Lang, Record<string, string>> = {
  en: { title: "Page not found", text: "This page does not exist, or the link is out of date.", back: "Go back", home: "Go to the home page", workspace: "Open the workspace preview", switchLabel: "التغيير إلى العربية", switchText: "عربي" },
  ar: { title: "الصفحة غير موجودة", text: "هذه الصفحة غير موجودة، أو أن الرابط قديم.", back: "رجوع", home: "الصفحة الرئيسية", workspace: "فتح معاينة مساحة العمل", switchLabel: "Switch to English", switchText: "EN" },
}

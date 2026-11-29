import { resetDemoPrefix } from "../storage-ns.ts"
import type { DemoRole } from "./dashboard-service"

/** Banner on the /demo entry page (EN/AR). The AR text is a draft for native review. */
/** Banner on every /app page (QA finding: /app is sample data and open to anyone). Plain words, both languages. Machine AR draft. */
export const APP_SAMPLE_BANNER = { en: "Sample data only. Nothing here is saved to a server. Your real forms are after sign-in.", ar: "بيانات تجريبية فقط. لا يُحفظ شيء هنا على الخادم. نماذجك الحقيقية بعد تسجيل الدخول." } as const
export const DEMO_BANNER = { en: "Demo Mode - Sample Data", ar: "وضع العرض التجريبي - بيانات تجريبية" } as const

/** Roles offered on /demo, Forms & Inspections only. Where each one lands. */
export const DEMO_ENTRY_ROLES: { value: DemoRole; en: string; ar: string; path: string }[] = [
  { value: "inspector", en: "Inspector", ar: "مفتش", path: "/demo/my-work" },
  { value: "reviewer_1", en: "Reviewer", ar: "مراجع", path: "/demo/reviews" },
  { value: "company_admin", en: "Company Admin", ar: "مدير الشركة", path: "/demo/inspections" },
  { value: "form_designer", en: "Form Designer", ar: "مصمم النماذج", path: "/demo/forms" },
]
/** Demo routes (static export). Forms & Inspections only, plus corrective actions that inspections link to. */
export const DEMO_ROUTES = ["my-work", "forms", "inspections", "inspections/view", "inspections/run", "reviews", "reviews/view", "actions", "actions/view"].map((r) => r)
export const demoEntryPath = (role: string): string => DEMO_ENTRY_ROLES.find((item) => item.value === role)?.path ?? "/demo/inspections"

/** Reset: remove only keys with the demo prefix "sentriq-demo:". Real keys are never touched. No network. */
export function resetDemoStorage(local: Pick<Storage, "length" | "key" | "removeItem">, session: Pick<Storage, "length" | "key" | "removeItem">) { resetDemoPrefix(local, session) }

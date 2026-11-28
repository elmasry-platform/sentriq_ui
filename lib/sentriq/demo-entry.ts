import type { DemoRole } from "./dashboard-service"

/** Banner on the /demo entry page (EN/AR). The AR text is a draft for native review. */
export const DEMO_BANNER = { en: "Demo Mode - Sample Data", ar: "وضع العرض التجريبي - بيانات تجريبية" } as const

/** Roles offered on /demo, Forms & Inspections only. Where each one lands. */
export const DEMO_ENTRY_ROLES: { value: DemoRole; en: string; ar: string; path: string }[] = [
  { value: "inspector", en: "Inspector", ar: "مفتش", path: "/app/my-work" },
  { value: "reviewer_1", en: "Reviewer", ar: "مراجع", path: "/app/reviews" },
  { value: "company_admin", en: "Company Admin", ar: "مدير الشركة", path: "/app/inspections" },
  { value: "form_designer", en: "Form Designer", ar: "مصمم النماذج", path: "/app/forms" },
]
export const demoEntryPath = (role: string): string => DEMO_ENTRY_ROLES.find((item) => item.value === role)?.path ?? "/app/inspections"

/** Reset: remove only this demo's own local keys (prefix sentriq). Nothing else, no network. */
export function resetDemoStorage(local: Pick<Storage, "length" | "key" | "removeItem">, session: Pick<Storage, "length" | "key" | "removeItem">) {
  for (const store of [local, session]) {
    const keys: string[] = []
    for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && k.toLowerCase().startsWith("sentriq") && !/lang/i.test(k)) keys.push(k) }
    keys.forEach((k) => store.removeItem(k))
  }
}

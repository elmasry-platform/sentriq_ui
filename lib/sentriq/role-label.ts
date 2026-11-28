import { demoRoles } from "./dashboard-service.ts"
import { demoActor } from "./demo-permissions.ts"
/** Role name in the display language. Arabic is a machine draft. Unknown role: the English actor label. */
export const roleLabel = (role: string, language: "en" | "ar"): string => { const item = demoRoles.find((r) => r.value === role); return language === "ar" && item ? item.ar : demoActor(role).label }

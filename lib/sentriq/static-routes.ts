/** Pages under /app that the static export must build. Detail pages come from the sample data ids; admin pages from the admin menu. */
export const ADMIN_ROUTES = ["access", "companies", "company-audit", "entitlements", "grants", "invitations", "members", "modules", "operators", "org-units", "plans", "platform", "platform-audit", "roles", "sites", "subscriptions", "workspace"] as const

export function staticAppRoutes(topRoutes: string[], ids: { inspections: string[]; actions: string[]; members: string[] }): string[] {
  return [
    ...topRoutes,
    ...ids.inspections.flatMap((id) => [`inspections/${id}`, `inspections/${id}/run`, `reviews/${id}`]),
    ...ids.actions.map((id) => `actions/${id}`),
    ...ids.members.map((id) => `people/${id}`),
    ...ADMIN_ROUTES.map((r) => `admin/${r}`),
  ]
}

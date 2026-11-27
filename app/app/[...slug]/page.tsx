import { Suspense } from "react"
import type { Metadata } from "next"
import { AppShell } from "@/components/sentriq/app-shell"

const routeTitles: Record<string, string> = {
  dashboard: "Overview",
  "my-work": "My Work",
  modules: "Modules",
  reports: "Reports & Analytics",
  organization: "Organization & Sites",
  workspaces: "Workspaces",
  teams: "Users & Teams",
  forms: "Forms Library",
  inspections: "Inspection Management",
  incidents: "Incident Management",
  permits: "Permit to Work",
  risks: "Risk Assessments",
  compliance: "Audit & Compliance",
  actions: "Findings & Corrective Actions",
  evidence: "Documents & Evidence",
  people: "People & Workforce",
  assets: "Assets & Equipment",
  environment: "Environmental Records",
  audit: "Audit Trail",
  reviews: "Review Inbox",
  "follow-ups": "Follow-ups",
  // Fixed shell pages for detail screens (id in the query string, see lib/sentriq/routes.ts)
  "inspections/view": "Inspection", "inspections/run": "Inspection run", "reviews/view": "Review", "actions/view": "Corrective action",
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string[] }> }): Promise<Metadata> {
  const { slug } = await params
  const title = routeTitles[slug[0]] ?? slug.at(-1)?.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ") ?? "Workspace"
  return { title }
}

export function generateStaticParams() {
  return Object.keys(routeTitles).map((route) => ({ slug: route.split("/") }))
}

export default async function WorkspacePage({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params
  const route = `/app/${slug.join("/")}`
  return <Suspense fallback={<p role="status" className="inspection-empty">Loading… / جارٍ التحميل</p>}><AppShell route={route} /></Suspense> // useSearchParams needs a Suspense boundary on a static export
}

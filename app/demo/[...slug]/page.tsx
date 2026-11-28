import { Suspense } from "react"
import type { Metadata } from "next"
import { DemoShell } from "@/components/sentriq/demo-shell"
import { DEMO_ROUTES } from "@/lib/sentriq/demo-entry"

export const metadata: Metadata = { title: "Demo" }
export function generateStaticParams() { return DEMO_ROUTES.map((route) => ({ slug: route.split("/") })) }
export const dynamicParams = false

export default async function Page({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params
  return <Suspense fallback={null}><DemoShell route={"/demo/" + slug.join("/")} /></Suspense>
}

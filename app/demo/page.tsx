import type { Metadata } from "next"
import { DemoEntry } from "@/components/sentriq/demo-entry"

export const metadata: Metadata = { title: "Demo", description: "Open the SENTRIQ demo with sample data. No sign-in." }

export default function DemoPage() { return <DemoEntry /> }

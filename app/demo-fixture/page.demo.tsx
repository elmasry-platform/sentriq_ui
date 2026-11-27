// DEMO ONLY. This file is a route only when the build sets NEXT_PUBLIC_DEMO_FIXTURE=1 (next.config.mjs adds the "demo.tsx" page extension).
// With the flag off (default) Next.js does not see it as a page, so a production build has no /demo-fixture at all.
import { DemoFixture } from "@/components/sentriq/demo-fixture"
export default function Page() { return <DemoFixture /> }

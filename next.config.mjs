import { PHASE_PRODUCTION_BUILD } from "next/constants.js"
import { assertPublicEnv } from "./lib/portal/env-check.mjs"

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  // "demo.tsx" turns app/demo-fixture/page.demo.tsx into a route. Only when NEXT_PUBLIC_DEMO_FIXTURE=1 at build time. Off by default.
  pageExtensions: process.env.NEXT_PUBLIC_DEMO_FIXTURE === "1" ? ["tsx", "ts", "jsx", "js", "demo.tsx"] : ["tsx", "ts", "jsx", "js"],
  images: {
    unoptimized: true,
  },
  // Response headers live in public/_headers (Cloudflare Pages); headers() is ignored on a static export.
}

export default (phase) => {
  if (phase === PHASE_PRODUCTION_BUILD) assertPublicEnv(process.env)
  return nextConfig
}

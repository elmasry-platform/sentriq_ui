// Runs after `next build` (postbuild). Fails the build if a detail shell page is missing from out/ (a direct load would be a 404).
import { existsSync } from "node:fs"
const shells = ["inspections/view", "inspections/run", "reviews/view", "actions/view"]
const missing = shells.filter((s) => !existsSync(`out/app/${s}.html`) && !existsSync(`out/app/${s}/index.html`))
if (missing.length) { console.error(`Missing detail pages in out/: ${missing.join(", ")}. A direct load or refresh would be a 404.`); process.exit(1) }
console.log(`Detail pages present in out/: ${shells.join(", ")}`)

// The demo fixture must not ship unless it was asked for at build time.
if (process.env.NEXT_PUBLIC_DEMO_FIXTURE !== "1") {
  const demo = ["out/demo-fixture.html", "out/demo-fixture"].filter((p) => existsSync(p))
  if (demo.length) { console.error(`Demo fixture found in out/ (${demo.join(", ")}) but NEXT_PUBLIC_DEMO_FIXTURE is not 1. Remove it from the build.`); process.exit(1) }
  console.log("No demo fixture in out/ (flag off).")
}

// Old-style detail links are sent to the shell pages by the 404 page, so out/404.html must exist.
if (!existsSync("out/404.html")) { console.error("out/404.html is missing: old detail links would be a plain 404."); process.exit(1) }
console.log("404 page present (old detail links are redirected).")

// Detail pages on a STATIC export (output: "export"). A path like /app/inspections/INS-1 has no HTML file, so a direct load or refresh was a 404.
// Fix: the id travels in the query string and the page is one fixed file: /app/inspections/view?id=INS-1 (also run, reviews/view, actions/view).
// Works on any static host (no _redirects rule, no server), survives refresh, and a service worker only needs to cache these four fixed files.
export const DETAIL_SHELLS = ["inspections/view", "inspections/run", "reviews/view", "actions/view"] as const
const q = (id: string) => `?id=${encodeURIComponent(id)}`
export const inspectionHref = (id: string, hash = "") => `/app/inspections/view${q(id)}${hash}`
export const runHref = (id: string) => `/app/inspections/run${q(id)}`
export const reviewHref = (id: string) => `/app/reviews/view${q(id)}`
export const actionHref = (id: string) => `/app/actions/view${q(id)}`
const SHELL = /^\/app\/(inspections|reviews|actions)\/(view|run)\/?$/
/** True for the four fixed shell pages. */
export const isDetailShell = (route: string) => SHELL.test(route)
/** Turns /app/inspections/view?id=X into the internal route the screens already understand (/app/inspections/X, /app/inspections/X/run, /app/reviews/X, /app/actions/X). */
export function normalizeDetailRoute(route: string, search: string): string {
  const m = SHELL.exec(route); if (!m) return route
  const id = new URLSearchParams(search).get("id")
  if (!id || id === "." || id === ".." || id.includes("/") || id.includes("\\")) return `/app/${m[1]}` // no id (or a path trick): back to the list
  const kind = m[1], mode = m[2]
  if (kind === "inspections") return mode === "run" ? `/app/inspections/${id}/run` : `/app/inspections/${id}`
  return mode === "view" ? `/app/${kind}/${id}` : `/app/${kind}`
}

/** An old-style detail path (/app/inspections/INS-1, /app/inspections/INS-1/run, /app/reviews/INS-1, /app/actions/A-1) has no file on a static host.
 *  The 404 page sends it to the fixed shell with ?id=. Returns undefined for anything else (a real 404 stays a 404). */
export function legacyDetailTarget(pathname: string): string | undefined {
  const m = /^\/app\/(inspections|reviews|actions)\/([^/]+)(\/run)?\/?$/.exec(pathname)
  if (!m) return undefined
  const [, kind, raw, run] = m
  let id: string; try { id = decodeURIComponent(raw) } catch { return undefined }
  if (id === "view" || id === "run" || id === "." || id === ".." || id.includes("/") || id.includes("\\")) return undefined
  if (kind === "inspections") return run ? runHref(id) : inspectionHref(id)
  if (run) return undefined
  return kind === "reviews" ? reviewHref(id) : actionHref(id)
}

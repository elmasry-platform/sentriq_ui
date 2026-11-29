import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync, readdirSync, statSync } from "node:fs"
import vm from "node:vm"
import { LANG_KEYS, LANGUAGE_SCRIPT, pickLanguage, saveLanguage, applyLanguage } from "./language-key.ts"
import { loginText, notFoundText } from "./public-pages-text.ts"
import { modulePurposeAr, moduleWorkflowAr, moduleText, moduleLinkAr } from "./module-ar.ts"
import { staticAppRoutes, ADMIN_ROUTES } from "./static-routes.ts"

const mem = (init: Record<string, string> = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m } }
const AR = /[\u0600-\u06FF]/

test("English is the default; either key can hold the choice; the /app key wins a conflict", () => {
  assert.equal(pickLanguage(mem()), "en")
  assert.equal(pickLanguage(mem({ "sentriq-portal-lang": "ar" })), "ar")
  assert.equal(pickLanguage(mem({ "sentriq-demo-language": "ar" })), "ar")
  assert.equal(pickLanguage(mem({ "sentriq-portal-lang": "ar", "sentriq-demo-language": "en" })), "en")
  assert.equal(pickLanguage(mem({ "sentriq-portal-lang": "fr", "sentriq-demo-language": "x" })), "en")
})
test("saving writes both keys; a blocked store does not throw", () => {
  const s = mem(); saveLanguage(s, "ar"); assert.deepEqual([...s.m.entries()].sort(), LANG_KEYS.map((k) => [k, "ar"]).sort())
  assert.doesNotThrow(() => saveLanguage({ setItem: () => { throw new Error("blocked") } }, "en"))
  const root = { lang: "en", dir: "" }; applyLanguage(root, "ar"); assert.deepEqual(root, { lang: "ar", dir: "rtl" }); applyLanguage(root, "en"); assert.deepEqual(root, { lang: "en", dir: "ltr" })
})
test("pre-paint script: sets html lang and dir, mirrors the key, and a later write to one key writes both", () => {
  const store = new Map<string, string>([["sentriq-portal-lang", "ar"]])
  class Storage { setItem(k: string, v: string) { store.set(k, v) } getItem(k: string) { return store.get(k) ?? null } }
  const ls = new Storage(); const root = { lang: "en", dir: "" }
  vm.runInNewContext(LANGUAGE_SCRIPT, { window: { localStorage: ls }, Storage, document: { documentElement: root } })
  assert.deepEqual(root, { lang: "ar", dir: "rtl" }); assert.equal(store.get("sentriq-demo-language"), "ar")
  ls.setItem("sentriq-demo-language", "en")
  assert.equal(store.get("sentriq-portal-lang"), "en"); assert.deepEqual(root, { lang: "en", dir: "ltr" })
  ls.setItem("other", "ar"); assert.equal(store.has("other"), true); assert.equal(root.lang, "en")
  const fresh = { lang: "en", dir: "" }; const empty = new Storage(); store.clear()
  vm.runInNewContext(LANGUAGE_SCRIPT, { window: { localStorage: empty }, Storage, document: { documentElement: fresh } })
  assert.deepEqual(fresh, { lang: "en", dir: "" }); assert.equal(store.size, 0)
})
test("pre-paint script does not throw when storage is blocked", () => {
  assert.doesNotThrow(() => vm.runInNewContext(LANGUAGE_SCRIPT, { window: { get localStorage() { throw new Error("blocked") } }, Storage: class {}, document: { documentElement: { lang: "en", dir: "" } } }))
})
test("login and 404 text: same keys in EN and AR, AR is Arabic, the switch labels point to the other language", () => {
  for (const [en, ar] of [[loginText.en, loginText.ar], [notFoundText.en, notFoundText.ar]]) {
    assert.deepEqual(Object.keys(en).sort(), Object.keys(ar).sort())
    for (const k of Object.keys(en)) if (!["copyright", "switchLabel", "switchText"].includes(k)) { assert.match(ar[k], AR, k); assert.doesNotMatch(en[k], AR, k) }
  }
  assert.ok(notFoundText.en.back && notFoundText.en.home && notFoundText.ar.back && notFoundText.ar.home)
})
test("every module has Arabic purpose and workflow; every workflow step count matches; every 'connects with' label has Arabic", () => {
  const shell = readFileSync("components/sentriq/app-shell.tsx", "utf8")
  const rows = [...shell.matchAll(/\{ href: "(\/app\/[a-z-]+)", name: "([^"]+)", group: "[^"]+", state: "[^"]+", purpose: "[^"]+", workflow: "([^"]+)", links: \[([^\]]*)\]/g)]
  assert.equal(rows.length, 18)
  for (const [, href, name, workflow, links] of rows) {
    assert.match(modulePurposeAr[href] ?? "", AR, href); assert.match(moduleWorkflowAr[href] ?? "", AR, href)
    assert.equal(moduleWorkflowAr[href].split(" ← ").length, workflow.split(" → ").length, `steps ${name}`)
    for (const l of [...links.matchAll(/"([^"]+)"/g)].map((m) => m[1])) assert.ok(moduleLinkAr[l] || shell.includes(`"${l}": "`) || new RegExp(`[{ ,]${l.replace(/[^A-Za-z]/g, "")}: "`).test(shell), `label ${l}`)
  }
  assert.deepEqual(Object.keys(moduleText.en).sort(), Object.keys(moduleText.ar).sort())
})
test("no dead in-app links: every /app link written in the source is built by the static export", () => {
  const mock = JSON.parse(readFileSync("data/mock-data.json", "utf8")) as { inspections: { id: string }[]; actions: { id: string }[] }
  const built = new Set(staticAppRoutes(["dashboard", "my-work", "modules", "reports", "organization", "workspaces", "teams", "forms", "inspections", "incidents", "permits", "risks", "compliance", "actions", "evidence", "people", "assets", "environment", "audit", "reviews", "follow-ups"], { inspections: mock.inspections.map((i) => i.id), actions: mock.actions.map((a) => a.id), members: ["m1", "m2", "m3", "m4", "m5"] }).map((r) => `/app/${r}`))
  const files: string[] = []; const walk = (d: string) => { for (const f of readdirSync(d)) { const p = `${d}/${f}`; if (statSync(p).isDirectory()) walk(p); else if (/\.(tsx?)$/.test(p) && !p.endsWith(".test.ts")) files.push(p) } }
  walk("components"); walk("lib/sentriq"); walk("app")
  const missing = new Set<string>()
  for (const f of files) for (const m of readFileSync(f, "utf8").matchAll(/["'](\/app\/[a-z][a-z-]*(?:\/[a-z0-9-]+)*)["']/g)) if (m[1] !== "/app/admin" /* a startsWith prefix, not a link */ && !built.has(m[1])) missing.add(`${m[1]} (${f})`)
  assert.deepEqual([...missing], [])
  for (const id of ["INS-2026-0148", "ACT-2026-0080", "m1"]) assert.ok([...built].some((r) => r.endsWith(`/${id}`)), id)
  assert.equal(ADMIN_ROUTES.length, 17)
})

test("/login keeps one button and it goes straight into the demo workspace", () => {
  const src = readFileSync("components/sentriq/login-content.tsx", "utf8")
  assert.equal([...src.matchAll(/<Link /g)].length, 3, "brand, back, one button")
  assert.match(src, /className="public-enter login-demo-button" href="\/app\/dashboard"/)
  assert.doesNotMatch(src, /login-modules|\/portal\/login|\/app\/modules/)
})

test("crawler rules: robots.txt blocks all and names the AI bots; pages carry noindex meta; header is set", () => {
  const robots = readFileSync("public/robots.txt", "utf8")
  for (const b of ["GPTBot", "ChatGPT-User", "OAI-SearchBot", "ClaudeBot", "Claude-Web", "anthropic-ai", "CCBot", "Google-Extended", "PerplexityBot", "Bytespider", "Amazonbot", "Applebot-Extended", "cohere-ai", "Meta-ExternalAgent"]) {
    assert.match(robots, new RegExp(`User-agent: ${b}\\nDisallow: /\\n`))
  }
  assert.match(robots, /User-agent: \*\nDisallow: \/\n/)
  assert.match(readFileSync("app/layout.tsx", "utf8"), /robots: "noindex, nofollow, noai, noimageai"/)
  assert.match(readFileSync("vercel.json", "utf8"), /X-Robots-Tag[\s\S]*noindex, nofollow, noai, noimageai/)
})

// Real DOM test (jsdom). Needs jsdom + esbuild installed OUTSIDE package.json: see tests-dom/README.md. Run: DOMTEST_MODULES=/tmp/domtest/node_modules node tests-dom/builder-lock.dom.mjs
import { createRequire } from "node:module"
import path from "node:path"
import assert from "node:assert/strict"
const root = path.resolve(import.meta.dirname, "..")
const req = createRequire(path.join(process.env.DOMTEST_MODULES ?? "/tmp/domtest/node_modules", "x.js"))
const esbuild = req("esbuild"), { JSDOM } = req("jsdom")
const out = "/tmp/domtest/bundle.mjs"
await esbuild.build({ entryPoints: [path.join(root, "tests-dom/entry.tsx")], bundle: true, format: "esm", platform: "node", outfile: out, jsx: "automatic", alias: { "@": root }, nodePaths: [path.join(root, "node_modules")], loader: { ".css": "empty" }, logLevel: "error", external: [], banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" } })
const dom = new JSDOM("<!doctype html><body><div id=root></div></body>", { url: "http://localhost/", pretendToBeVisual: true })
for (const k of ["window", "document", "navigator", "localStorage", "sessionStorage", "HTMLElement", "Event", "Node", "MutationObserver", "getComputedStyle"]) Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { render } = await import(out)
const controls = () => [...document.querySelectorAll(".fb-workspace input, .fb-workspace select, .fb-workspace textarea, .fb-workspace button")]
const ALWAYS = (el) => el.matches(".ib-icon-button, .fb-settings-toggle, .lc-toggle, .fb-section-select, .fb-structure > .fb-section > button") || el.closest(".lc-panel") || /Preview|معاينة|Close|إغلاق/.test(el.textContent)
let failed = 0
const check = (name, fn) => { try { fn(); console.log("ok -", name) } catch (e) { failed++; console.log("not ok -", name, "\n", e.message) } }
for (const [state, lang] of [["in_approval", "en"], ["in_approval", "ar"], ["published", "en"], ["published", "ar"]]) {
  await render(state, lang)
  const all = controls()
  check(`${state}/${lang}: builder rendered with controls`, () => assert.ok(all.length > 15, `only ${all.length}`))
  const editable = all.filter((el) => !el.disabled && !el.closest("fieldset:disabled") && !ALWAYS(el))
  const desc = (el) => `${el.tagName.toLowerCase()}${el.type ? "[" + el.type + "]" : ""} "${(el.textContent || el.value || el.getAttribute("aria-label") || "").trim().slice(0, 25)}"`
  if (state === "in_approval") check(`${state}/${lang}: every input, select, textarea, button and checkbox is disabled (except Preview, Close, panel toggle and the structure buttons that only select what to look at)`, () => assert.deepEqual(editable.map(desc), []))
  else {
    // published and unedited: locked banner shown, Publish disabled; fields are enabled on purpose (first edit starts the next version)
    check(`${state}/${lang}: locked banner shown`, () => assert.match(document.body.textContent, lang === "en" ? /Published templates can't be edited\. Your changes go into a new version\./ : /لا يمكن تعديل النماذج المنشورة/))
    check(`${state}/${lang}: Publish is disabled while unedited`, () => { const b = [...document.querySelectorAll(".fb-toolbar-actions button")].pop(); assert.ok(b.disabled, "Publish enabled") })
    check(`${state}/${lang}: fields stay enabled (an edit starts the next version)`, () => assert.ok(all.some((el) => el.matches("input[type=text], input:not([type])") && !el.disabled)))
  }
}
process.exitCode = failed ? 1 : 0
setTimeout(() => process.exit(), 50)

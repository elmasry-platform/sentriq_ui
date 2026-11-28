import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8")
test("record ids are isolated left to right and never wrap (CSS rule exists)", () => {
  const css = read("app/sentriq-polish.css"), rule = css.match(/\.record-id-text, \.inspection-record-id \{([^}]*)\}/)?.[1] ?? ""
  assert.match(rule, /direction:\s*ltr/); assert.match(rule, /white-space:\s*nowrap/); assert.match(rule, /unicode-bidi:\s*isolate/)
})
test("every page that prints a record id wraps it as a left-to-right span", () => {
  for (const file of ["components/sentriq/inspections.tsx", "components/sentriq/inspection-runner.tsx", "components/sentriq/actions.tsx"]) {
    const src = read(file)
    assert.ok(/<bdi dir="ltr" className="record-id-text">\{(record|item)\.id\}<\/bdi>/.test(src), file)
    assert.ok(!/eyebrow">\{record\.id\}/.test(src), `${file} prints an unwrapped id`)
  }
})

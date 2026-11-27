import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { validationMessage, AR } from "./validation-messages.ts"
test("AR gets a translation, EN and unknown messages stay as they are", () => {
  assert.equal(validationMessage("This field is required.", "en"), "This field is required."); assert.match(validationMessage("Choose a valid option.", "ar")!, /اختر/)
  assert.equal(validationMessage("Something new", "ar"), "Something new"); assert.equal(validationMessage(undefined, "ar"), undefined)
})
test("every message validateAnswer can return has an Arabic entry", () => {
  const src = readFileSync(new URL("./domain.ts", import.meta.url), "utf8")
  const start = src.indexOf("export function validateAnswer"); assert.ok(start >= 0)
  const body = src.slice(start, src.indexOf("\nexport ", start + 10) > 0 ? src.indexOf("\nexport ", start + 10) : undefined)
  const messages = [...new Set([...body.matchAll(/"([A-Z][^"]*\.)"/g)].map((m) => m[1]))]
  assert.ok(messages.length >= 15, `found ${messages.length}`)
  const missing = messages.filter((m) => !(m in AR)); assert.deepEqual(missing, [])
})

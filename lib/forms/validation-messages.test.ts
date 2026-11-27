import test from "node:test"
import assert from "node:assert/strict"
import { validationMessage } from "./validation-messages.ts"
test("AR gets a translation, EN and unknown messages stay as they are", () => {
  assert.equal(validationMessage("This field is required.", "en"), "This field is required."); assert.match(validationMessage("Choose a valid option.", "ar")!, /اختر/)
  assert.equal(validationMessage("Something new", "ar"), "Something new"); assert.equal(validationMessage(undefined, "ar"), undefined)
})

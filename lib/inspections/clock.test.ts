import { localDigits } from "../sentriq/format.ts"
import test from "node:test"
import assert from "node:assert/strict"
import { skewMinutes, isSkewed, skewNote } from "./clock.ts"
test("skew is device minus server in minutes; only a gap over the limit is flagged", () => {
  assert.equal(skewMinutes("2026-01-01T10:10:00Z", "2026-01-01T10:00:00Z"), 10); assert.equal(skewMinutes("2026-01-01T09:50:00Z", "2026-01-01T10:00:00Z"), -10)
  assert.equal(skewMinutes(undefined, "2026-01-01T10:00:00Z"), undefined); assert.equal(skewMinutes("x", "2026-01-01T10:00:00Z"), undefined)
  assert.equal(isSkewed(5), false); assert.equal(isSkewed(-6), true); assert.equal(isSkewed(undefined), false)
  assert.match(skewNote(-10, "en"), /10 min behind server time/); assert.match(skewNote(10, "ar"), /متقدمة/); assert.match(skewNote(10, "ar"), new RegExp(localDigits("10 دقائق", "ar"))); assert.match(skewNote(2, "ar"), /دقيقتين/); assert.match(skewNote(20, "ar"), new RegExp(localDigits("20 دقيقة", "ar"))); assert.match(skewNote(1, "ar"), /دقيقة واحدة/)
})

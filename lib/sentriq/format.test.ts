import test from "node:test"
import assert from "node:assert/strict"
import { errorMessage, formatNumber, plural, stageLabel } from "./format.ts"
import { words } from "./inspections-i18n.ts"

test("English plurals", () => {
  assert.equal(plural("en", "finding", 1), "1 finding")
  assert.equal(plural("en", "finding", 2), "2 findings")
  assert.equal(plural("en", "action", 0), "0 actions")
})
test("Arabic plurals use all six categories", () => {
  assert.equal(plural("ar", "finding", 0), "لا ملاحظات")
  assert.equal(plural("ar", "finding", 1), "ملاحظة واحدة")
  assert.equal(plural("ar", "finding", 2), "ملاحظتان")
  assert.equal(plural("ar", "finding", 3), `${formatNumber(3, "ar")} ملاحظات`)
  assert.equal(plural("ar", "finding", 11), `${formatNumber(11, "ar")} ملاحظة`)
  assert.equal(plural("ar", "day", 100), `${formatNumber(100, "ar")} يوم`)
})
test("stage labels are translated and unknown stages fall back readably", () => {
  assert.equal(stageLabel("en", "reviewer_2"), "Reviewer 2")
  assert.equal(stageLabel("ar", "final_reviewer"), "المراجع النهائي")
  assert.equal(stageLabel("en", null), "—")
})
test("repository error codes map to translated messages", () => {
  assert.match(errorMessage("en", { code: "STALE_REVISION" }), /changed by someone else/)
  assert.match(errorMessage("ar", { code: "SELF_REVIEW" }), /[ء-ي]/)
  assert.match(errorMessage("en", new Error("boom")), /try again/i)
})
test("English and Arabic dictionaries have identical keys", () => {
  const en = Object.keys(words.en).sort(), ar = Object.keys(words.ar).sort()
  assert.deepEqual(en.filter((key) => !ar.includes(key)), [])
  assert.deepEqual(ar.filter((key) => !en.includes(key)), [])
})

import { localDigits, formatNumber as fmtNum } from "./format.ts"
import { AR_DIGITS } from "../inspections/policy.ts"
test("Arabic UI uses Arabic-Indic digits everywhere, English stays Latin", () => {
  const indic = AR_DIGITS === "arabic_indic"
  assert.equal(fmtNum(100, "ar"), indic ? "١٠٠" : "100"); assert.equal(fmtNum(100, "en"), "100")
  assert.equal(localDigits("10 أحرف", "ar"), indic ? "١٠ أحرف" : "10 أحرف"); assert.equal(localDigits("10 chars", "en"), "10 chars")
  assert.equal(fmtNum(7, "ar"), localDigits("7", "ar")) // numbers and texts follow the same switch
})

import { normalizeDigits, normalizeNumberInput, NORMALIZED_INPUT_TYPES, formatPercent, formatTime } from "./format.ts"
import { charCount } from "../inspections/policy.ts"
test("gate 327-8: Arabic-Indic digits in Arabic, 0123 in English, ASCII for storage", () => {
  assert.equal(AR_DIGITS, "arabic_indic")
  assert.equal(fmtNum(1234, "ar"), "١٬٢٣٤"); assert.equal(fmtNum(1234, "en"), "1,234")
  assert.equal(localDigits("3/150", "ar"), "٣/١٥٠"); assert.equal(localDigits("٣/١٥٠", "en"), "3/150") // English never shows Arabic-Indic
  assert.equal(formatPercent(0.5, "ar"), "٥٠٪؜"); assert.equal(formatPercent(0.5, "en"), "50%")
  assert.match(formatTime("2026-11-28T14:05:00Z", "ar", "UTC"), /[٠-٩]/); assert.match(formatTime("2026-11-28T14:05:00Z", "en", "UTC"), /^[0-9: APM]+$/)
  assert.equal(normalizeDigits("٣٠٫٥ و ۱۲"), "30٫5 و 12") // digits only: the Arabic decimal mark is left for the field parser
  assert.equal(normalizeDigits("INS-2026-4459"), "INS-2026-4459")
  assert.equal(charCount("١٢٣٤٥"), 5); assert.equal(charCount("12345"), 5) // 5 and 10 character rules count Arabic digits as characters
})
test("numeric input: Arabic digits, decimal mark and thousands mark become ASCII; free text is left alone", () => {
  assert.equal(normalizeNumberInput("٣٠٫٥"), "30.5"); assert.equal(normalizeNumberInput("١٬٢٠٠"), "1200"); assert.equal(normalizeNumberInput("٣٠٫١٢٣، ٣١٫٤٥"), "30.123, 31.45")
  assert.ok(NORMALIZED_INPUT_TYPES.includes("gps") && !NORMALIZED_INPUT_TYPES.includes("long_text") && !NORMALIZED_INPUT_TYPES.includes("short_text"))
})

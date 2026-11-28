import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
test("Settings link is hidden from navigation in both languages (page not ready)", () => {
  const src = readFileSync(new URL("./app-shell.tsx", import.meta.url), "utf8")
  assert.match(src, /export const SETTINGS_LINK_VISIBLE = false/)
  assert.match(src, /SETTINGS_LINK_VISIBLE \? \[\{ label: "Settings", ar: "الإعدادات"/) // one entry carries both labels, so false hides EN and AR
})

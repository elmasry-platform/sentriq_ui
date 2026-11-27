import test from "node:test"
import assert from "node:assert/strict"
import { syncHeadingKey, type SyncHeadingState } from "./sync-heading.ts"
test("a queued entry never gets the Submitted heading; only submitted does", () => {
  const all: SyncHeadingState[] = ["draft", "queued", "syncing", "submitted", "conflict", "blocked"]
  for (const s of all) assert.equal(syncHeadingKey(s) === "submitted", s === "submitted")
  assert.equal(syncHeadingKey("queued"), "queuedTitle")
})

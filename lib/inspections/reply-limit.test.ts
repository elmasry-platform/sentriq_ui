import test from "node:test"
import assert from "node:assert/strict"
import { MAX_REPLY_LENGTH, clampReply } from "./policy.ts"
import { blockedReason, blockedReasonText } from "./messages.ts"
import { BLOCKING_CODES } from "./outbox.ts"

test("reply limit is 2000 and a long reply is cut to it", () => {
  assert.equal(MAX_REPLY_LENGTH, 2000)
  assert.equal(clampReply("a".repeat(2000)).length, 2000)
  assert.equal(clampReply("a".repeat(2500)).length, 2000)
  assert.equal(clampReply("short"), "short")
})
test("the cut never splits an emoji", () => {
  const text = "a".repeat(1999) + "😀" + "b"
  const out = clampReply(text)
  assert.equal(out.length, 1999)
  assert.ok(out.length <= MAX_REPLY_LENGTH)
})

test("reply_required_when_unchanged has its own EN and AR text and blocks the queue", () => {
  assert.equal(blockedReason("reply_required_when_unchanged"), "reply_required_when_unchanged")
  assert.equal(blockedReasonText("reply_required_when_unchanged", "en"), "Write a short reply (10 characters or more) saying why nothing changed.")
  assert.ok(blockedReasonText("reply_required_when_unchanged", "ar").length > 10)
  assert.ok(BLOCKING_CODES.includes("reply_required_when_unchanged"))
})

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

test("a lone high surrogate at the end is dropped even under the limit", () => {
  const out = clampReply("a".repeat(1999) + "\ud83d")
  assert.equal(out, "a".repeat(1999))
  assert.equal(clampReply("ok\ud83d"), "ok")
  assert.equal(clampReply("ok😀"), "ok😀")
})
test("both reply reasons put the Open inspection button first", async () => {
  const { readFileSync } = await import("node:fs")
  const src = readFileSync(new URL("../../components/sentriq/inspection-runner.tsx", import.meta.url), "utf8")
  const i = src.indexOf('["needs_reply", "reply_required_when_unchanged", "reply_invalid"]')
  assert.ok(i > 0)
  const block = src.slice(i, i + 700)
  assert.ok(block.indexOf("openInspection") < block.indexOf("saveCopy"))
})

test("reply_invalid and duplicate_client_op_id block the queue with their own text", () => {
  assert.ok(BLOCKING_CODES.includes("reply_invalid"))
  assert.ok(BLOCKING_CODES.includes("duplicate_client_op_id"))
  assert.equal(blockedReason("duplicate_client_op_id"), "duplicate_op")
  assert.equal(blockedReasonText("duplicate_op", "en"), "This change was sent twice in one batch. It was not saved.")
  assert.ok(blockedReasonText("duplicate_op", "ar").length > 10)
  assert.equal(blockedReason("reply_invalid"), "reply_invalid")
  assert.ok(blockedReasonText("reply_invalid", "ar").length > 10)
})

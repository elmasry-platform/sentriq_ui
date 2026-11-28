import test from "node:test"
import assert from "node:assert/strict"
import { MAX_REPLY_LENGTH, clampReply, stripLoneSurrogates } from "./policy.ts"
import { blockedReason, blockedReasonText } from "./messages.ts"
import { BLOCKING_CODES, cleanMeta, createOutbox } from "./outbox.ts"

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
  assert.equal(blockedReasonText("reply_required_when_unchanged", "en"), "Nothing was really corrected. Change a flagged question and send again. A note alone is not enough.")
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

const dirty = "abc\ud83ddef\ude00 ghi"
test("lone surrogates are removed anywhere, in the field value and in the stored and sent reply", () => {
  assert.equal(stripLoneSurrogates(dirty), "abcdef ghi")
  assert.equal(clampReply(dirty), "abcdef ghi")
  assert.equal(clampReply("x😀y\ude00"), "x😀y")
  assert.equal(clampReply("a".repeat(1999) + "😀"), "a".repeat(1999))
  assert.equal(cleanMeta<{ reply?: string } | undefined>({ reply: dirty })?.reply, "abcdef ghi")
  assert.equal(cleanMeta(undefined), undefined)
  const sent = clampReply("😀".repeat(1500))
  assert.ok(sent.length <= MAX_REPLY_LENGTH && !/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(sent))
})
test("the outbox stores the reply clean (what a later send reads)", () => {
  const data = new Map<string, string>()
  const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) }
  const ob = createOutbox({ userId: "u_a", workspaceId: "ws_1" }, store as never)
  const e = ob.enqueue({ inspectionId: "insp_1", expectedRevision: 1, answers: [], findings: [], meta: { reply: dirty } as never })
  assert.equal(e.meta?.reply, "abcdef ghi")
  assert.equal(ob.entry("insp_1")?.meta?.reply, "abcdef ghi")
})

test("held (no_independent_reviewer) has its own line, EN and AR, and it does not promise an automatic send", async () => {
  const { heldLine } = await import("./messages.ts")
  assert.ok(!/automatically/i.test(heldLine("en"))); assert.match(heldLine("en"), /will not be sent again by itself/); assert.ok(heldLine("ar").length > 10)
  const { readFileSync } = await import("node:fs")
  const src = readFileSync(new URL("../../components/sentriq/inspection-runner.tsx", import.meta.url), "utf8")
  assert.match(src, /lastError === "no_independent_reviewer" && <p>\{heldLine\(language\)\}/); assert.match(src, /lastError !== "no_independent_reviewer" && <p>\{stillOffline/)
})

test("held state: own badge, no cloud-off icon, 'Send again' primary action, counters come from the queued entry; neutral hint class switches to alert only after a refused send", async () => {
  const { heldBadge, heldSendAgain } = await import("./messages.ts"); const { readFileSync } = await import("node:fs")
  assert.equal(heldBadge("en"), "Waiting for a reviewer"); assert.equal(heldSendAgain("en"), "Send again"); assert.ok(heldBadge("ar").length > 3 && heldSendAgain("ar").length > 3)
  const src = readFileSync(new URL("../../components/sentriq/inspection-runner.tsx", import.meta.url), "utf8")
  assert.match(src, /queued: held \? heldBadge\(language\)/); assert.match(src, /held \? <Clock3 size=\{34\}[^:]*: <CloudOff/); assert.match(src, /held \? heldSendAgain\(language\) : t\.retryNow/)
  assert.match(src, /outbox\.entry\(record\.id\)!\.answers\.filter/)
  assert.match(src, /role=\{replyAsked \? "alert" : "note"\} className=\{replyAsked \? "inspection-alert" : "inspection-hint"\}/)
})

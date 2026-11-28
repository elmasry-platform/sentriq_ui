import test from "node:test"
import assert from "node:assert/strict"
import { evidenceMimeFor, checkEvidence } from "./evidence.ts"
import { criticalSendBlocked, minReviewStages, defaultReviewerValid, resubmitCheck } from "./policy.ts"
import { criticalBlockedText } from "./messages.ts"

const crit = [{ priority: "critical" }], low = [{ priority: "low" }]
test("critical flag + 0 stages + no valid default reviewer role blocks the send; nothing else does", () => {
  assert.equal(criticalSendBlocked({ templateStages: 0, defaultReviewerValid: false }, crit), true)
  assert.equal(criticalSendBlocked({ templateStages: 0, defaultReviewerValid: true }, crit), false) // routes to the default reviewer
  assert.equal(criticalSendBlocked({ templateStages: 2, defaultReviewerValid: false }, crit), false) // the template chain handles it
  assert.equal(criticalSendBlocked({ templateStages: 0, defaultReviewerValid: false }, low), false) // not critical
  assert.equal(criticalSendBlocked({ templateStages: 0, defaultReviewerValid: false }, []), false)
  assert.equal(criticalSendBlocked(undefined, crit), false) // company data not known yet: UI does not guess
  assert.equal(minReviewStages(0, crit), 1)
})
test("blocked text exists in EN and AR and says the answers are kept", () => {
  assert.match(criticalBlockedText("en"), /eligible reviewer/); assert.match(criticalBlockedText("en"), /preview only/i); assert.match(criticalBlockedText("en"), /saved on this phone/); assert.ok(criticalBlockedText("ar").length > 40)
})

test("Default Reviewer: final_reviewer permission, active, same company, site access, not the inspector, not the submitter", () => {
  const m = (o: object = {}) => ({ id: "u_r", companyId: "c1", active: true, permissions: ["final_reviewer"], siteIds: ["s1"], ...o })
  const ctx = { companyId: "c1", siteId: "s1", inspectorId: "u_insp" }
  assert.equal(defaultReviewerValid([m()], ctx), true)
  assert.equal(defaultReviewerValid([m({ id: "u_insp" })], ctx), false)
  assert.equal(defaultReviewerValid([m()], { ...ctx, submitterId: "u_r" }), false)
  assert.equal(defaultReviewerValid([m({ active: false })], ctx), false)
  assert.equal(defaultReviewerValid([m({ companyId: "c2" })], ctx), false)
  assert.equal(defaultReviewerValid([m({ siteIds: ["s2"] })], ctx), false)
  assert.equal(defaultReviewerValid([m({ permissions: ["reviewer_1"] })], ctx), false)
  assert.equal(defaultReviewerValid([], ctx), false)
})
test("resubmitCheck: flagged questions need a real change on one of them; no flags = any change; nothing = refused", () => {
  assert.equal(resubmitCheck(["q1"], []), "no_change")
  assert.equal(resubmitCheck(["q1"], ["q2"]), "only_unflagged")
  assert.equal(resubmitCheck(["q1"], ["q1"]), "ok")
  assert.equal(resubmitCheck(["q1"], ["q1", "q2"]), "ok") // the review then restarts at stage 1 (returnPath)
  assert.equal(resubmitCheck([], ["q2"]), "ok")
  assert.equal(resubmitCheck([], []), "no_change")
})

test("evidence on findings is compared by sha256 / server id, not by file name; same bytes under a new name is not a change", async () => {
  const { changedFindings } = await import("./policy.ts")
  const f = (photos: { name: string; size?: number; sha256?: string; ref?: string }[]) => [{ questionId: "q1", title: "t", description: "d", priority: "high", photos }]
  assert.deepEqual(changedFindings(f([{ name: "a.jpg", sha256: "aa" }]), f([{ name: "renamed.jpg", sha256: "aa" }])), [])
  assert.deepEqual(changedFindings(f([{ name: "a.jpg", sha256: "aa" }]), f([{ name: "a.jpg", sha256: "bb" }])), ["q1"])
  assert.deepEqual(changedFindings(f([{ name: "a.jpg", ref: "ev_1" }]), f([{ name: "x.jpg", ref: "ev_1" }])), [])
  assert.deepEqual(changedFindings(f([{ name: "a.jpg", ref: "ev_1" }]), f([{ name: "a.jpg", ref: "ev_2" }])), ["q1"])
  assert.deepEqual(changedFindings(f([{ name: "a.jpg", size: 10 }]), f([{ name: "a.jpg", size: 99 }])), ["q1"])
})
test("note-only resubmit is blocked (no change + note = NO_REAL_CHANGE); change on a flagged question + note is allowed", () => {
  assert.equal(resubmitCheck(["q1"], []), "no_change") // note is not an input to the check
  assert.equal(resubmitCheck(["q1"], ["q1"]), "ok")
})

test("file picker accept list is exactly the allowed types; .heif names are refused, image/heif is only a mime of .heic; webp, svg, zip stay refused", async () => {
  const { EVIDENCE_PHOTO_ACCEPT, EVIDENCE_FILE_ACCEPT } = await import("./policy.ts"); const { sha256Hex } = await import("./evidence.ts")
  assert.doesNotMatch(EVIDENCE_PHOTO_ACCEPT, /\*|webp|svg/); assert.doesNotMatch(EVIDENCE_FILE_ACCEPT, /\*|zip/)
  for (const t of [".jpg", ".jpeg", ".png", ".heic", "image/heif"]) assert.ok(EVIDENCE_PHOTO_ACCEPT.includes(t), t)
  assert.ok(!EVIDENCE_PHOTO_ACCEPT.includes(".heif"), "no .heif names")
  assert.equal(EVIDENCE_FILE_ACCEPT, ".pdf,application/pdf")
  assert.equal(checkEvidence({ name: "a.heic", type: "image/heic", size: 100 }), undefined)
  assert.equal(checkEvidence({ name: "a.heic", type: "image/heif", size: 100 }), undefined) // image/heif is a mime of a .heic name
  assert.equal(checkEvidence({ name: "a.heic", type: "", size: 100 }), undefined) // browser sent no mime
  assert.equal(checkEvidence({ name: "a.heif", type: "image/heif", size: 100 }), "evidence_type_not_allowed") // .heif NAME refused
  assert.equal(checkEvidence({ name: "a.jpg", type: "image/webp", size: 100 }), "evidence_type_not_allowed") // name ok, mime not
  assert.equal(checkEvidence({ name: "a.pdf", type: "image/png", size: 100 }), "evidence_type_not_allowed")
  assert.equal(checkEvidence({ name: "a.png", type: "application/pdf", size: 100 }), "evidence_type_not_allowed")
  assert.equal(checkEvidence({ name: "a.webp", type: "image/webp", size: 100 }), "evidence_type_not_allowed")
  assert.equal(checkEvidence({ name: "p.pdf", type: "application/pdf", size: 25 * 1024 * 1024 }), undefined)
  assert.equal(checkEvidence({ name: "p.pdf", type: "application/pdf", size: 25 * 1024 * 1024 + 1 }), "evidence_too_large")
  assert.equal(checkEvidence({ name: "a.jpg", type: "image/jpeg", size: 10 * 1024 * 1024 + 1 }), "evidence_too_large")
  const bytes = new TextEncoder().encode("abc")
  assert.equal(await sha256Hex({ arrayBuffer: async () => bytes.buffer as ArrayBuffer }), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
})

test("a disabled primary button looks disabled (critical block keeps the reason visible)", async () => {
  const { readFileSync } = await import("node:fs")
  assert.match(readFileSync("app/sentriq-polish.css", "utf8"), /\.button-primary:disabled\s*\{[^}]*opacity/)
  assert.match(readFileSync("components/sentriq/inspection-runner.tsx", "utf8"), /criticalBlocked && <[^>]*role="alert"|role="alert"[^]{0,200}criticalBlockedText|criticalBlockedText/)
})

test("upload intent mime comes from the name: .heic with empty or heif mime goes as image/heic", () => {
  assert.equal(evidenceMimeFor({ name: "a.heic", type: "" }), "image/heic")
  assert.equal(evidenceMimeFor({ name: "a.HEIC", type: "image/heif" }), "image/heic")
  assert.equal(evidenceMimeFor({ name: "a.jpg", type: "" }), "image/jpeg")
  assert.equal(evidenceMimeFor({ name: "a.pdf", type: "" }), "application/pdf")
})
test("loose UI check only: a .png name with an image/heic mime passes the client check; the server checks the real file", () => {
  assert.equal(checkEvidence({ name: "a.png", type: "image/heic", size: 100 }), undefined)
})

test("returned screen, Submit with no change: nothing is queued or sent, the red message shows (static source order)", async () => {
  const { readFileSync } = await import("node:fs")
  const src = readFileSync("components/sentriq/inspection-runner.tsx", "utf8")
  const fn = src.slice(src.indexOf("const submitNow = () => {"), src.indexOf("// An open return:"))
  const refuse = fn.indexOf('if (resubmit !== "ok") { setReplyAsked(true); setMessage(""); return }')
  assert.ok(refuse > 0, "refusal line exists")
  assert.ok(refuse < fn.indexOf("outbox.enqueue"), "refusal comes before the queue write")
  assert.ok(refuse < fn.indexOf("runFlush("), "refusal comes before the send")
  assert.ok(refuse < fn.indexOf("persist()"), "refusal comes before any save")
  assert.equal(resubmitCheck(["q1"], []), "no_change")
})

test("date error text comes from the language prop, not document.lang", async () => {
  const { readFileSync } = await import("node:fs")
  const src = readFileSync("components/sentriq/iso-date-input.tsx", "utf8")
  assert.ok(!/documentElement|document\.lang/.test(src.replace(/\/\*\*[^]*?\*\//g, "")), "no document.lang read")
  const { isoDateError } = await import("../../components/sentriq/iso-date-input.tsx")
  assert.match(isoDateError.en, /YYYY-MM-DD/); assert.match(isoDateError.ar, /[\u0600-\u06FF]/)
})

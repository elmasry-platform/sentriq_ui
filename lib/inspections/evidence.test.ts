import test from "node:test"
import assert from "node:assert/strict"
import { checkEvidence, evidenceMessage } from "./evidence.ts"
const MB = 1024 * 1024
test("exactly at the limit is accepted, one byte over is rejected (image 10, file 25)", () => {
  assert.equal(checkEvidence({ name: "a.jpg", type: "image/jpeg", size: 10 * MB }), undefined); assert.equal(checkEvidence({ name: "a.jpg", type: "image/jpeg", size: 10 * MB + 1 }), "evidence_too_large")
  assert.equal(checkEvidence({ name: "a.pdf", type: "application/pdf", size: 25 * MB }), undefined); assert.equal(checkEvidence({ name: "a.pdf", type: "application/pdf", size: 25 * MB + 1 }), "evidence_too_large")
})
test("the file that crosses 100 MB in total is rejected; at exactly 100 it is accepted", () => {
  assert.equal(checkEvidence({ name: "a.pdf", type: "application/pdf", size: 20 * MB }, 80 * MB), undefined); assert.equal(checkEvidence({ name: "a.pdf", type: "application/pdf", size: 20 * MB + 1 }, 80 * MB), "evidence_total_too_large")
})
test("video and executables are blocked whatever the size or extension case", () => {
  assert.equal(checkEvidence({ name: "clip.MOV", type: "", size: 1 }), "evidence_video_not_allowed"); assert.equal(checkEvidence({ name: "x", type: "video/mp4", size: 1 }), "evidence_video_not_allowed")
  assert.equal(checkEvidence({ name: "setup.EXE", type: "application/octet-stream", size: 1 }), "evidence_executable_blocked")
  for (const c of ["evidence_too_large", "evidence_total_too_large", "evidence_video_not_allowed", "evidence_executable_blocked"] as const) for (const l of ["en", "ar"] as const) assert.ok(evidenceMessage(c, l).length > 5)
})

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
test("extension tricks and extra types (name/type check only)", () => {
  const b = (name: string, type = "") => checkEvidence({ name, type, size: 1 })
  assert.equal(b("evil.exe."), "evidence_executable_blocked"); assert.equal(b("evil.exe "), "evidence_executable_blocked"); assert.equal(b("photo.jpg.exe", "image/jpeg"), "evidence_executable_blocked")
  for (const n of ["a.lnk", "a.reg", "a.vbe", "a.wsf", "a.hta", "a.cpl", "a.pif", "a.bin", "a.run", "a.dmg", "a.pkg", "a.deb", "a.rpm", "a.iso", "a.py", "a.php", "a.pl", "a.rb", "a.html", "a.htm", "a.svg", "a.xhtml", "a.docm", "a.xlsm", "a.pptm"]) assert.equal(b(n), "evidence_executable_blocked", n)
  assert.equal(b("a.png", "image/svg+xml"), "evidence_executable_blocked")
  for (const n of ["a.m4v", "a.3gp", "a.wmv", "a.flv", "a.mpg", "a.mpeg", "a.mp4."]) assert.equal(b(n), "evidence_video_not_allowed", n)
  assert.equal(checkEvidence({ name: "noext", type: "", size: 10 * 1024 * 1024 + 1 }), undefined) // empty MIME = file (25 MB limit)
  assert.equal(b("a.jpg", "image/jpeg"), undefined)
})

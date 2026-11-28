import test from "node:test"
import assert from "node:assert/strict"
import { checkEvidence, evidenceMessage, usedEvidenceBytes, usedEvidenceCount, filterEvidence } from "./evidence.ts"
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
  assert.equal(checkEvidence({ name: "notes.pdf", type: "", size: 10 * 1024 * 1024 + 1 }), undefined) // empty MIME = file (25 MB limit)
  assert.equal(b("a.jpg", "image/jpeg"), undefined)
})
test("allowlist: only listed photo and file types, judged on the cleaned name", () => {
  const b = (name: string, type = "") => checkEvidence({ name, type, size: 1 })
  for (const n of ["a.jpg", "a.JPEG", "a.png", "a.pdf"]) assert.equal(b(n), undefined, n)
  for (const n of ["noext", "a.doc", "a.gif", "a.json", "a.rtf", "a.zip", "a.7z", "a.webp", "a.heic", "a.HEIC", "a.heif", "a.txt", "a.csv", "a.docx", "a.xlsx", "a.pptx"]) assert.equal(b(n), "evidence_type_not_allowed", n)
  assert.equal(b("a.exe\u200b"), "evidence_executable_blocked"); assert.equal(b("a.ex\u200be"), "evidence_executable_blocked"); assert.equal(b("a.exe\u202f"), "evidence_executable_blocked")
  assert.equal(b("a.exe::$DATA"), "evidence_executable_blocked"); assert.equal(b("a.exe::$data."), "evidence_executable_blocked")
  assert.equal(b("a.exe\0.jpg"), "evidence_type_not_allowed"); assert.equal(b("a.jpg\0"), "evidence_type_not_allowed")
  assert.equal(b("a.mjs"), "evidence_executable_blocked"); assert.equal(b("a.ps1xml"), "evidence_executable_blocked")
  assert.equal(b("evil.exe.jpg"), undefined) // last extension decides; the server checks the real file
})
test("used bytes come from saved evidence of the inspection, not only the open modal", () => {
  const MBv = 1024 * 1024
  const used = usedEvidenceBytes({ q1: [{ size: 60 * MBv }], q2: "text", q3: [{ size: 10 * MBv }] }, [{ photos: [{ size: 20 * MBv }] }])
  assert.equal(used, 90 * MBv)
  assert.equal(usedEvidenceBytes({ q1: [{ size: 60 * MBv }], q3: [{ size: 10 * MBv }] }, [], "q1"), 10 * MBv)
  const r = filterEvidence([{ name: "a.pdf", type: "application/pdf", size: 5 * MBv }, { name: "b.pdf", type: "application/pdf", size: 6 * MBv }], used, "en")
  assert.equal(r.kept.length, 1); assert.ok(r.problem.includes("100 MB"))
})

test("20 files per inspection: the 21st is refused, in the question and in a flag; replacing a question's own files frees its slots", async () => {
  const { EVIDENCE_MAX_FILES_PER_INSPECTION } = await import("./policy.ts")
  assert.equal(EVIDENCE_MAX_FILES_PER_INSPECTION, 20)
  const f = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `p${i}.jpg`, type: "image/jpeg", size: 10 }))
  assert.equal(usedEvidenceCount({ q1: f(12), q2: "text", q3: f(3) }, [{ photos: f(4) }]), 19)
  assert.equal(usedEvidenceCount({ q1: f(12), q3: f(3) }, [], "q1"), 3)
  assert.equal(checkEvidence(f(1)[0], 0, 19), undefined)
  assert.equal(checkEvidence(f(1)[0], 0, 20), "evidence_too_many")
  const r = filterEvidence(f(3), 0, "en", 18)
  assert.equal(r.kept.length, 2); assert.match(r.problem, /up to 20 files/)
  assert.match(filterEvidence(f(1), 0, "ar", 20).problem, /20/); assert.match(evidenceMessage("evidence_too_many", "ar"), /[\u0600-\u06FF]/)
  assert.equal(filterEvidence(f(20), 0, "en").problem, "")
})

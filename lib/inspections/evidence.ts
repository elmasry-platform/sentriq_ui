// Evidence limits (brief EV-2, relayed). NAME/TYPE CHECK ONLY, UI preview: a name and a MIME type are claimed by the client and can lie.
// The real check is server side (M05): size, file signature, virus scan, total. 1 MB = 1,048,576 bytes.
import { EVIDENCE_IMAGE_MAX_MB, EVIDENCE_FILE_MAX_MB, EVIDENCE_TOTAL_MAX_MB, EVIDENCE_MAX_FILES_PER_INSPECTION, EVIDENCE_PHOTO_EXT, EVIDENCE_PHOTO_MIME, EVIDENCE_FILE_MIME, EVIDENCE_FILE_EXT, EVIDENCE_ARCHIVES_ALLOWED, EVIDENCE_ARCHIVE_EXT } from "./policy.ts"
export type EvidenceCode = "evidence_too_large" | "evidence_total_too_large" | "evidence_video_not_allowed" | "evidence_executable_blocked" | "evidence_type_not_allowed" | "evidence_too_many"
export const EXECUTABLE_EXT = /\.(exe|bat|cmd|com|msi|sh|js|jar|apk|scr|ps1|vbs|app|dll|lnk|reg|vbe|wsf|hta|cpl|pif|bin|run|dmg|pkg|deb|rpm|iso|py|php|pl|rb|mjs|cjs|ps1xml|psm1|psd1|html|htm|svg|xhtml|docm|xlsm|pptm)$/i
/** Cleaned name: control and zero-width characters, NUL, narrow no-break space removed; "::$DATA" streams, trailing dots and spaces dropped; folder parts dropped. */
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u00a0\u00ad\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u2064\u3000\ufeff]/g
export const cleanName = (name: string): string => {
  let n = name.replace(INVISIBLE, ""), prev = ""
  while (n !== prev) { prev = n; n = n.replace(/::\$data$/i, "").replace(/:[^.:\\/]*$/, "").replace(/[. ]+$/, "") }
  return n.split(/[\\/]/).pop() ?? ""
}
export const extensionOf = (name: string): string => { const n = cleanName(name); const i = n.lastIndexOf("."); return i < 0 ? "" : n.slice(i + 1).replace(/\s+/g, "").toLowerCase() }
const MB = 1024 * 1024
/** Exactly at the limit is accepted, one byte over is rejected, and the file that crosses the total is rejected. */
export function checkEvidence(file: { name: string; type: string; size: number }, usedBytes = 0, usedCount = 0): EvidenceCode | undefined {
  const type = file.type.toLowerCase()
  if (/[\u0000-\u001f\u007f-\u009f]/.test(file.name)) return "evidence_type_not_allowed" // NUL or control characters in a name: refuse, do not guess
  if (type.startsWith("video/") || /\.(mp4|mov|avi|mkv|webm|m4v|3gp|wmv|flv|mpg|mpeg)$/i.test(cleanName(file.name))) return "evidence_video_not_allowed"
  if (type === "image/svg+xml" || EXECUTABLE_EXT.test(cleanName(file.name))) return "evidence_executable_blocked"
  const ext = extensionOf(file.name)
  const allowedFiles: readonly string[] = EVIDENCE_ARCHIVES_ALLOWED ? [...EVIDENCE_FILE_EXT, ...EVIDENCE_ARCHIVE_EXT] : EVIDENCE_FILE_EXT
  const isPhoto = (EVIDENCE_PHOTO_EXT as readonly string[]).includes(ext)
  if (!isPhoto && !allowedFiles.includes(ext)) return "evidence_type_not_allowed"
  // name AND mime together: a browser may leave the mime empty (some send none); a mime that is given must match the kind of the name
  if (type && isPhoto && !(EVIDENCE_PHOTO_MIME as readonly string[]).includes(type)) return "evidence_type_not_allowed"
  if (type && !isPhoto && allowedFiles.includes(ext) && ext === "pdf" && !(EVIDENCE_FILE_MIME as readonly string[]).includes(type)) return "evidence_type_not_allowed"
  const max = (isPhoto ? EVIDENCE_IMAGE_MAX_MB : EVIDENCE_FILE_MAX_MB) * MB
  if (file.size > max) return "evidence_too_large"
  if (usedBytes + file.size > EVIDENCE_TOTAL_MAX_MB * MB) return "evidence_total_too_large"
  if (usedCount >= EVIDENCE_MAX_FILES_PER_INSPECTION) return "evidence_too_many"
}
export const evidenceMessage = (code: EvidenceCode, lang: "en" | "ar") => ({
  evidence_too_large: { en: `This file is too large. Images up to ${EVIDENCE_IMAGE_MAX_MB} MB, other files up to ${EVIDENCE_FILE_MAX_MB} MB (1 MB = 1,048,576 bytes). Use a smaller photo.`, ar: `الملف كبير جدًا. الصور حتى ${EVIDENCE_IMAGE_MAX_MB} ميجابايت، والملفات الأخرى حتى ${EVIDENCE_FILE_MAX_MB} ميجابايت (1 ميجابايت = 1,048,576 بايت). استخدم صورة أصغر.` },
  evidence_total_too_large: { en: `The total for this inspection is limited to ${EVIDENCE_TOTAL_MAX_MB} MB. Remove a file first.`, ar: `إجمالي هذا التفتيش محدود بـ ${EVIDENCE_TOTAL_MAX_MB} ميجابايت. احذف ملفًا أولًا.` },
  evidence_video_not_allowed: { en: "Video is not allowed. Take a photo instead.", ar: "الفيديو غير مسموح. التقط صورة بدلًا منه." },
  evidence_type_not_allowed: { en: "This file type isn't supported. Use a photo (JPG or PNG) or PDF.", ar: "نوع الملف غير مدعوم. استخدم صورة (JPG أو PNG) أو PDF." },
  evidence_too_many: { en: `An inspection can have up to ${EVIDENCE_MAX_FILES_PER_INSPECTION} files. Remove a file first.`, ar: `يمكن إرفاق ${EVIDENCE_MAX_FILES_PER_INSPECTION} ملفًا كحد أقصى في التفتيش الواحد. احذف ملفًا أولًا.` },
  evidence_executable_blocked: { en: "This file type is blocked.", ar: "نوع هذا الملف محظور." },
}[code][lang])

/** Bytes already used by saved evidence of ONE inspection: photo/file answers (File lists) and photos on flags. */
export function usedEvidenceBytes(answers: Record<string, unknown>, findings: { photos?: { size: number }[] }[] = [], exceptQuestionId?: string): number {
  let n = 0
  for (const [id, v] of Object.entries(answers)) if (id !== exceptQuestionId && Array.isArray(v)) for (const f of v) if (f && typeof (f as { size?: unknown }).size === "number") n += (f as { size: number }).size
  for (const f of findings) for (const p of f.photos ?? []) n += p.size
  return n
}
/** Number of saved evidence files of ONE inspection (same scope as usedEvidenceBytes). */
export function usedEvidenceCount(answers: Record<string, unknown>, findings: { photos?: unknown[] }[] = [], exceptQuestionId?: string): number {
  let n = 0
  for (const [id, v] of Object.entries(answers)) if (id !== exceptQuestionId && Array.isArray(v)) for (const f of v) if (f && typeof (f as { size?: unknown }).size === "number") n += 1
  for (const f of findings) n += (f.photos ?? []).length
  return n
}
/** Keep the files that pass, refuse the rest. One message, for the first problem. */
export function filterEvidence<T extends { name: string; type: string; size: number }>(incoming: T[], usedBytes: number, lang: "en" | "ar", usedCount = 0): { kept: T[]; problem: string } {
  const kept: T[] = []; let total = usedBytes, count = usedCount, problem = ""
  for (const file of incoming) { const code = checkEvidence(file, total, count); if (code) { problem ||= evidenceMessage(code, lang); continue } kept.push(file); total += file.size; count += 1 }
  return { kept, problem }
}

/** sha256 of the file bytes as lowercase hex. Used as the photo identity (same bytes under another name is not a change). Returns undefined when the browser has no crypto. */
export async function sha256Hex(file: { arrayBuffer: () => Promise<ArrayBuffer> }): Promise<string | undefined> {
  const subtle = (globalThis as { crypto?: { subtle?: SubtleCrypto } }).crypto?.subtle; if (!subtle) return undefined
  const digest = await subtle.digest("SHA-256", await file.arrayBuffer())
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

/** The mime string for the upload intent, from the NAME (only .jpg .jpeg .png .pdf). A given jpeg/png/pdf mime is kept. Mock only: the client does not call api.evidence_create_intent yet. */
export function evidenceMimeFor(file: { name: string; type: string }): string | undefined {
  const ext = extensionOf(file.name)
  const t = file.type.toLowerCase()
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg"
  if (ext === "png") return "image/png"
  if (ext === "pdf") return "application/pdf"
  return t || undefined
}

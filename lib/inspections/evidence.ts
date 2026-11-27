// Evidence limits (brief EV-2, relayed). NAME/TYPE CHECK ONLY, UI preview: a name and a MIME type are claimed by the client and can lie.
// The real check is server side (M05): size, file signature, virus scan, total. 1 MB = 1,048,576 bytes.
import { EVIDENCE_IMAGE_MAX_MB, EVIDENCE_FILE_MAX_MB, EVIDENCE_TOTAL_MAX_MB } from "./policy.ts"
export type EvidenceCode = "evidence_too_large" | "evidence_total_too_large" | "evidence_video_not_allowed" | "evidence_executable_blocked"
export const EXECUTABLE_EXT = /\.(exe|bat|cmd|com|msi|sh|js|jar|apk|scr|ps1|vbs|app|dll|lnk|reg|vbe|wsf|hta|cpl|pif|bin|run|dmg|pkg|deb|rpm|iso|py|php|pl|rb|html|htm|svg|xhtml|docm|xlsm|pptm)$/i
/** "evil.exe." and "evil.exe " count as exe: trailing dots and spaces are dropped first. */
const cleanName = (name: string) => name.replace(/[. \u00a0]+$/, "")
const MB = 1024 * 1024
/** Exactly at the limit is accepted, one byte over is rejected, and the file that crosses the total is rejected. */
export function checkEvidence(file: { name: string; type: string; size: number }, usedBytes = 0): EvidenceCode | undefined {
  const type = file.type.toLowerCase()
  if (type.startsWith("video/") || /\.(mp4|mov|avi|mkv|webm|m4v|3gp|wmv|flv|mpg|mpeg)$/i.test(cleanName(file.name))) return "evidence_video_not_allowed"
  if (type === "image/svg+xml" || EXECUTABLE_EXT.test(cleanName(file.name))) return "evidence_executable_blocked"
  const max = (type.startsWith("image/") ? EVIDENCE_IMAGE_MAX_MB : EVIDENCE_FILE_MAX_MB) * MB
  if (file.size > max) return "evidence_too_large"
  if (usedBytes + file.size > EVIDENCE_TOTAL_MAX_MB * MB) return "evidence_total_too_large"
}
export const evidenceMessage = (code: EvidenceCode, lang: "en" | "ar") => ({
  evidence_too_large: { en: `This file is too large. Images up to ${EVIDENCE_IMAGE_MAX_MB} MB, other files up to ${EVIDENCE_FILE_MAX_MB} MB (1 MB = 1,048,576 bytes). Use a smaller photo.`, ar: `الملف كبير جدًا. الصور حتى ${EVIDENCE_IMAGE_MAX_MB} ميجابايت، والملفات الأخرى حتى ${EVIDENCE_FILE_MAX_MB} ميجابايت (1 ميجابايت = 1,048,576 بايت). استخدم صورة أصغر.` },
  evidence_total_too_large: { en: `The total for this inspection is limited to ${EVIDENCE_TOTAL_MAX_MB} MB. Remove a file first.`, ar: `إجمالي هذا التفتيش محدود بـ ${EVIDENCE_TOTAL_MAX_MB} ميجابايت. احذف ملفًا أولًا.` },
  evidence_video_not_allowed: { en: "Video is not allowed. Take a photo instead.", ar: "الفيديو غير مسموح. التقط صورة بدلًا منه." },
  evidence_executable_blocked: { en: "This file type is blocked.", ar: "نوع هذا الملف محظور." },
}[code][lang])

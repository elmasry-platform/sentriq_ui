import { localDigits } from "../sentriq/format.ts"
import { arDays } from "./ar-plural.ts"
/** Warning shown before sign out while submissions still wait on this device. Arabic is a draft for native review. */
export function signOutWarning(count: number, language: "en" | "ar"): string {
  return language === "ar"
    ? `عدد التفتيشات التي لم تُرسل بعد على هذا الجهاز: ${localDigits(String(count), "ar")}. تسجيل الخروج سيحذفها. هل تريد المتابعة؟`
    : `${count} ${count === 1 ? "inspection has" : "inspections have"} not been sent yet. Signing out deletes ${count === 1 ? "it" : "them"} from this device. Sign out anyway?`
}

/** Shown when the 14-day purge removed queued answers. The draft is kept. Arabic is a draft for native review. */
export function purgedNotice(days: number, language: "en" | "ar"): string {
  return language === "ar"
    ? `تمت إزالة الإجابات المنتظرة الأقدم من ${arDays(days)} من هذا الهاتف. مسودتك محفوظة.`
    : `Queued answers older than ${days} days were removed from this phone. Your draft is kept.`
}

/** Shown BEFORE the 14-day purge removes a queued submit that is still waiting to be sent. Arabic is a draft for native review. */
export function expiringNotice(daysLeft: number, language: "en" | "ar"): string {
  return language === "ar"
    ? `لم يُرسل هذا التفتيش بعد وسيُزال من هذا الهاتف خلال ${arDays(daysLeft)} إن لم يُرسل. أرسله قبل ذلك.`
    : `This inspection has not been sent. It will be removed from this phone in ${daysLeft} ${daysLeft === 1 ? "day" : "days"} if it is not sent. Send it before then.`
}

/** Line under the title when an entry is HELD (no_independent_reviewer): not sent, not retried by itself. Replaces "will submit automatically". Arabic is a draft for native review. */
export const heldLine = (language: "en" | "ar"): string => language === "ar" ? "محفوظ على هذا الهاتف. لم يُرسل ولن يُعاد إرساله تلقائيًا." : "Saved on this phone. It was not sent and will not be sent again by itself."
export const heldBadge = (language: "en" | "ar"): string => language === "ar" ? "في انتظار مراجع" : "Waiting for a reviewer"
export const heldSendAgain = (language: "en" | "ar"): string => language === "ar" ? "إرسال مرة أخرى" : "Send again"
/** Shown when a critical flag has no reviewer to go to. The send is blocked until an admin sets a Default Reviewer Role. Arabic is a draft for native review. */
export const criticalBlockedText = (language: "en" | "ar"): string => language === "ar"
  ? "لا يمكن الإرسال: توجد ملاحظة حرجة ولا يوجد مراجع لها. لا يوجد مراجع مؤهل لهذا الموقع (مراجع نهائي نشط له صلاحية الوصول إلى الموقع وليس أنت). اطلب من المسؤول تعيين مراجع. إجاباتك محفوظة على هذا الهاتف. معاينة للواجهة فقط، والخادم هو من يقرر."
  : "Cannot send: a critical finding has no reviewer. No eligible reviewer is available for this site (a final reviewer, active, with site access, who is not you). Ask an admin to assign one. Your answers are saved on this phone. UI preview only, the server decides."

/** Why a queued submission is blocked. NOT_FOUND is the code the outbox already maps. ACCESS_REVOKED and TEMPLATE_RETIRED are
 *  stand-in names: the real DB error names are not confirmed with DE yet. Keep the mapping in one place. */
export type BlockedReason = "hidden_finding" | "needs_reply" | "reply_required_when_unchanged" | "reply_invalid" | "duplicate_op" | "invalid_uuid" | "wait_rate" | "held_behind" | "already_submitted" | "too_large" | "access_revoked" | "task_gone" | "template_retired" | "needs_fixing" | "no_reviewer" | "evidence_ref_invalid" | "evidence_ref_duplicate" | "returned" | "needs_refresh" | "unknown"
export const BLOCKED_REASON_BY_CODE: Record<string, BlockedReason> = { no_independent_reviewer: "no_reviewer", evidence_ref_invalid: "evidence_ref_invalid", evidence_ref_duplicate: "evidence_ref_duplicate", REPLY_REQUIRED: "needs_reply", NO_REAL_CHANGE: "needs_reply", reply_required_when_unchanged: "reply_required_when_unchanged", reply_invalid: "reply_invalid", duplicate_client_op_id: "duplicate_op", invalid_uuid: "invalid_uuid", sync_log_cap_reached: "wait_rate", held_behind_parked_op: "held_behind", rate_limited: "wait_rate", not_permitted: "access_revoked", template_version_retired_or_missing: "template_retired", inspection_already_submitted: "already_submitted", inspection_already_exists: "needs_refresh", payload_too_large: "too_large", ACCESS_REVOKED: "access_revoked", FORBIDDEN: "access_revoked", site_access_lost: "access_revoked", assignment_revoked: "task_gone", validation_failed: "needs_fixing", finding_on_hidden_question: "hidden_finding", inspection_returned: "returned", revision_conflict: "needs_refresh", inspection_revision_conflict: "needs_refresh", STALE_REVISION: "needs_refresh", TEMPLATE_RETIRED: "template_retired", NOT_FOUND: "task_gone" }
export const blockedReason = (code?: string): BlockedReason => (code && BLOCKED_REASON_BY_CODE[code]) || "unknown"
/** Arabic is a draft for native review. Nothing is lost: the answers stay on the device. */
export function blockedReasonText(reason: BlockedReason, language: "en" | "ar"): string {
  const t = {
    hidden_finding: { en: "A finding is on a question that is now hidden. Confirm it or remove it. Your answers are still on this phone.", ar: "هناك ملاحظة على سؤال أصبح مخفيًا. أكّدها أو احذفها. إجاباتك ما زالت على هذا الهاتف." },
    needs_reply: { en: "Nothing was really corrected. Change a flagged question and send again. A note alone is not enough. Your answers are still on this phone.", ar: "لم يُصحَّح شيء فعليًا. غيّر سؤالًا عليه ملاحظة وأرسل مرة أخرى. الرد وحده لا يكفي. إجاباتك ما زالت على هذا الهاتف." },
    // Arabic is a draft for native review.
    reply_required_when_unchanged: { en: "Nothing was really corrected. Change a flagged question and send again. A note alone is not enough.", ar: "لم يُصحَّح شيء فعليًا. غيّر سؤالًا عليه ملاحظة وأرسل مرة أخرى. الرد وحده لا يكفي." },
    reply_invalid: { en: "The reply could not be saved. Keep it to 2000 characters or less. Your answers are still on this phone.", ar: "تعذّر حفظ الرد. اجعله 2000 حرف أو أقل. إجاباتك ما زالت على هذا الهاتف." },
    duplicate_op: { en: "This change was sent twice in one batch. It was not saved.", ar: "أُرسل هذا التغيير مرتين في دفعة واحدة. لم يُحفظ." },
    invalid_uuid: { en: "This change has a bad id. It was not saved. Your answers are still on this phone. Save a copy.", ar: "هذا التغيير يحمل معرّفًا غير صالح. لم يُحفظ. إجاباتك ما زالت على هذا الهاتف. احفظ نسخة." },
    held_behind: { en: "An earlier change in this inspection could not be sent, so this one is waiting. Your answers are still on this phone.", ar: "تعذّر إرسال تغيير سابق في هذا التفتيش، لذلك هذا التغيير ينتظر. إجاباتك ما زالت على هذا الهاتف." },
    // No timing promise until the timed resend is wired. Old wording to switch back to ONLY then: "The server is busy. Your answers are still on this phone and will be sent again in a few minutes."
    evidence_ref_invalid: { en: "A photo or file on one question was not accepted by the server. Remove it from that question, add it again if needed, and send. Your answers are still on this phone.", ar: "لم يقبل الخادم صورة أو ملفًا في أحد الأسئلة. أزله من ذلك السؤال، وأضفه مرة أخرى إن لزم، ثم أرسل. إجاباتك ما زالت على هذا الهاتف." },
    evidence_ref_duplicate: { en: "The same photo or file is attached twice. Remove one copy from that question and send. Your answers are still on this phone.", ar: "الصورة أو الملف نفسه مرفق مرتين. أزل نسخة واحدة من ذلك السؤال وأرسل. إجاباتك ما زالت على هذا الهاتف." },
    no_reviewer: { en: "No reviewer can take this yet. Ask an admin to assign a final reviewer for the site. Your answers are saved on this phone. Press Send again when one is assigned.", ar: "لا يوجد مراجع يمكنه استلام هذا بعد. اطلب من المشرف تعيين مراجع نهائي للموقع. إجاباتك محفوظة على هذا الهاتف. اضغط إرسال مرة أخرى بعد التعيين." },
    wait_rate: { en: "The server is busy. Your answers are saved on this phone.", ar: "الخادم مشغول. إجاباتك محفوظة على هذا الهاتف." },
    already_submitted: { en: "This inspection was already submitted. Your answers are still on this phone. Save a copy.", ar: "تم إرسال هذا التفتيش من قبل. إجاباتك ما زالت على هذا الهاتف. احفظ نسخة." },
    too_large: { en: "This inspection is too big to send in one go. Your answers are still on this phone. Save a copy and ask your manager.", ar: "هذا التفتيش كبير جدًا ولا يمكن إرساله دفعة واحدة. إجاباتك ما زالت على هذا الهاتف. احفظ نسخة واسأل مديرك." },
    access_revoked: { en: "Your access to this site was removed, so this inspection cannot be sent. Your answers are still on this phone. Save a copy.", ar: "تمت إزالة وصولك إلى هذا الموقع، لذلك لا يمكن إرسال هذا التفتيش. إجاباتك ما زالت على هذا الهاتف. احفظ نسخة." },
    task_gone: { en: "This task was cancelled or moved to someone else, so it cannot be sent. Your answers are still on this phone. Save a copy and ask your manager.", ar: "تم إلغاء هذه المهمة أو نقلها إلى شخص آخر، لذلك لا يمكن إرسالها. إجاباتك ما زالت على هذا الهاتف. احفظ نسخة واسأل مديرك." },
    template_retired: { en: "This form was retired, so this inspection cannot be sent. Your answers are still on this phone. Save a copy.", ar: "تم إيقاف هذا النموذج، لذلك لا يمكن إرسال هذا التفتيش. إجاباتك ما زالت على هذا الهاتف. احفظ نسخة." },
    needs_fixing: { en: "The server did not accept this. Open the inspection and check the answers. If it was cancelled with its schedule, ask your admin. Your answers are still on this phone.", ar: "لم يقبل الخادم هذا التفتيش. افتحه وراجع الإجابات. إذا أُلغي مع جدوله فاسأل المسؤول. إجاباتك ما زالت على هذا الهاتف." },
    returned: { en: "This inspection was returned by the reviewer, so this version cannot be sent. Your answers are still on this phone. Save a copy.", ar: "أعاد المراجع هذا التفتيش، لذلك لا يمكن إرسال هذه النسخة. إجاباتك ما زالت على هذا الهاتف. احفظ نسخة." },
    needs_refresh: { en: "This inspection was changed on another device. Refresh to see the latest. Your answers are still on this phone. Save a copy.", ar: "تم تغيير هذا التفتيش على جهاز آخر. حدّث لرؤية الأحدث. إجاباتك ما زالت على هذا الهاتف. احفظ نسخة." },
    unknown: { en: "This inspection cannot be sent. Your answers are still on this phone. Save a copy.", ar: "لا يمكن إرسال هذا التفتيش. إجاباتك ما زالت على هذا الهاتف. احفظ نسخة." },
  }[reason]
  return t[language]
}

/** Scan states of a file. Words for "blocked" come from brief EV-3 as relayed. Arabic is a draft. */
/** Five states (C2-2 + EV-3). "On device" is never shown as uploaded. */
export type PhotoStatus = "on_device" | "uploading" | "processing" | "ready" | "blocked"
export const photoStatusText = (status: PhotoStatus, language: "en" | "ar"): string => ({
  on_device: { en: "On device", ar: "على الجهاز" },
  uploading: { en: "Uploading", ar: "جارٍ الرفع" },
  processing: { en: "Processing", ar: "قيد الفحص" },
  ready: { en: "Ready", ar: "جاهز" },
  blocked: { en: "This file was blocked by security scanning.", ar: "حُجب الملف بواسطة الفحص الأمني" },
}[status][language])

/** Said next to the "critical" choice and on the review screen. Preview only; the server forces the stage. Arabic is a draft for native review. */
export const criticalFlagNote = (language: "en" | "ar"): string => language === "ar"
  ? "عند عدم وجود مراحل مراجعة، تذهب الملاحظة الحرجة إلى المراجع الافتراضي (مراجع نهائي لهذا الموقع وليس أنت). إذا لم يوجد، يُمنع الإرسال."
  : "With no review stages, a critical finding goes to the Default Reviewer (a final reviewer for this site who is not you). If there is none, sending is blocked."

/** Shown when an evidence link has expired or was refused (brief EV-5). Short, says what to do. */
export const evidenceLinkExpiredText = (language: "en" | "ar"): string => language === "ar"
  ? "انتهت صلاحية هذا الرابط. افتح السجل مرة أخرى للحصول على رابط جديد."
  : "This link expired. Open the record again to get a new one."

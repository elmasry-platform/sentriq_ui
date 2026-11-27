// EN/AR for the schedules screens. Arabic is a DRAFT for native review.
import { localDigits } from "../sentriq/format.ts"
import type { ScheduleErrorCode } from "./model.ts"
export type Lang = "en" | "ar"
type M = { en: string; ar: string }
export const S = {
  title: { en: "Schedules", ar: "الجداول" }, create: { en: "Create schedule", ar: "أنشئ جدولًا" }, template: { en: "Template", ar: "النموذج" }, site: { en: "Site", ar: "الموقع" },
  assignee: { en: "Inspector", ar: "المفتش" }, frequency: { en: "Frequency", ar: "التكرار" }, start: { en: "Start date", ar: "تاريخ البدء" }, due: { en: "Due after (days). Due at the end of that day", ar: "الاستحقاق بعد (أيام). ينتهي في نهاية ذلك اليوم" }, interval: { en: "Every (1 to 52)", ar: "كل (من 1 إلى 52)" },
  timezone: { en: "Timezone (default: the site's)", ar: "المنطقة الزمنية (الافتراضي: منطقة الموقع)" }, save: { en: "Create", ar: "أنشئ" },
  daily: { en: "Daily", ar: "يوميًا" }, weekly: { en: "Weekly", ar: "أسبوعيًا" }, monthly: { en: "Monthly", ar: "شهريًا" }, yearly: { en: "Yearly", ar: "سنويًا" },
  overdue: { en: "overdue", ar: "متأخر" }, none: { en: "No overdue", ar: "لا متأخر" }, pinned: { en: "Pinned to version", ar: "مثبّت على الإصدار" },
  useLatest: { en: "Use latest version", ar: "استخدام أحدث إصدار" }, mandatory: { en: "Mandatory upgrade (critical change)", ar: "ترقية إلزامية (تغيير حرج)" },
  mandatoryNote: { en: "Only for a schedule that has not started (the server decides). Assignees will be told (mock: nothing is sent here). Delivered inspections are not touched.", ar: "فقط لجدول لم يبدأ بعد (القرار للخادم). سيُبلَّغ المكلّفون (تجريبي: لا يُرسل شيء هنا). لا تتأثر التفتيشات المسلّمة." },
  occurrences: { en: "Occurrences", ar: "مرّات التنفيذ" }, reassign: { en: "Reassign", ar: "أعِد التعيين" }, cancelOne: { en: "Cancel this one", ar: "ألغِ هذه المرة" }, cancelSeries: { en: "Cancel the series", ar: "ألغِ السلسلة" },
  reason: { en: "Reason for the next cancel (cleared after use)", ar: "سبب الإلغاء التالي (يُمسح بعد الاستخدام)" }, confirmSeries: { en: "Tap again to cancel the whole series", ar: "اضغط مرة أخرى لإلغاء السلسلة كاملة" }, tzHint: { en: "Pick from the list", ar: "اختر من القائمة" }, confirm: { en: "Confirm", ar: "أكّد" }, open: { en: "Open", ar: "مفتوح" }, done: { en: "Done", ar: "منجز" }, cancelled: { en: "Cancelled", ar: "ملغى" },
  history: { en: "Assigned to", ar: "أُسند إلى" }, empty: { en: "No schedules yet.", ar: "لا توجد جداول بعد." }, note: { en: "UI preview only. The server generates and dates the occurrences.", ar: "معاينة للواجهة فقط. الخادم هو من ينشئ المرّات ويحدد تواريخها." },
} satisfies Record<string, M>
const errors: Record<ScheduleErrorCode, M> = {
  template_not_published: { en: "Pick a published template.", ar: "اختر نموذجًا منشورًا." },
  template_retired: { en: "This template is retired. Clone it or pick a published one.", ar: "هذا النموذج مؤرشف. انسخه أو اختر نموذجًا منشورًا." },
  schedule_timezone_invalid: { en: "This timezone is not valid.", ar: "المنطقة الزمنية غير صالحة." },
  reason_too_short: { en: "Write a reason of at least 5 characters.", ar: "اكتب سببًا لا يقل عن 5 أحرف." },
  schedule_invalid_start: { en: "Check the start date. Use a real date.", ar: "تحقق من تاريخ البدء. استخدم تاريخًا صحيحًا." },
  schedule_invalid_count: { en: "The number of occurrences must be between 1 and 31.", ar: "عدد المرّات يجب أن يكون بين 1 و31." },
  schedule_invalid_due: { en: "Due after must be a whole number of days from 0 to 365.", ar: "مدة الاستحقاق يجب أن تكون عددًا صحيحًا من الأيام بين 0 و365." },
  schedule_start_in_past: { en: "The start date cannot be in the past.", ar: "لا يمكن أن يكون تاريخ البدء في الماضي." },
  schedule_invalid_interval: { en: "The interval must be a whole number from 1 to 52.", ar: "الفترة يجب أن تكون عددًا صحيحًا من 1 إلى 52." },
  schedule_already_cancelled: { en: "This schedule is already cancelled.", ar: "هذا الجدول ملغى بالفعل." },
  schedule_not_found: { en: "Schedule not found.", ar: "الجدول غير موجود." },
  schedule_upgrade_not_allowed: { en: "This schedule has already started. A mandatory upgrade is not allowed.", ar: "بدأ هذا الجدول بالفعل. الترقية الإلزامية غير مسموحة." },
  schedule_already_latest: { en: "Already on the latest version.", ar: "الجدول على أحدث إصدار بالفعل." },
  occurrence_not_open: { en: "This occurrence is no longer open.", ar: "لم تعد هذه المرة مفتوحة." },
}
export const t = (m: M, lang: Lang) => localDigits(m[lang], lang)
export const scheduleError = (code: ScheduleErrorCode, lang: Lang) => t(errors[code], lang)

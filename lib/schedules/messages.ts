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
  useLatest: { en: "Use latest version", ar: "استخدام أحدث إصدار" }, 
  
  occurrences: { en: "Occurrences", ar: "مرّات التنفيذ" }, reassign: { en: "Reassign", ar: "أعِد التعيين" }, cancelSeries: { en: "Cancel the schedule", ar: "ألغِ الجدول" },
  started: { en: "Started", ar: "بدأ" },
  cancelledOn: { en: "Cancelled on {date}", ar: "أُلغي في {date}" }, reason: { en: "Reason for the next cancel (cleared after use)", ar: "سبب الإلغاء التالي (يُمسح بعد الاستخدام)" }, confirmSeries: { en: "Tap again to cancel the whole schedule", ar: "اضغط مرة أخرى لإلغاء الجدول كاملًا" }, tzHint: { en: "Pick from the list", ar: "اختر من القائمة" }, confirm: { en: "Confirm", ar: "أكّد" }, open: { en: "Open", ar: "مفتوح" }, done: { en: "Done", ar: "منجز" }, cancelled: { en: "Cancelled", ar: "ملغى" },
  history: { en: "Assigned to", ar: "أُسند إلى" }, empty: { en: "No schedules yet.", ar: "لا توجد جداول بعد." }, note: { en: "UI preview only. The server generates and dates the occurrences.", ar: "معاينة للواجهة فقط. الخادم هو من ينشئ المرّات ويحدد تواريخها." },
  titleLabel: { en: "Title", ar: "العنوان" }, endDate: { en: "End date (optional)", ar: "تاريخ الانتهاء (اختياري)" }, reviewer: { en: "Reviewer (optional)", ar: "المراجع (اختياري)" }, noReviewer: { en: "No reviewer", ar: "بلا مراجع" },
  ends: { en: "Ends", ar: "تنتهي" }, noEnd: { en: "No end date", ar: "بلا تاريخ انتهاء" }, reviewerShort: { en: "Reviewer", ar: "المراجع" },
  cancelNote: { en: "Cancel stops new occurrences and removes only drafts nobody has touched, from today on. Other drafts stay.", ar: "الإلغاء يوقف المرّات الجديدة ويزيل فقط المسودات التي لم يلمسها أحد، من اليوم فصاعدًا. تبقى المسودات الأخرى." },
  reassignNote: { en: "Reassign moves only drafts nobody has touched, from today on.", ar: "إعادة التعيين تنقل فقط المسودات التي لم يلمسها أحد، من اليوم فصاعدًا." },
  tzList: { en: "Pick a timezone from the list", ar: "اختر منطقة زمنية من القائمة" },
} satisfies Record<string, M>
const errors: Record<ScheduleErrorCode, M> = {
  insufficient_privilege: { en: "You are not allowed to do this.", ar: "ليس لديك صلاحية لتنفيذ هذا الإجراء." },
  schedule_timezone_invalid: { en: "This timezone is not valid. Pick one from the list.", ar: "المنطقة الزمنية غير صالحة. اختر واحدة من القائمة." },
  schedule_frequency_invalid: { en: "Pick daily, weekly or monthly. Yearly is not available yet.", ar: "اختر يوميًا أو أسبوعيًا أو شهريًا. السنوي غير متاح بعد." },
  schedule_interval_invalid: { en: "The interval must be a whole number from 1 to 52.", ar: "الفترة يجب أن تكون عددًا صحيحًا من 1 إلى 52." },
  schedule_due_days_invalid: { en: "Due after must be a whole number of days from 0 to 365.", ar: "مدة الاستحقاق يجب أن تكون عددًا صحيحًا من الأيام بين 0 و365." },
  schedule_title_invalid: { en: "The title must be 1 to 200 characters.", ar: "العنوان يجب أن يكون من 1 إلى 200 حرف." },
  schedule_start_in_past: { en: "The start date cannot be in the past.", ar: "لا يمكن أن يكون تاريخ البدء في الماضي." },
  schedule_end_before_start: { en: "The end date cannot be before the start date.", ar: "لا يمكن أن يكون تاريخ الانتهاء قبل تاريخ البدء." },
  template_retired: { en: "This template is retired. Clone it or pick a published one.", ar: "هذا النموذج موقوف. انسخه أو اختر نموذجًا منشورًا." },
  template_not_published: { en: "Pick a published template.", ar: "اختر نموذجًا منشورًا." },
  inspector_no_site_access: { en: "This inspector cannot create inspections at this site.", ar: "هذا المفتش لا يستطيع إنشاء تفتيشات في هذا الموقع." },
  reviewer_not_in_tenant: { en: "This reviewer is not an active member of your company.", ar: "هذا المراجع ليس عضوًا نشطًا في شركتك." },
  schedule_not_found: { en: "Schedule not found.", ar: "الجدول غير موجود." },
  schedule_revision_conflict: { en: "Someone changed this schedule. Reload and try again.", ar: "قام شخص بتغيير هذا الجدول. أعد التحميل وحاول مرة أخرى." },
  schedule_already_cancelled: { en: "This schedule is already cancelled.", ar: "هذا الجدول ملغى بالفعل." },
  reason_too_short: { en: "Write a reason of at least 5 characters.", ar: "اكتب سببًا لا يقل عن 5 أحرف." },
  cannot_reassign_own_schedule: { en: "You cannot reassign your own schedule. Ask another manager.", ar: "لا يمكنك إعادة تعيين جدولك أنت. اطلب ذلك من مدير آخر." },
  inspector_unchanged: { en: "This is already the inspector.", ar: "هذا هو المفتش الحالي بالفعل." },
  schedule_version_unchanged: { en: "Already on the latest version.", ar: "الجدول على أحدث إصدار بالفعل." },
  forbidden: { en: "You are not allowed to do this.", ar: "ليس لديك صلاحية لتنفيذ هذا الإجراء." },
  busy: { en: "The server is busy. Try again in a moment.", ar: "الخادم مشغول. حاول مرة أخرى بعد لحظات." },
  reviewer_same_as_inspector: { en: "The reviewer and the inspector must be different people.", ar: "يجب أن يكون المراجع والمفتش شخصين مختلفين." },
  start_date_missing: { en: "Pick a start date.", ar: "اختر تاريخ البدء." },
}
export const t = (m: M, lang: Lang) => localDigits(m[lang], lang)
export const scheduleError = (code: ScheduleErrorCode, lang: Lang) => t(errors[code], lang)

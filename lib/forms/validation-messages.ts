/** Arabic for the answer-check messages that validateAnswer returns in English. Drafts for native review. An unknown message stays as it is (never hidden). */
const AR: Record<string, string> = {
  "This field is required.": "هذا الحقل مطلوب.",
  "Choose a valid option.": "اختر خياراً صحيحاً.",
  "Choose one or more valid options.": "اختر خياراً واحداً أو أكثر.",
  "Choose one or more files.": "اختر ملفاً واحداً أو أكثر.",
  "A selected file exceeds the configured size limit.": "حجم ملف محدد يتجاوز الحد المسموح.",
  "A selected file has an unsupported type.": "نوع ملف محدد غير مدعوم.",
  "Enter a whole number.": "أدخل عدداً صحيحاً.",
  "Enter a number within the configured bounds.": "أدخل رقماً ضمن الحدود المسموحة.",
  "Number exceeds the configured decimal precision.": "الرقم يتجاوز عدد الخانات العشرية المسموح.",
  "Enter a valid date.": "أدخل تاريخاً صحيحاً.",
  "Enter a valid date and time.": "أدخل تاريخاً ووقتاً صحيحين.",
  "Enter a valid time in 24-hour format.": "أدخل وقتاً صحيحاً بنظام 24 ساعة.",
  "Date is outside the configured range.": "التاريخ خارج النطاق المسموح.",
  "Code does not match the configured pattern.": "الرمز لا يطابق النمط المطلوب.",
  "Code is longer than the configured maximum.": "الرمز أطول من الحد الأقصى.",
  "Enter latitude (−90 to 90) and longitude (−180 to 180).": "أدخل خط العرض (−90 إلى 90) وخط الطول (−180 إلى 180).",
  "Row count is outside the configured range.": "عدد الصفوف خارج النطاق المسموح.",
  "Enter repeating rows.": "أدخل الصفوف المتكررة.",
}
export const validationMessage = (message: string | undefined, language: "en" | "ar"): string | undefined => message === undefined ? undefined : language === "ar" ? AR[message] ?? message : message

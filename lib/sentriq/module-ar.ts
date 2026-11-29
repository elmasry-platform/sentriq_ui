/** Arabic text for the module pages (machine draft for a native reader). Keyed by module href / English label so the English data in app-shell.tsx stays the source. */
export const modulePurposeAr: Record<string, string> = {
  "/app/organization": "أساس مشترك للمؤسسات ومساحات العمل ومواقع التشغيل والفرق وحدود الوصول.",
  "/app/workspaces": "سياقات تشغيل منفصلة مع بقاء الإشراف على مستوى المؤسسة مترابطًا.",
  "/app/teams": "تنظيم الأفراد والمسؤوليات حول المواقع وسير العمل التشغيلي.",
  "/app/forms": "إنشاء وإدارة قوالب نماذج التفتيش القابلة لإعادة الاستخدام، مع أساس قائم لمنشئ النماذج.",
  "/app/inspections": "تخطيط ومراجعة التفتيشات الميدانية باستخدام نماذج قابلة لإعادة الاستخدام ومسار متابعة مترابط.",
  "/app/incidents": "تنظيم معلومات الحوادث والحوادث الوشيكة للتحقيق ومراجعة المخاطر والمتابعة.",
  "/app/permits": "مكان منضبط لتصاريح العمل والاحتياطات التشغيلية.",
  "/app/risks": "ربط المخاطر بالضوابط والإجراءات المسندة ومراقبة المخاطر المتبقية.",
  "/app/compliance": "تنظيم عمليات التدقيق والتزامات الامتثال حول الملاحظات والإجراءات المسؤولة.",
  "/app/actions": "تحويل المشكلات التشغيلية إلى إجراءات لها مسؤول وموعد، مع الأدلة والمراجعة والإغلاق.",
  "/app/evidence": "إبقاء الأدلة الداعمة ظاهرة بجانب التفتيشات والمخاطر والإجراءات المرتبطة بها.",
  "/app/people": "دليل لعضويات مساحة العمل والأدوار المسندة ونطاقات مواقع التشغيل.",
  "/app/assets": "ربط هوية المعدات بالتفتيشات والحالة ومتابعة الصيانة.",
  "/app/environment": "مكان متماسك للمراقبة البيئية والسجلات التشغيلية.",
  "/app/reports": "عرض مجمّع للمديرين عن النشاط التشغيلي والمجالات التي تحتاج إلى اهتمام.",
  "/app/audit": "سجل مستقبلي قابل للتتبع لأحداث السجلات وسير العمل المهمة.",
  "/app/reviews": "جمع الطلبات المعلقة وقرارات المراجعة في قائمة انتظار واحدة مركّزة.",
  "/app/follow-ups": "تتبع الخطوات التالية المرتبطة بالملاحظات والمراجعات والإجراءات المسندة.",
}
export const moduleWorkflowAr: Record<string, string> = {
  "/app/organization": "المؤسسة ← مساحة العمل ← الموقع ← الفريق ← السجل التشغيلي",
  "/app/workspaces": "المؤسسة ← مساحة العمل ← المواقع ← السجلات",
  "/app/teams": "مساحة العمل ← الفريق ← المسؤول ← الإجراء المسند",
  "/app/forms": "مسودة النموذج ← التحقق ← نشر الإصدار ← الاستخدام في التفتيش",
  "/app/inspections": "قالب النموذج ← التفتيش ← الملاحظة ← الإجراء التصحيحي",
  "/app/incidents": "الحادث ← التحقيق ← مراجعة المخاطر ← الإجراء ← الإغلاق",
  "/app/permits": "الطلب ← مراجعة المخاطر ← التصريح ← الإغلاق",
  "/app/risks": "الخطر ← التقييم ← الضوابط ← الخطر المتبقي",
  "/app/compliance": "التدقيق ← الملاحظة ← عدم المطابقة ← الإجراء ← التحقق",
  "/app/actions": "الملاحظة ← الإسناد ← التصحيح ← التحقق ← الإغلاق",
  "/app/evidence": "السجل ← الدليل ← المراجعة ← الاحتفاظ",
  "/app/people": "الشخص ← العضوية ← الدور الوظيفي ← نطاق الموقع",
  "/app/assets": "الأصل ← التفتيش ← العيب ← إجراء الصيانة",
  "/app/environment": "القياس ← التسجيل ← المراجعة ← التقرير",
  "/app/reports": "السجلات التشغيلية ← الاتجاهات ← مراجعة الإدارة",
  "/app/audit": "الحدث ← المنفّذ ← السجل ← المراجعة",
  "/app/reviews": "الطلب ← المراجعة ← الإرجاع أو الاعتماد",
  "/app/follow-ups": "الإسناد ← المتابعة ← التحقق",
}
/** Labels used in "Connects with" lists, which do not always equal a module name. */
export const moduleLinkAr: Record<string, string> = {
  "Organization & sites": "المؤسسة والمواقع", Workspaces: "مساحات العمل", "Users & teams": "المستخدمون والفرق", "Forms library": "مكتبة النماذج", Inspections: "التفتيشات", "Inspection management": "إدارة التفتيش",
  "Incident management": "إدارة الحوادث", "Incidents & observations": "الحوادث والملاحظات", "Review inbox": "صندوق المراجعة", "Risk assessments": "تقييمات المخاطر", "Audit & compliance": "التدقيق والامتثال",
  "Findings & actions": "الملاحظات والإجراءات", "Findings & corrective actions": "الملاحظات والإجراءات التصحيحية", "Documents & evidence": "المستندات والأدلة", "Reports & analytics": "التقارير والتحليلات",
}
export const moduleText = {
  en: {
    directoryEyebrow: "SENTRIQ / MODULE DIRECTORY", modules: "MODULES", sidebarA: "QHSE WORKSPACE", sidebarB: "PREVIEW · SAMPLE DATA",
    experience: "experience", workflowLabel: "WORKFLOW POSITION", howConnects: "How this module connects", conceptNote: "This is the intended business relationship for the prototype. Records are preview concepts and are not persisted to a production service.",
    statusLabel: "IMPLEMENTATION STATUS", functionality: "functionality", previewNote: "This module has a frontend preview experience. Sample information is illustrative and actions do not create backend records.", plannedNote: "This module is positioned in the ERP navigation and architecture. Its production workflow is planned and not yet available.",
    browse: "Browse all modules", connected: "Connected modules", viewDirectory: "View directory",
  },
  ar: {
    directoryEyebrow: "SENTRIQ / دليل الوحدات", modules: "وحدة", sidebarA: "مساحة QHSE", sidebarB: "بيانات توضيحية",
    experience: "تجربة", workflowLabel: "موقعها في سير العمل", howConnects: "كيف ترتبط هذه الوحدة", conceptNote: "هذه هي العلاقة التشغيلية المقصودة في النموذج الأولي. السجلات مفاهيم معاينة ولا تُحفظ في خدمة إنتاجية.",
    statusLabel: "حالة التنفيذ", functionality: "وظائف", previewNote: "لهذه الوحدة تجربة معاينة في الواجهة. المعلومات توضيحية والإجراءات لا تنشئ سجلات في الخلفية.", plannedNote: "هذه الوحدة موجودة في التنقل والبنية، وسير عملها الإنتاجي مخطط وغير متاح بعد.",
    browse: "تصفح كل الوحدات", connected: "الوحدات المرتبطة", viewDirectory: "عرض الدليل",
  },
} as const

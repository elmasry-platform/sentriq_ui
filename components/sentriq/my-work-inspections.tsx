"use client"
// My Work: the inspector's open work in the order to do it. UI only, mock only: rows come from the caller (a v_inspections-shaped mock for now).
import Link from "next/link"
import { buildMyWork, type MyWorkRow } from "@/lib/inspections/my-work"
import { myWorkWords } from "@/lib/sentriq/my-work-i18n"
import { formatDate, formatNumber, type Language } from "@/lib/sentriq/format"
import { runHref } from "@/lib/sentriq/routes"

export function MyWorkInspections({ rows, assigneeId, language, now }: { rows: MyWorkRow[]; assigneeId: string; language: Language; now?: Date }) {
  const t = myWorkWords[language]
  const groups = buildMyWork(rows, assigneeId, now)
  const total = groups.reduce((n, g) => n + g.items.length, 0)
  return <section className="insp-todo" dir={language === "ar" ? "rtl" : "ltr"} aria-label={t.title}>
    <h2>{t.title} <span className="insp-todo-count">{formatNumber(total, language)}</span></h2>
    {total === 0 && <p className="insp-todo-empty">{t.empty}</p>}
    {groups.map((group) => <div key={group.group} className="insp-todo-group">
      <h3 className={group.group === "overdue" ? "is-overdue" : undefined}>{t[group.group]} <span>{formatNumber(group.items.length, language)}</span></h3>
      <ul>{group.items.map((item) => <li key={item.id} className={`insp-todo-card${item.group === "overdue" ? " is-overdue" : ""}`}>
        <div className="insp-todo-main">
          <strong>{item.template_title}</strong>
          <span>{item.site_name}</span>
          <small className={item.group === "overdue" ? "ux-overdue-note" : undefined}>{item.group === "overdue" ? (item.daysLate === 1 ? t.lateOne : t.lateMany.replace("{n}", formatNumber(item.daysLate, language))) : item.due_at ? t.due.replace("{date}", formatDate(item.due_at, language)) : t.noDue}</small>
          {item.status === "returned" && item.returned_reason && <small className="insp-todo-reason" dir="auto">{t.reason}: {item.returned_reason}</small>}
        </div>
        <Link className={item.action === "fix" ? "button-primary" : "button-outline"} href={runHref(item.id)}>{t[item.action]}</Link>
      </li>)}</ul>
    </div>)}
  </section>
}

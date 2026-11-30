"use client"
// My Work: the inspector's open work in the order to do it. UI only, mock only: rows come from the caller (a v_inspections-shaped mock for now).
import Link from "@/components/sentriq/app-link"
import { buildMyWork, lateText, type MyWorkRow } from "@/lib/inspections/my-work"
import { myWorkWords } from "@/lib/sentriq/my-work-i18n"
import { formatDate, formatNumber, type Language } from "@/lib/sentriq/format"
import { inspectionHref, runHref } from "@/lib/sentriq/routes"
import { expiringNotice } from "@/lib/inspections/messages"

export function MyWorkInspections({ rows, language, now, hrefFor, dueGroups, expiring, hideHeading, disableActions }: {  /** Real portal: there is no real inspection screen yet, so the action button is shown DISABLED (title says why) instead of linking to a local mock page. */ disableActions?: boolean;  /** The page already has the My Work title: leave the section heading (and its count) out. */ hideHeading?: boolean; rows: MyWorkRow[]; language: Language; now?: Date; hrefFor?: (id: string, kind: "run" | "view") => string; dueGroups?: boolean; /** inspection id -> whole days before an unsent submit is removed from this phone (outbox.expiring()). The caller reads it from the outbox. */ expiring?: Record<string, number> }) {
  const t = myWorkWords[language]
  const groups = buildMyWork(rows, now, dueGroups)
  const total = groups.reduce((n, g) => n + g.items.length, 0)
  return <section className="insp-todo" dir={language === "ar" ? "rtl" : "ltr"} aria-label={t.title}>
    {!hideHeading && <h2>{t.title} <span className="insp-todo-count">{formatNumber(total, language)}</span></h2>}
    {total === 0 && <p className="insp-todo-empty">{t.empty}</p>}
    {groups.map((group) => <div key={group.group} className="insp-todo-group">
      <h3 className={group.group === "overdue" ? "is-overdue" : undefined}>{t[group.group]} <span>{formatNumber(group.items.length, language)}</span></h3>
      <ul>{group.items.map((item) => <li key={item.id} className={`insp-todo-card${item.group === "overdue" ? " is-overdue" : ""}`}>
        <div className="insp-todo-main">
          <strong>{item.templateTitle}</strong>
          {item.siteName && <span>{item.siteName}</span>}
          {(item.group === "overdue" || item.dueDate) && <small className={item.group === "overdue" ? "ux-overdue-note" : undefined}>{item.group === "overdue" ? lateText(item.daysLate, language, t, (n) => formatNumber(n, language)) : t.due.replace("{date}", formatDate(`${item.dueDate}T12:00:00`, language))}</small>}
          {disableActions && <small className="platform-muted">{t.unavailable}</small>}
          {expiring?.[item.id] !== undefined && <small className="ux-overdue-note" role="status">{expiringNotice(expiring[item.id], language)}</small>}
          {item.status === "returned" && item.returnedReason && <small className="insp-todo-reason" dir="auto">{t.reason}: {item.returnedReason}</small>}
        </div>
        {disableActions
          ? <button type="button" className={item.action === "fix" ? "button-primary" : "button-outline"} disabled aria-disabled="true" title={t.unavailable}>{t[item.action]}</button>
          : <Link className={item.action === "fix" ? "button-primary" : "button-outline"} href={item.action === "view" ? (hrefFor?.(item.id, "view") ?? inspectionHref(item.id)) : (hrefFor?.(item.id, "run") ?? runHref(item.id))}>{t[item.action]}</Link>}
      </li>)}</ul>
    </div>)}
  </section>
}

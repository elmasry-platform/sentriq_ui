"use client"

// The "To review" section of My Work: inspections waiting at a stage this person may review (review-queue assignedToMe = review-key eligibility, NOT exact assignments; 098b not used). Separate from their own work.
// The Review button is DISABLED with a title: there is no real review screen yet, and a link to a local mock page would pretend it works.
import { myWorkWords, stageText } from "@/lib/sentriq/my-work-i18n"
import { formatNumber, type Language } from "@/lib/sentriq/format"
import type { ReviewTask } from "@/lib/inspections/my-work-load"

export const waitingText = (hours: number, language: Language): string => {
  const t = myWorkWords[language]
  return hours >= 48 ? t.waitingD.replace("{n}", formatNumber(Math.floor(hours / 24), language)) : t.waitingH.replace("{n}", formatNumber(hours, language))
}

export function ReviewTasks({ tasks, language }: { tasks: ReviewTask[]; language: Language }) {
  const t = myWorkWords[language]
  return <section className="insp-todo" dir={language === "ar" ? "rtl" : "ltr"} aria-label={t.reviewTitle}>
    <div className="insp-todo-group">
      <h3>{t.reviewTitle} <span>{formatNumber(tasks.length, language)}</span></h3>
      {tasks.length === 0 && <p className="insp-todo-empty">{t.reviewEmpty}</p>}
      <ul>{tasks.map((task) => <li key={task.id} className="insp-todo-card">
        <div className="insp-todo-main">
          <strong dir="auto">{task.title}</strong>
          <small>{waitingText(task.waitingHours, language)}{task.currentStage ? ` · ${t.stageLabel}: ${stageText(task.currentStage, language)}` : ""}</small>
          <small className="platform-muted">{t.unavailable}</small>
        </div>
        <button type="button" className="button-outline" disabled aria-disabled="true" title={t.unavailable}>{t.review}</button>
      </li>)}</ul>
    </div>
  </section>
}

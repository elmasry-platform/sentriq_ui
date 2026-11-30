"use client"

// The "To review" section of My Work: inspections waiting at a stage this person may review (review-queue assignedToMe = review-key eligibility, NOT exact assignments; 098b not used). Separate from their own work.
// UI only for the Open link (local review page; no real review screen yet).
import Link from "@/components/sentriq/app-link"
import { myWorkWords } from "@/lib/sentriq/my-work-i18n"
import { formatNumber, type Language } from "@/lib/sentriq/format"
import { reviewHref } from "@/lib/sentriq/routes"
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
          <small>{waitingText(task.waitingHours, language)}{task.currentStage ? ` · ${t.stageLabel}: ${task.currentStage}` : ""}</small>
        </div>
        <Link className="button-outline" href={reviewHref(task.id)}>{t.review}</Link>
      </li>)}</ul>
    </div>
  </section>
}

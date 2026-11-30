"use client"

// My Work on the real Backend (portal). Pages load until the server sends no next cursor. Mock-tested logic in lib/inspections/my-work-load.ts.
// An error on a later page keeps the pages already loaded, says the list is not complete and offers retry. It never shows "nothing to do" for an error.
import { useEffect, useMemo, useRef, useState } from "react"
import { createBackendClient } from "@/lib/server/client"
import { BACKEND_URL } from "@/lib/portal/supabase"
import { loadMyWork, loadReviewTasks, withoutOwn, type MyWorkLoad, type ReviewTask, type ReviewTasksLoad } from "@/lib/inspections/my-work-load"
import type { MyWorkRow } from "@/lib/inspections/my-work"
import { myWorkWords, listErrorText } from "@/lib/sentriq/my-work-i18n"
import { ReviewTasks } from "@/components/portal/review-tasks"
import { MyWorkInspections } from "@/components/sentriq/my-work-inspections"
import { usePortalLang } from "@/lib/portal/i18n"
import { failMessage } from "@/lib/forms/fail-text"

export function MyWorkReal({ accessToken, tenantId }: { accessToken: string; tenantId: string }) {
  const lang = usePortalLang()
  const t = myWorkWords[lang]
  const tokenRef = useRef(accessToken); tokenRef.current = accessToken
  const langRef = useRef(lang); langRef.current = lang
  const client = useMemo(() => createBackendClient({ baseUrl: BACKEND_URL, getToken: () => tokenRef.current }), [])
  const [rows, setRows] = useState<MyWorkRow[]>([])
  const [load, setLoad] = useState<MyWorkLoad | null>(null)
  const [tick, setTick] = useState(0)
  const [tasks, setTasks] = useState<ReviewTask[]>([])
  const [rload, setRload] = useState<ReviewTasksLoad | null>(null)
  const [rtick, setRtick] = useState(0)
  useEffect(() => {
    let live = true
    setRload(null); setTasks([])
    loadReviewTasks(client, tenantId, (r) => { if (live) setTasks(r) }).then((res) => { if (live) { setTasks(res.rows); setRload(res) } })
    return () => { live = false }
  }, [client, tenantId, rtick])
  const shownTasks = useMemo(() => withoutOwn(tasks, rows.map((r) => r.id)), [tasks, rows])
  useEffect(() => {
    let live = true
    setLoad(null); setRows([])
    loadMyWork(client, tenantId, "", (r) => { if (live) setRows(r) }).then((res) => { if (live) { setRows(res.rows); setLoad(res) } })
    return () => { live = false }
  }, [client, tenantId, tick])
  const n = String(rows.length)
  return <div dir={lang === "ar" ? "rtl" : "ltr"}>
    {load === null && <p className="platform-muted" role="status" dir="auto">{t.loading.replace("{n}", n)}</p>}
    {load?.phase === "error" && <div className="inspection-alert" role="alert" dir="auto">
      <p>{rows.length ? t.loadFailed.replace("{n}", n) : t.loadFailedNone}</p>
      {load.failure && <p>{listErrorText(load.failure, lang, failMessage(load.failure as never, lang))}</p>}
      <button type="button" className="button-outline" onClick={() => setTick((x) => x + 1)}>{t.retry}</button>
    </div>}
    {(load !== null || rows.length > 0) && !(load?.phase === "error" && rows.length === 0) && <MyWorkInspections rows={rows} language={lang} hideHeading disableActions />}
    {rload === null && <p className="platform-muted" role="status" dir="auto">{t.reviewLoading.replace("{n}", String(tasks.length))}</p>}
    {rload?.phase === "error" && <div className="inspection-alert" role="alert" dir="auto">
      <p>{tasks.length ? t.reviewFailed : t.reviewFailedNone}</p>
      {rload.failure && <p>{listErrorText(rload.failure, lang, failMessage(rload.failure as never, lang))}</p>}
      <button type="button" className="button-outline" onClick={() => setRtick((x) => x + 1)}>{t.retry}</button>
    </div>}
    {(rload !== null && !(rload.phase === "error" && tasks.length === 0)) && <ReviewTasks tasks={shownTasks} language={lang} />}
  </div>
}

import { isWaitCode } from "./server-contract.ts"
import { syncWaitPlan } from "./sync-contract.ts"

// Timed resend for entries that got a wait code. Mock runner only: no real adapter exists. Each entry (key = inspection id) has its own timer and count,
// so a 429 on one inspection never delays another. An entry that gets a wait code stays queued: it is never blocked and never counted as stuck.
export const MAX_WAIT_ATTEMPTS = 8
const STATUS_BY_CODE: Record<string, number> = { rate_limited: 429, sync_log_cap_reached: 429, busy_retry: 503, form_locked_try_again: 503, database_error: 502, database_timeout: 504 }
/** Delay before the next try, or undefined when auto retry should stop (the entry stays queued and the person can press Retry now). */
export function waitDelayMs(code: string | undefined, attempt: number, retryAfter?: string | null): number | undefined {
  if (!isWaitCode(code) || attempt > MAX_WAIT_ATTEMPTS) return undefined
  const plan = syncWaitPlan(STATUS_BY_CODE[code!] ?? 429, retryAfter, attempt)
  return plan.action === "wait" ? plan.delayMs : undefined
}
export type Timers = { set: (fn: () => void, ms: number) => unknown; clear: (id: unknown) => void }
const realTimers: Timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) }
export function createWaitResender(timers: Timers = realTimers) {
  const pending = new Map<string, unknown>(), attempts = new Map<string, number>()
  /** Plan the next try for one entry. Returns the delay in ms, or undefined when it gave up (nothing is scheduled). */
  const schedule = (key: string, code: string | undefined, run: () => void, retryAfter?: string | null): number | undefined => {
    const t = pending.get(key); if (t !== undefined) timers.clear(t)
    const attempt = (attempts.get(key) ?? 0) + 1
    attempts.set(key, attempt); pending.delete(key)
    const delay = waitDelayMs(code, attempt, retryAfter)
    if (delay === undefined) return undefined
    pending.set(key, timers.set(() => { pending.delete(key); run() }, delay))
    return delay
  }
  const cancel = (key: string) => { const t = pending.get(key); if (t !== undefined) timers.clear(t); pending.delete(key); attempts.delete(key) }
  return { schedule, cancel, attempts: (key: string) => attempts.get(key) ?? 0, isWaiting: (key: string) => pending.has(key) }
}

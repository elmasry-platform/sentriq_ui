import { arMinutes } from "./ar-plural.ts"
import { CLOCK_SKEW_FLAG_MINUTES } from "./policy.ts"
/** Device time minus server time, in whole minutes (positive = the device clock is ahead). NaN-safe: bad input gives undefined. */
export function skewMinutes(deviceIso: string | undefined, serverIso: string | undefined): number | undefined {
  if (!deviceIso || !serverIso) return undefined
  const d = Date.parse(deviceIso), s = Date.parse(serverIso)
  return Number.isFinite(d) && Number.isFinite(s) ? Math.round((d - s) / 60000) : undefined
}
export const isSkewed = (minutes: number | undefined, limit = CLOCK_SKEW_FLAG_MINUTES) => minutes !== undefined && Math.abs(minutes) > limit
export const skewNote = (minutes: number, lang: "en" | "ar"): string => {
  const n = Math.abs(minutes), ahead = minutes > 0
  return lang === "ar" ? `ساعة الجهاز ${ahead ? "متقدمة" : "متأخرة"} بمقدار ${arMinutes(n)} عن وقت الخادم. للعلم فقط.` : `The device clock was ${n} min ${ahead ? "ahead of" : "behind"} server time. For information only.`
}

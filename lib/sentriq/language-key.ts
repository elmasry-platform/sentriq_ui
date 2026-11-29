/** One language choice for the whole demo: landing, /login, 404, /app and /portal.
 *  English is the default. Two storage keys already exist (landing and portal use one, /app uses the other), so both are kept in step. */
export type Lang = "en" | "ar"
export const LANG_KEYS = ["sentriq-portal-lang", "sentriq-demo-language"] as const
export const isLang = (v: unknown): v is Lang => v === "en" || v === "ar"

type Store = { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void }

/** The saved choice. The /app key wins when the two differ (an old visit). English when nothing is saved. */
export function pickLanguage(store: Pick<Store, "getItem">): Lang {
  const [portal, demo] = LANG_KEYS.map((k) => { try { return store.getItem(k) } catch { return null } })
  return isLang(demo) ? demo : isLang(portal) ? portal : "en"
}
export function saveLanguage(store: Pick<Store, "setItem">, lang: Lang) {
  for (const k of LANG_KEYS) { try { store.setItem(k, lang) } catch { /* private mode: the choice lasts for this page only */ } }
}
export function applyLanguage(root: { lang: string; dir: string }, lang: Lang) { root.lang = lang; root.dir = lang === "ar" ? "rtl" : "ltr" }

/** Runs in <head> before first paint on every page: sets <html lang dir> from the saved choice, and makes any later write to one key (landing toggle, /app toggle) write both. Plain string so it can run before React. */
export const LANGUAGE_SCRIPT = `try{var K=${JSON.stringify(LANG_KEYS)},s=window.localStorage,P=Storage.prototype,o=P.setItem,e=document.documentElement;function ok(v){return v==="en"||v==="ar"}function ap(v){e.lang=v;e.dir=v==="ar"?"rtl":"ltr"}var a=s.getItem(K[0]),b=s.getItem(K[1]),v=ok(b)?b:ok(a)?a:null;if(v){if(a!==v)o.call(s,K[0],v);if(b!==v)o.call(s,K[1],v);ap(v)}P.setItem=function(k,x){o.call(this,k,x);if(this===s&&(k===K[0]||k===K[1])&&ok(x)){o.call(this,k===K[0]?K[1]:K[0],x);ap(x)}}}catch(_){}`

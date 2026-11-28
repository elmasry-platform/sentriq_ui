/** Demo and real data never share storage. Under /demo every key gets the prefix "sentriq-demo:" and only that prefix is ever cleared there.
 *  Outside /demo the plain browser storage is used, untouched. The page path is read on every call, so a soft navigation between /demo and /app switches at once. */
export const DEMO_PREFIX = "sentriq-demo:"
export const isDemoPath = (path?: string): boolean => { const p = path ?? (typeof location === "undefined" ? "" : location.pathname); return p === "/demo" || p.startsWith("/demo/") }

/** A Storage that reads and writes only keys with the prefix, and hides the prefix. */
export function prefixed(base: Storage, prefix = DEMO_PREFIX): Storage {
  const own = (): string[] => { const out: string[] = []; for (let i = 0; i < base.length; i++) { const k = base.key(i); if (k && k.startsWith(prefix)) out.push(k) } return out }
  return {
    get length() { return own().length },
    key: (i: number) => { const k = own()[i]; return k === undefined ? null : k.slice(prefix.length) },
    getItem: (k: string) => base.getItem(prefix + k),
    setItem: (k: string, v: string) => base.setItem(prefix + k, v),
    removeItem: (k: string) => base.removeItem(prefix + k),
    clear: () => { own().forEach((k) => base.removeItem(k)) },
  } as Storage
}
/** The storage the mock repositories use. undefined when there is no browser storage. */
export function appLocal(): Storage | undefined {
  if (typeof localStorage === "undefined") return undefined
  return isDemoPath() ? prefixed(localStorage) : localStorage
}
export function appSession(): Storage | undefined {
  if (typeof sessionStorage === "undefined") return undefined
  return isDemoPath() ? prefixed(sessionStorage) : sessionStorage
}
/** IndexedDB name for evidence files: separate under /demo. */
export const evidenceDbName = (base: string): string => (isDemoPath() ? DEMO_PREFIX + base : base)
/** Demo reset: remove only the demo prefix, in both stores. Real keys (outbox, wipe flags, ...) are never touched. */
export function resetDemoPrefix(local: Pick<Storage, "length" | "key" | "removeItem">, session: Pick<Storage, "length" | "key" | "removeItem">, keep: (key: string) => boolean = (k) => /lang/i.test(k)) {
  for (const store of [local, session]) {
    const keys: string[] = []
    for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && k.startsWith(DEMO_PREFIX) && !keep(k.slice(DEMO_PREFIX.length))) keys.push(k) }
    keys.forEach((k) => store.removeItem(k))
  }
}

import test from "node:test"
import assert from "node:assert/strict"
import { rpc, select, getCapabilities, ApiError, PORTAL_TIMEOUT_MS, setPortalTimeoutForTest } from "./api.ts"
import { friendlyError } from "./errors.ts"
import { COPY } from "./copy.ts"

const realFetch = globalThis.fetch
const hang = () => { globalThis.fetch = ((_u: unknown, init?: RequestInit) => new Promise((_, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("abort"))))) as typeof fetch }

test("the portal limit is 20 s", () => assert.equal(PORTAL_TIMEOUT_MS, 20000))
test("a hanging Supabase rpc, select and backend call end as request_timeout (no endless loader)", async () => {
  setPortalTimeoutForTest(20); hang()
  try {
    for (const call of [() => rpc("x", {}, "tok"), () => select("v_memberships", {}, "tok"), () => getCapabilities("tok", "t")]) {
      await assert.rejects(call, (e) => e instanceof ApiError && e.message === "request_timeout" && e.status === 0)
    }
  } finally { globalThis.fetch = realFetch; setPortalTimeoutForTest(PORTAL_TIMEOUT_MS) }
})
test("a network error is request_offline", async () => {
  globalThis.fetch = (async () => { throw new TypeError("net") }) as typeof fetch
  try { await assert.rejects(() => rpc("x", {}, "tok"), (e) => e instanceof ApiError && e.message === "request_offline") } finally { globalThis.fetch = realFetch }
})
test("timeout and offline have plain EN and AR text", () => {
  assert.match(friendlyError("request_timeout"), /too long/i)
  assert.match(friendlyError("request_offline"), /No connection/i)
  for (const k of ["err.timeout", "err.offline"] as const) { assert.ok(COPY.en[k].length > 5); assert.match(COPY.ar[k], /[\u0600-\u06FF]/) }
})

"use client"

import { useCallback, useEffect, useState } from "react"
import { createIndexedDbBlobStore, wipeAllFiles, wipeOtherUsersFiles } from "@/lib/inspections/blob-store"
import { chainCleanup, cleanupForSession, signOutAnyway } from "@/lib/inspections/pending-wipe"
import { wipeOtherUsers } from "@/lib/inspections/outbox"
import { getSupabase } from "./supabase"

export interface PortalSession {
  accessToken: string
  userId: string
  email: string
}

/** Called with every known session state. Steps are chained and awaited in order; the runner waits for them before it restores files. */
function cleanDevice(userId?: string) {
  void chainCleanup(() => cleanupForSession({ userId, kv: localStorage, wipeAll: () => wipeAllFiles(createIndexedDbBlobStore()), wipeOthers: (id) => wipeOtherUsersFiles(createIndexedDbBlobStore(), id) }))
}

export function usePortalSession() {
  const [session, setSession] = useState<PortalSession | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    getSupabase().auth.getSession().then(({ data }) => {
      if (!active) return
      if (data.session) { wipeOtherUsers(data.session.user.id); cleanDevice(data.session.user.id) } else cleanDevice()
      setSession(data.session ? { accessToken: data.session.access_token, userId: data.session.user.id, email: data.session.user.email ?? "" } : null)
      setLoading(false)
    })
    const { data: sub } = getSupabase().auth.onAuthStateChange((_event, s) => {
      if (s) { wipeOtherUsers(s.user.id); cleanDevice(s.user.id) }
      else if (_event === "SIGNED_OUT") { void chainCleanup(() => wipeAllFiles(createIndexedDbBlobStore())) } // also covers an expired session
      setSession(s ? { accessToken: s.access_token, userId: s.user.id, email: s.user.email ?? "" } : null)
    })
    return () => { active = false; sub.subscription.unsubscribe() }
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await getSupabase().auth.signInWithPassword({ email, password })
    if (error) throw new Error("invalid_credentials")
  }, [])

  const signOut = useCallback(async (options?: { anyway?: boolean }) => {
    if (options?.anyway) { await signOutAnyway(localStorage, async () => { const { error } = await getSupabase().auth.signOut(); if (error) throw error }); cleanDevice(); return } // mark set only after the sign out worked; the wipe runs while there is no session
    // Saved photos and files go first and the wait is real: on a shared phone they must not stay for the next person. A failure is thrown to the caller, who tells the user.
    await wipeAllFiles(createIndexedDbBlobStore())
    await getSupabase().auth.signOut()
  }, [])

  return { session, loading, signIn, signOut }
}

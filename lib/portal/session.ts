"use client"

import { useCallback, useEffect, useState } from "react"
import { createIndexedDbBlobStore, wipeAllFiles, wipeOtherUsersFiles } from "@/lib/inspections/blob-store"
import { wipeOtherUsers } from "@/lib/inspections/outbox"
import { getSupabase } from "./supabase"

export interface PortalSession {
  accessToken: string
  userId: string
  email: string
}

function wipeOtherFilesSafely(userId: string) {
  try { void wipeOtherUsersFiles(createIndexedDbBlobStore(), userId).catch((e) => console.error("could not wipe other users' saved files", e)) } catch (e) { console.error("saved files store unavailable", e) }
}

export function usePortalSession() {
  const [session, setSession] = useState<PortalSession | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    getSupabase().auth.getSession().then(({ data }) => {
      if (!active) return
      if (data.session) { wipeOtherUsers(data.session.user.id); wipeOtherFilesSafely(data.session.user.id) }
      setSession(data.session ? { accessToken: data.session.access_token, userId: data.session.user.id, email: data.session.user.email ?? "" } : null)
      setLoading(false)
    })
    const { data: sub } = getSupabase().auth.onAuthStateChange((_event, s) => {
      if (s) { wipeOtherUsers(s.user.id); wipeOtherFilesSafely(s.user.id) }
      else if (_event === "SIGNED_OUT") { void wipeAllFiles(createIndexedDbBlobStore()).catch((e) => console.error("could not wipe saved files after sign out", e)) } // also covers an expired session
      setSession(s ? { accessToken: s.access_token, userId: s.user.id, email: s.user.email ?? "" } : null)
    })
    return () => { active = false; sub.subscription.unsubscribe() }
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await getSupabase().auth.signInWithPassword({ email, password })
    if (error) throw new Error("invalid_credentials")
  }, [])

  const signOut = useCallback(async () => {
    // Saved photos and files go first and the wait is real: on a shared phone they must not stay for the next person. A failure is thrown to the caller, who tells the user.
    await wipeAllFiles(createIndexedDbBlobStore())
    await getSupabase().auth.signOut()
  }, [])

  return { session, loading, signIn, signOut }
}

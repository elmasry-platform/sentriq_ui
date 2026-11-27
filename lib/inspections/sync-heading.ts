export type SyncHeadingState = "draft" | "queued" | "syncing" | "submitted" | "conflict" | "blocked"
/** Which heading string the sent-screen uses. A queued entry is never "submitted" (brief C2-1). */
export const syncHeadingKey = (state: SyncHeadingState): "submitted" | "queuedTitle" | "submitting" | "conflict" | "blockedMsg" =>
  state === "submitted" ? "submitted" : state === "queued" ? "queuedTitle" : state === "syncing" ? "submitting" : state === "conflict" ? "conflict" : "blockedMsg"

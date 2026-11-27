export type SyncHeadingState = "draft" | "queued" | "syncing" | "submitted" | "conflict" | "blocked"
/** Which heading string the sent-screen uses. A queued entry is never "submitted" (brief C2-1). */
export const syncHeadingKey = (state: SyncHeadingState): "submitted" | "queuedTitle" | "submitting" | "conflict" | "blockedTitle" =>
  state === "submitted" ? "submitted" : state === "queued" ? "queuedTitle" : state === "syncing" ? "submitting" : state === "conflict" ? "conflict" : "blockedTitle"

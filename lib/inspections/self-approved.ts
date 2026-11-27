/** UI stand-in for the "self-approved" stamp (SAM-4). The server decides who may self-approve; this only labels a decision made by the person who submitted the record. */
export const isSelfApproved = (entry: { decision: string; actorId: string }, inspectorId: string): boolean => entry.decision === "approved" && entry.actorId === inspectorId
export const selfApprovedText = (language: "en" | "ar"): string => (language === "ar" ? "اعتماد ذاتي" : "Self-approved")

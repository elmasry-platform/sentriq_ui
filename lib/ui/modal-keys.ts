// Pure helpers for modal keyboard rules (tested without a browser).

/** Tab trap: index to focus when Tab would leave the first or last item, or null to let the browser move on. */
export function trapTarget(count: number, activeIndex: number, shift: boolean): number | null {
  if (count <= 0) return null
  if (activeIndex < 0) return shift ? count - 1 : 0 // focus is outside the modal: pull it back in
  if (shift && activeIndex === 0) return count - 1
  if (!shift && activeIndex === count - 1) return 0
  return null
}

/** Escape closes the screen only when no smaller dialog on top is open (that one handles its own Escape). */
export function escapeClosesScreen(key: string, nestedDialogOpen: boolean, defaultPrevented: boolean): boolean {
  return key === "Escape" && !nestedDialogOpen && !defaultPrevented
}

/** Close with the unsaved check: with unsaved edits, save first and close only if the save worked. Never drops edits. */
export function closeWithSave(saved: boolean, save: () => boolean): "close" | "stay" {
  if (saved) return "close"
  return save() ? "close" : "stay"
}

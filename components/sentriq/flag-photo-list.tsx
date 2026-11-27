import { photoStatusText, type PhotoStatus } from "@/lib/inspections/messages"
type Photo = { name: string; size: number; status: PhotoStatus }
/** Photos that belong to one finding. showStatus=false on saved findings: their files are not kept on the device yet, so no state is claimed. The status is text, not only colour. Used in the flag modal, the review and the findings view. */
export function FlagPhotoList({ photos, language, onRemove, showStatus = true }: { photos: Photo[]; language: "en" | "ar"; onRemove?: (index: number) => void; showStatus?: boolean }) {
  if (photos.length === 0) return null
  return <ul className="runner-flag-photos" aria-label={language === "ar" ? "صور الملاحظة" : "Photos of this finding"}>{photos.map((p, i) => <li key={`${p.name}${i}`} className={`is-${p.status}`}>
    <span dir="auto" className="runner-photo-name">{p.name}</span>
    {showStatus && <span className="runner-badge" role="status">{photoStatusText(p.status, language)}</span>}
    {onRemove && <button type="button" className="button-outline" aria-label={`${language === "ar" ? "حذف" : "Remove"}: ${p.name}`} onClick={() => onRemove(i)}>×</button>}
  </li>)}</ul>
}

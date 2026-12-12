// Shown when a tab has nothing to list (for this person's companies / the company switcher).
// Database set-up problems are shown separately by the ConnStatus banner.
export default function Empty({ label }: { label?: string }) {
  return (
    <div className="empty">
      Nothing here yet{label ? ` — no ${label} to show.` : '.'}
    </div>
  )
}

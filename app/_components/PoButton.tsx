'use client'
import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { setPoNeededAction } from '@/app/po/actions'

// One tap: "No PO needed" (reminders stop) or "Undo".
export default function PoButton({ id, project, skipped }: { id: number; project: string; skipped: boolean }) {
  const [busy, start] = useTransition()
  const router = useRouter()
  return (
    <button type="button" className={skipped ? 'linkbtn' : 'btn ghost sm'} disabled={busy} style={{ whiteSpace: 'nowrap' }}
      aria-label={skipped ? `Undo: ${project} needs a PO` : `No PO needed for ${project}`}
      onClick={() => start(async () => {
        const r = await setPoNeededAction(id, skipped).catch(() => ({ ok: false, error: 'No connection. Try again.' }))
        if (!r.ok) window.alert(r.error)
        router.refresh()
      })}>
      {busy ? 'Saving…' : skipped ? 'Undo' : 'No PO needed'}
    </button>
  )
}

'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { syncNowAction } from '@/app/sync/actions'

// Owner-only "Sync now" — pulls the Google Sheets into the app straight away.
export default function SyncButton() {
  const [busy, start] = useTransition()
  const [msg, setMsg] = useState('')
  const router = useRouter()
  return (
    <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <button type="button" className="btn ghost" disabled={busy} onClick={() => start(async () => {
        setMsg('')
        const r = await syncNowAction()
        setMsg(r.sources.map(s => s.ok ? `${s.name}: +${s.added} ~${s.updated} −${s.removed}` : `${s.name}: ${s.error}`).join(' · '))
        router.refresh()
      })}>{busy ? 'Syncing…' : '↻ Sync now'}</button>
      {msg ? <span className="rt-sub">{msg}</span> : null}
    </span>
  )
}

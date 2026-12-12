'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Avatar from '@/app/_components/Avatar'
import { COMPANIES, EDITABLE_TABS, TAB_LIST, type TabKey } from '@/lib/permissions'
import { resetPasswordAction, saveAccessAction, setStatusAction, type AdminResult } from './actions'

export type CardUser = {
  id: number
  username: string
  display_name: string
  status: 'pending' | 'active' | 'disabled'
  is_owner: boolean
  perms: Record<string, string>
  companies: string[]
  must_change_password: boolean
  photo?: string
  last_login_at: string | null
  created_at: string
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' }) : 'never')

export default function UserCard({ user }: { user: CardUser }) {
  const [open, setOpen] = useState(user.status === 'pending')
  const [perms, setPerms] = useState<Record<string, string>>(user.perms)
  const [cos, setCos] = useState<string[]>(user.companies)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [temp, setTemp] = useState('')
  const [busy, start] = useTransition()
  const router = useRouter()

  const run = (fn: () => Promise<AdminResult>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return
    setMsg(null)
    start(async () => {
      const r = await fn()
      setMsg({ ok: r.ok, text: r.ok ? (r.message || 'Done.') : (r.error || 'Something went wrong.') })
      if (r.temp) setTemp(r.temp)
      if (r.ok) router.refresh()
    })
  }

  const setLevel = (tab: TabKey, level: string) => setPerms(p => {
    const n = { ...p }
    if (level === 'none') delete n[tab]; else n[tab] = level
    return n
  })
  const toggleCo = (k: string) => setCos(c => (c.includes(k) ? c.filter(x => x !== k) : [...c, k]))

  const tabCount = Object.keys(user.perms).length
  const coLabels = COMPANIES.filter(c => (user.is_owner ? true : user.companies.includes(c.key))).map(c => c.label)

  return (
    <div className={`ucard ${user.status}`}>
      <div className="ucard-top">
        <Avatar name={user.display_name} url={user.photo} size={72} />
        <p className="ucard-name">{user.display_name}</p>
        <p className="ucard-user">@{user.username}</p>
        <div className="ucard-pills">
          {user.is_owner ? <span className="pill approved">Owner</span>
            : user.status === 'pending' ? <span className="pill pending">New sign-up</span>
            : user.status === 'disabled' ? <span className="pill rejected">Disabled</span>
            : <span className="pill active">Active</span>}
          {user.must_change_password ? <span className="pill draft">Temp password</span> : null}
        </div>
        <p className="ucard-meta">
          {coLabels.length ? coLabels.join(' + ') : 'No company'} · {user.is_owner ? 'All tabs' : `${tabCount} tab${tabCount === 1 ? '' : 's'}`}
        </p>
        <p className="ucard-meta faint">
          {user.status === 'pending' ? `Signed up ${when(user.created_at)}` : `Last login ${when(user.last_login_at)}`}
        </p>
      </div>

      {!user.is_owner ? (
        <div className="ucard-actions">
          {user.status !== 'pending' ? (
            <button className="btn ghost sm" type="button" onClick={() => setOpen(o => !o)}>{open ? 'Close' : 'Access'}</button>
          ) : null}
          {user.status === 'active' ? (
            <button className="btn ghost sm" type="button" disabled={busy}
              onClick={() => run(() => resetPasswordAction(user.id), `Reset ${user.display_name}'s password? They will get a temporary one.`)}>
              Reset password
            </button>
          ) : null}
          {user.status === 'disabled' ? (
            <button className="btn ghost sm" type="button" disabled={busy} onClick={() => run(() => setStatusAction(user.id, 'active'))}>Enable</button>
          ) : (
            <button className="btn danger sm" type="button" disabled={busy}
              onClick={() => run(() => setStatusAction(user.id, 'disabled'), `Disable ${user.display_name}? They will be logged out and cannot log in.`)}>
              Disable
            </button>
          )}
        </div>
      ) : null}

      {temp ? (
        <div className="banner info" style={{ margin: '12px 0 0' }}>
          Temporary password for <b>@{user.username}</b>: <code className="temp">{temp}</code><br />
          Send it to them. They must change it when they log in. It won&apos;t be shown again.
        </div>
      ) : null}

      {open && !user.is_owner ? (
        <div className="ucard-edit">
          <p className="rowlabel">Companies</p>
          <div className="chips">
            {COMPANIES.map(c => (
              <label key={c.key} className={`chip tick ${cos.includes(c.key) ? 'on' : ''}`}>
                <input type="checkbox" checked={cos.includes(c.key)} onChange={() => toggleCo(c.key)} /> {c.label}
              </label>
            ))}
          </div>

          <p className="rowlabel" style={{ marginTop: 14 }}>Tabs</p>
          <table className="permtbl">
            <thead><tr><th></th><th>None</th><th>View</th><th>Edit</th></tr></thead>
            <tbody>
              {TAB_LIST.map(t => {
                const cur = perms[t.key] ?? 'none'
                const editable = EDITABLE_TABS.includes(t.key)
                return (
                  <tr key={t.key}>
                    <td>{t.label}{t.key === 'approvals' ? <small> (can&apos;t approve)</small> : null}</td>
                    {(['none', 'view', 'edit'] as const).map(l => (
                      <td key={l}>
                        {l === 'edit' && !editable ? <span className="faint">—</span> : (
                          <input type="radio" name={`p-${user.id}-${t.key}`} checked={cur === l}
                            onChange={() => setLevel(t.key, l)} aria-label={`${t.label} ${l}`} />
                        )}
                      </td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>

          <div className="btnrow" style={{ marginTop: 12 }}>
            {user.status === 'pending' ? (
              <button className="btn" type="button" disabled={busy} onClick={() => run(() => saveAccessAction(user.id, perms, cos, true))}>✅ Approve</button>
            ) : (
              <button className="btn" type="button" disabled={busy} onClick={() => run(() => saveAccessAction(user.id, perms, cos))}>Save access</button>
            )}
          </div>
        </div>
      ) : null}

      {msg ? <p className={msg.ok ? 'login-ok' : 'login-error'}>{msg.text}</p> : null}
    </div>
  )
}

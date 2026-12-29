'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { saveMoveAction, removeMoveAction } from '@/app/materials/actions'

type Stock = { name: string; full: number; half: number; partial: number }
type Line = { item: string; other: boolean; full: string; half: string; partial: string }
const blank = (): Line => ({ item: '', other: false, full: '', half: '', partial: '' })
const newBatch = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
const OTHER = '__other__'
const left = (s?: Stock) => (s ? [s.full && `${s.full} full`, s.half && `${s.half} half`, s.partial && `${s.partial} part`].filter(Boolean).join(', ') || 'none' : 'none')

// "Move in" / "Move out" buttons → one form, several items at a time.
export default function MaterialForm({ items, stock, places, staff, me, today }: {
  items: string[]; stock: Stock[]; places: string[]; staff: string[]; me: string; today: string
}) {
  const [dir, setDir] = useState<'in' | 'out' | null>(null)
  const [batch, setBatch] = useState('')
  const [lines, setLines] = useState<Line[]>([blank()])
  const [date, setDate] = useState(today)
  const [place, setPlace] = useState('')
  const [who, setWho] = useState(me)
  const [remark, setRemark] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [busy, start] = useTransition()
  const router = useRouter()
  const inStore = new Map(stock.map(s => [s.name, s]))

  const open = (d: 'in' | 'out') => {
    setDir(d); setBatch(newBatch()); setLines([blank()]); setDate(today); setPlace(''); setRemark(''); setError(''); setSaved('')
  }
  const set = (i: number, patch: Partial<Line>) => setLines(ls => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  // Moving out: only what the store has. Moving in: every item.
  const choices = dir === 'out' ? items.filter(n => { const s = inStore.get(n); return s && (s.full > 0 || s.half > 0 || s.partial > 0) }) : items

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!dir) return
    setError('')
    start(async () => {
      try {
        const r = await saveMoveAction({
          batch, dir, date, place, staff: who, remark,
          lines: lines.map(l => ({ item: l.item, full: Number(l.full || 0), half: Number(l.half || 0), partial: Number(l.partial || 0) })),
        })
        if (!r.ok) { setError(r.error || 'Could not save.'); return }
        setSaved(`Saved: ${lines.length} item${lines.length === 1 ? '' : 's'} moved ${dir}. The stock list is updated.`)
        setDir(null)
        router.refresh()
      } catch { setError('No connection. Press Save again; it will not be counted twice.') }
    })
  }

  return (
    <>
      <div className="btnrow" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className="btn" onClick={() => open('in')}>⬇ Move in</button>
        <button type="button" className="btn" onClick={() => open('out')}>⬆ Move out</button>
        {saved ? <span className="login-ok" role="status" style={{ margin: 0 }}>{saved}</span> : null}
      </div>
      {dir && (
        <div className="modal-backdrop" role="presentation">
          <form className="modal" onSubmit={submit} aria-label={dir === 'in' ? 'Move material in' : 'Move material out'}>
            <p className="modal-title">{dir === 'in' ? '⬇ Move in to store' : '⬆ Move out of store'}</p>

            {lines.map((l, i) => (
              <div className="mv-line" key={i}>
                <label className="fld">
                  <span>Item {lines.length > 1 ? i + 1 : ''}{l.item && !l.other ? <em> · in store: {left(inStore.get(l.item))}</em> : null}</span>
                  <select className="login-input" required value={l.other ? OTHER : l.item}
                    onChange={e => set(i, e.target.value === OTHER ? { other: true, item: '' } : { other: false, item: e.target.value })}>
                    <option value="">Choose item…</option>
                    {choices.map(n => <option key={n} value={n}>{n}</option>)}
                    {dir === 'in' ? <option value={OTHER}>Other (not on the list)</option> : null}
                  </select>
                </label>
                {l.other ? <input className="login-input" style={{ marginTop: 6 }} placeholder="Item name" aria-label="Item name" maxLength={60} required value={l.item} onChange={e => set(i, { item: e.target.value })} /> : null}
                <div className="mv-qty">
                  {([['full', 'Full cans'], ['half', 'Half cans'], ['partial', 'Part cans']] as const).map(([k, label]) => (
                    <label className="fld" key={k}><span>{label}</span>
                      <input className="login-input" type="number" inputMode="numeric" min={0} max={999} step={1} placeholder="0" value={l[k]} onChange={e => set(i, { [k]: e.target.value })} />
                    </label>
                  ))}
                </div>
                {lines.length > 1 ? <button type="button" className="linkbtn faint" onClick={() => setLines(ls => ls.filter((_, j) => j !== i))}>Remove this item</button> : null}
              </div>
            ))}
            {lines.length < 30 ? <button type="button" className="linkbtn" style={{ marginTop: 10 }} onClick={() => setLines(ls => [...ls, blank()])}>+ Add another item</button> : null}

            <label className="fld"><span>{dir === 'in' ? 'From (site or supplier)' : 'To (site)'}</span>
              <input className="login-input" list="mv-places" required maxLength={100} value={place} onChange={e => setPlace(e.target.value)} placeholder="Pick or type" />
              <datalist id="mv-places">{places.map(p => <option key={p} value={p} />)}{dir === 'in' ? <option value="Supplier" /> : null}<option value="Stock count" /></datalist>
            </label>
            <div className="mv-two">
              <label className="fld"><span>Date</span>
                <input className="login-input" type="date" required max={today} value={date} onChange={e => setDate(e.target.value)} />
              </label>
              <label className="fld"><span>Moved by</span>
                <input className="login-input" list="mv-staff" required maxLength={40} value={who} onChange={e => setWho(e.target.value)} />
                <datalist id="mv-staff">{staff.map(p => <option key={p} value={p} />)}</datalist>
              </label>
            </div>
            <label className="fld"><span>Remark (optional)</span>
              <input className="login-input" maxLength={300} value={remark} onChange={e => setRemark(e.target.value)} />
            </label>

            {error ? <p className="login-error" role="alert">{error}</p> : null}
            <div className="btnrow" style={{ marginTop: 14 }}>
              <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
              <button className="btn ghost" type="button" disabled={busy} onClick={() => setDir(null)}>Cancel</button>
            </div>
          </form>
        </div>
      )}
    </>
  )
}

export function RemoveMove({ id, label }: { id: number; label: string }) {
  const [busy, start] = useTransition()
  const router = useRouter()
  return (
    <button type="button" className="linkbtn faint" disabled={busy} onClick={() => {
      if (!window.confirm(`Remove "${label}"? The stock list will go back to before this move.`)) return
      start(async () => {
        const r = await removeMoveAction(id).catch(() => ({ ok: false, error: 'No connection. Try again.' }))
        if (!r.ok) window.alert(r.error)
        router.refresh()
      })
    }}>{busy ? 'Removing…' : 'Remove'}</button>
  )
}

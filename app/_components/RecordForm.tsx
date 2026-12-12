'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RECORD_FIELDS } from '@/lib/record-fields'
import { saveRecordAction } from '@/app/records/actions'

type Company = { key: string; label: string }
type RecLite = { id: number; title: string; status: string; amount: number; due_date: string | null; notes: string | null; meta: Record<string, any>; company?: string | null }

// "+ Add" (no record) or "Edit" (with a record) → opens a small form in a pop-up.
// Company dropdown is pre-filled; if the person only has one company it's fixed.
export default function RecordForm({ category, companies, record, defaultCompany, addLabel = '+ Add' }: {
  category: string
  companies: Company[]
  record?: RecLite
  defaultCompany?: string
  addLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, start] = useTransition()
  const router = useRouter()
  const fields = RECORD_FIELDS[category] ?? []

  const valueOf = (name: string, meta?: boolean) => {
    if (!record) return ''
    const v = meta ? record.meta?.[name] : (record as any)[name]
    return v == null ? '' : String(v)
  }
  const companyValue = record?.company && companies.some(c => c.key === record.company)
    ? record.company
    : (defaultCompany && companies.some(c => c.key === defaultCompany) ? defaultCompany : companies[0]?.key ?? '')

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    const form = new FormData(e.currentTarget)
    start(async () => {
      const r = await saveRecordAction(form)
      if (!r.ok) { setError(r.error || 'Could not save.'); return }
      setOpen(false)
      router.refresh()
    })
  }

  return (
    <>
      {record?.meta?.sync_key
        ? <span className="rt-sub" title="This row comes from Google Sheets. Change it in the sheet; the app updates every morning.">Sheet</span>
        : record
        ? <button type="button" className="linkbtn" onClick={() => setOpen(true)}>Edit</button>
        : <button type="button" className="btn" onClick={() => setOpen(true)}>{addLabel}</button>}
      {open && (
        <div className="modal-backdrop" onClick={() => !busy && setOpen(false)} role="presentation">
          <form className="modal" onSubmit={submit} onClick={e => e.stopPropagation()}>
            <p className="modal-title">{record ? 'Edit' : 'Add'}</p>
            <input type="hidden" name="_category" value={category} />
            {record ? <input type="hidden" name="_id" value={record.id} /> : null}

            <label className="fld">
              <span>Company</span>
              {companies.length === 1 ? (
                <>
                  <input className="login-input" value={companies[0].label} disabled />
                  <input type="hidden" name="_company" value={companies[0].key} />
                </>
              ) : (
                <select className="login-input" name="_company" defaultValue={companyValue} required>
                  {companies.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
              )}
            </label>

            {fields.map(f => (
              <label className="fld" key={f.name}>
                <span>{f.label}</span>
                {f.type === 'select' ? (
                  <select className="login-input" name={f.name} defaultValue={valueOf(f.name, f.meta) || f.options?.[0]}>
                    {/* keep an old value that isn't in the list (e.g. "overdue") selectable */}
                    {[...new Set([...(f.options ?? []), ...(valueOf(f.name, f.meta) ? [valueOf(f.name, f.meta)] : [])])].map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : f.type === 'textarea' ? (
                  <textarea className="login-input" name={f.name} rows={2} defaultValue={valueOf(f.name, f.meta)} />
                ) : (
                  <input className="login-input" name={f.name} required={f.required}
                    type={f.type === 'number' ? 'number' : f.type}
                    step={f.type === 'number' ? 'any' : undefined}
                    inputMode={f.type === 'number' ? 'decimal' : undefined}
                    defaultValue={valueOf(f.name, f.meta)} />
                )}
              </label>
            ))}

            {error ? <p className="login-error">{error}</p> : null}
            <div className="btnrow" style={{ marginTop: 14 }}>
              <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
              <button className="btn ghost" type="button" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
            </div>
          </form>
        </div>
      )}
    </>
  )
}

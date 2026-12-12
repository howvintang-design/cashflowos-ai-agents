// 👉 This is a normal tab — safe to tweak. Jobs come from the Google Sheet
// "Daily_Project_Timeline" (category 'task', meta.source 'sheet:timeline'); tasks
// typed in the app sit in the same list. Below them: stock + material moves from
// the "HOMICARE INVENTORY SYSTEM" sheet.
import { todayISO, m, type Rec } from '@/lib/records'
import Empty from '@/app/_components/Empty'
import RecordForm from '@/app/_components/RecordForm'
import SyncButton from '@/app/_components/SyncButton'
import { tabContext } from '@/lib/page-context'
import { companyLabel } from '@/lib/permissions'
import { lastSync } from '@/lib/sheet-sync'
import Stat from '@/app/_components/Stat'
import { EQUIP, ownedOf, usageOn, equipText, addDays } from '@/lib/equipment'

export const dynamic = 'force-dynamic'

const myt = (iso: string) => new Date(iso).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export default async function Tasks() {
  const today = todayISO()
  const in7 = addDays(today, 7)
  const { user, rows: all, canEdit, companies, defaultCompany } = await tabContext('tasks')
  const isDone = (r: Rec) => (r.status || '').toLowerCase() === 'done'
  const startOf = (r: Rec) => (r.meta?.start as string) || r.due_date || '9999'

  const tasks = all.filter(r => r.category === 'task')
  const open = tasks.filter(r => !isDone(r)).sort((a, b) => (startOf(a) < startOf(b) ? -1 : 1))
  const done = tasks.filter(isDone).sort((a, b) => ((b.due_date ?? '') < (a.due_date ?? '') ? -1 : 1))
  const rows = [...open, ...done]

  const isOverdue = (r: Rec) => !!r.due_date && r.due_date < today && !isDone(r)
  const overdue = tasks.filter(isOverdue).length
  const upcoming = open.filter(r => startOf(r) >= today && startOf(r) <= in7).length

  const stock = all.filter(r => r.category === 'stock' && r.status !== 'empty')
    .sort((a, b) => String(a.meta?.location).localeCompare(String(b.meta?.location)) || a.title.localeCompare(b.title))
  const moves = all.filter(r => r.category === 'material_move').slice(0, 25) // newest first already
  const owned = ownedOf(all)
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i))
  const plan = days.map(d => ({ d, ...usageOn(all, d) }))
  const dayLabel = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-MY', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
  const sync = user.is_owner ? await lastSync() : null

  return (
    <>
      <div className="ph-row">
        <h1 className="ph">Tasks ✅</h1>
        <span style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>
          {user.is_owner ? <SyncButton /> : null}
          {canEdit ? <RecordForm category="task" companies={companies} defaultCompany={defaultCompany} /> : null}
        </span>
      </div>
      <p className="cap">
        Jobs from the Daily Project Timeline sheet, plus your own to-dos.
        {sync ? <> Last sheet sync: {myt(sync.at)} ({sync.outcome}).</> : null}
      </p>

      <div className="grid">
        <Stat label="Open" value={open.length} />
        <Stat label="Starting in 7 days" value={upcoming} />
        <Stat label="Overdue" value={overdue} yes={overdue > 0} />
        <Stat label="Done" value={done.length} />
      </div>

      {rows.length === 0 ? (
        <Empty label="tasks" />
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              <th>Job / task</th>
              <th>Team</th>
              <th>Start</th>
              <th>End</th>
              <th>Status</th>
              <th>Equipment</th>
              <th>PO</th>
              <th>Company</th>
              {canEdit ? <th></th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => {
              const od = isOverdue(r)
              const status = (r.status || '').toLowerCase()
              const label = od ? 'overdue' : (r.meta?.stage as string) || r.status || '—'
              return (
                <tr key={r.id}>
                  <td data-label="Job / task">{r.title}</td>
                  <td data-label="Team">{m(r, 'owner')}</td>
                  <td data-label="Start">{m(r, 'start')}</td>
                  <td data-label="End" style={od ? { color: 'var(--rust)' } : undefined}>{r.due_date ?? '—'}</td>
                  <td data-label="Status"><span className={`pill ${od ? 'overdue' : status}`}>{label}</span></td>
                  <td data-label="Equipment">{equipText(r) || '—'}</td>
                  <td data-label="PO">{r.meta?.po_no ? <>{r.meta.po_no}<br /><span className="rt-sub">{r.meta.po_status ?? ''}</span></> : '—'}</td>
                  <td data-label="Company">{companyLabel(r.company)}</td>
                  {canEdit ? <td data-label=""><RecordForm category="task" companies={companies} record={r} /></td> : null}
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      <h2 id="equipment" className="ph" style={{ fontSize: 20, marginTop: 28 }}>Equipment allocation 🛠️</h2>
      <p className="cap">
        Next 14 days, from the Compressor / Water Jet / Scaffolding / Ladder columns of the timeline sheet.
        {owned.compressor ? <> You own {owned.compressor} compressors{owned.water_jet ? <> and {owned.water_jet} water jets</> : null}.</> : null}
      </p>
      <table className="tbl">
        <thead>
          <tr><th>Day</th>{EQUIP.map(e => <th key={e.key}>{e.label}</th>)}<th>Jobs on site</th></tr>
        </thead>
        <tbody>
          {plan.map(p => (
            <tr key={p.d}>
              <td data-label="Day">{dayLabel(p.d)}</td>
              {EQUIP.map(e => {
                const own = owned[e.key]
                const over = own !== undefined && p.used[e.key] > own
                return (
                  <td key={e.key} data-label={e.label} style={over ? { color: 'var(--rust)', fontWeight: 600 } : undefined}>
                    {p.used[e.key]}{own !== undefined ? ` / ${own}` : ''}{over ? ' short!' : ''}
                  </td>
                )
              })}
              <td data-label="Jobs on site">
                {p.jobs.length === 0 ? <span className="rt-sub">—</span> : p.jobs.map(j => (
                  <div key={j.id}>{j.title}<span className="rt-sub"> · {(j.meta?.owner as string) || 'no team'}{equipText(j) ? ` · ${equipText(j)}` : ''}</span></div>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="ph" style={{ fontSize: 20, marginTop: 28 }}>Materials 🪣</h2>
      <p className="cap">From the HOMICARE INVENTORY SYSTEM sheet. Cans on hand, and where they moved.</p>

      <div className="dgrid">
        <div className="c5">
          <table className="tbl">
            <thead><tr><th>Item</th><th>Where</th><th>Full</th><th>Half</th><th>Part</th></tr></thead>
            <tbody>
              {stock.length === 0 ? (
                <tr><td colSpan={5} style={{ color: 'var(--ink-faint)' }}>No stock synced yet.</td></tr>
              ) : stock.map(r => (
                <tr key={r.id}>
                  <td data-label="Item">{r.title}</td>
                  <td data-label="Where">{m(r, 'location')}</td>
                  <td data-label="Full">{r.meta?.full || 0}</td>
                  <td data-label="Half">{r.meta?.half || 0}</td>
                  <td data-label="Part">{r.meta?.partial || 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="c7">
          <table className="tbl">
            <thead><tr><th>Date</th><th>Item</th><th>Move</th><th>From → To</th><th>By</th></tr></thead>
            <tbody>
              {moves.length === 0 ? (
                <tr><td colSpan={5} style={{ color: 'var(--ink-faint)' }}>No moves synced yet.</td></tr>
              ) : moves.map(r => (
                <tr key={r.id}>
                  <td data-label="Date">{r.due_date ?? '—'}</td>
                  <td data-label="Item">{r.title}<br /><span className="rt-sub">{m(r, 'qty')}</span></td>
                  <td data-label="Move"><span className={`pill ${r.status === 'in' ? 'paid' : 'pending'}`}>{r.status === 'in' ? 'in' : 'out'}</span></td>
                  <td data-label="From → To">{m(r, 'from')} → {m(r, 'to')}{r.notes ? <><br /><span className="rt-sub">{r.notes}</span></> : null}</td>
                  <td data-label="By">{m(r, 'staff')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

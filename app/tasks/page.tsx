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
import { equipText, addDays } from '@/lib/equipment'
import { mytToday } from '@/lib/deals'
import { stockNow, isEmpty, itemNames, isAppMove, STORE } from '@/lib/materials'
import MaterialForm, { RemoveMove } from '@/app/_components/MaterialForm'
import PoTable from '@/app/_components/PoTable'
import { upcomingPOs } from '@/lib/po'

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
  const rows = open // completed jobs are not shown here

  const isOverdue = (r: Rec) => !!r.due_date && r.due_date < today && !isDone(r)
  const overdue = tasks.filter(isOverdue).length
  const upcoming = open.filter(r => startOf(r) >= today && startOf(r) <= in7).length

  // Sheet stock + every move entered in the app (lib/materials.ts)
  const stockAll = stockNow(all)
  const stock = stockAll.filter(s => !isEmpty(s))
  const allMoves = all.filter(r => r.category === 'material_move')
  const moves = [...allMoves].sort((a, b) => (b.due_date ?? '').localeCompare(a.due_date ?? '') || b.created_at.localeCompare(a.created_at)).slice(0, 25)
  const staffNames = all.find(r => r.category === 'stock_items')?.meta?.staff
  const staff = [...new Set([...(Array.isArray(staffNames) ? staffNames : []), ...allMoves.map(r => r.meta?.staff)].filter(Boolean).map(String))]
  const places = [...new Set(open.filter(r => r.meta?.source === 'sheet:timeline').map(r => r.title))]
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
      </div>

      <PoTable list={upcomingPOs(all, mytToday())} canEdit={canEdit} />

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

      <h2 id="materials" className="ph" style={{ fontSize: 20, marginTop: 28 }}>Materials 🪣</h2>
      <p className="cap">Cans in the store now. Record every move here and the list updates by itself.</p>
      {canEdit ? (
        <div style={{ margin: '0 0 16px' }}>
          <MaterialForm items={itemNames(all)} stock={stockAll.filter(s => s.location === STORE).map(({ name, full, half, partial }) => ({ name, full, half, partial }))}
            places={places} staff={staff} me={user.display_name} today={mytToday()} />
        </div>
      ) : null}

      <div className="dgrid">
        <div className="c5">
          <table className="tbl">
            <thead><tr><th>Item</th><th>Where</th><th>Full</th><th>Half</th><th>Part</th></tr></thead>
            <tbody>
              {stock.length === 0 ? (
                <tr><td colSpan={5} style={{ color: 'var(--ink-faint)' }}>No stock yet.</td></tr>
              ) : stock.map(r => (
                <tr key={r.name + r.location}>
                  <td data-label="Item">{r.name}</td>
                  <td data-label="Where">{r.location}</td>
                  <td data-label="Full">{r.full}</td>
                  <td data-label="Half">{r.half}</td>
                  <td data-label="Part">{r.partial}</td>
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
                <tr><td colSpan={5} style={{ color: 'var(--ink-faint)' }}>No moves yet.</td></tr>
              ) : moves.map(r => (
                <tr key={r.id}>
                  <td data-label="Date">{r.due_date ?? '—'}</td>
                  <td data-label="Item">{r.title}<br /><span className="rt-sub">{m(r, 'qty')}</span></td>
                  <td data-label="Move"><span className={`pill ${r.status === 'in' ? 'paid' : 'pending'}`}>{r.status === 'in' ? 'in' : 'out'}</span></td>
                  <td data-label="From → To">{m(r, 'from')} → {m(r, 'to')}{r.notes ? <><br /><span className="rt-sub">{r.notes}</span></> : null}</td>
                  <td data-label="By">{m(r, 'staff')}{canEdit && isAppMove(r) ? <><br /><RemoveMove id={r.id} label={`${r.title}, ${r.meta?.qty} ${r.status}`} /></> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

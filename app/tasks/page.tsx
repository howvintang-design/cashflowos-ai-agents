// 👉 This is a normal tab — safe to tweak. Jobs come from the Google Sheet
// "Daily_Project_Timeline" (category 'task', meta.source 'sheet:timeline'); tasks
// typed in the app sit in the same list. Materials have their own tab (app/material).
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
    </>
  )
}

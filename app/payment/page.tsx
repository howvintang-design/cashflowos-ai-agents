// 👉 The Payment tab: money still to collect. Two lists only — Pending payment (job
// ongoing / completed) and Yet to start. Fully paid jobs are not listed. The rules
// live in lib/deals.ts, so this always matches the Dashboard.
import { rm, type Rec } from '@/lib/records'
import RecordForm from '@/app/_components/RecordForm'
import { tabContext } from '@/lib/page-context'
import { splitOwed, owedDays, whyNotStarted, type Owed } from '@/lib/deals'
import Stat from '@/app/_components/Stat'

export const dynamic = 'force-dynamic'

const Customer = ({ r }: { r: Rec }) => (
  <>
    <span className="rt-title">{(r.meta?.customer as string) || r.title}</span><br />
    <span className="rt-sub">{(r.meta?.inv_no as string) || ''}{r.meta?.site ? ` · ${String(r.meta.site).slice(0, 50)}` : ''}</span>
  </>
)

export default async function Payment() {
  const { rows, canEdit, companies, defaultCompany } = await tabContext('payment')
  const owed = splitOwed(rows)
  const pending = owed.pending.map(x => ({ ...x, ...owedDays(x.r) })).sort((a, b) => (b.days ?? -1) - (a.days ?? -1))
  const notStarted = [...owed.notStarted].sort((a, b) => Number(b.r.amount) - Number(a.r.amount))
  // Rows from the Google Sheet are changed in the sheet; only hand-typed ones can be edited here.
  const edit = ({ r }: Owed) => (canEdit && !r.meta?.sync_key ? <RecordForm category="cash_in" companies={companies} record={r} /> : null)

  return (
    <>
      <div className="ph-row"><h1 className="ph">Payment 💰</h1>{canEdit ? <RecordForm category="cash_in" companies={companies} defaultCompany={defaultCompany} /> : null}</div>
      <p className="cap">Money still to collect. Fully paid jobs are not listed.</p>

      <div className="grid">
        <Stat label={`Pending payment · ${pending.length}`} value={rm(owed.pendingTotal)} yes={owed.pendingTotal > 0} />
        <Stat label={`Yet to start · ${notStarted.length}`} value={rm(owed.notStartedTotal)} />
        <Stat label="Total to collect" value={rm(Math.round((owed.pendingTotal + owed.notStartedTotal) * 100) / 100)} />
      </div>

      <h2 className="ph" style={{ fontSize: 20 }}>Pending payment</h2>
      <p className="cap">Job is ongoing or completed on the Daily Project Timeline, or was done before we used it.</p>
      {pending.length === 0 ? <div className="empty">Nothing pending. 🎉</div> : (
        <table className="tbl">
          <thead><tr><th>Customer / invoice</th><th>Job</th><th>Since</th><th>Days</th><th>Amount</th></tr></thead>
          <tbody>
            {pending.map(x => (
              <tr key={x.r.id}>
                <td data-label="Customer / invoice"><Customer r={x.r} /> {edit(x)}</td>
                <td data-label="Job"><span className={`pill ${x.state === 'ongoing' ? 'open' : 'done'}`}>{x.state}</span><br /><span className="rt-sub">{x.job?.title ?? 'Before the timeline'}</span></td>
                <td data-label="Since">{x.from || '—'}</td>
                <td data-label="Days" style={x.days !== null && x.days > 60 ? { color: 'var(--rust)', fontWeight: 600 } : undefined}>{x.days ?? '—'}</td>
                <td data-label="Amount" style={{ whiteSpace: 'nowrap' }}>{rm(x.r.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2 className="ph" style={{ fontSize: 20, marginTop: 28 }}>Yet to start</h2>
      <p className="cap">Not on the timeline yet, or not marked Ongoing / Completed there.</p>
      {notStarted.length === 0 ? <div className="empty">Every unpaid job has started.</div> : (
        <table className="tbl">
          <thead><tr><th>Customer / invoice</th><th>Invoice status</th><th>Job</th><th>Amount</th></tr></thead>
          <tbody>
            {notStarted.map(x => (
              <tr key={x.r.id}>
                <td data-label="Customer / invoice"><Customer r={x.r} /> {edit(x)}</td>
                <td data-label="Invoice status">{(x.r.meta?.invoice_status as string) || x.r.status}</td>
                <td data-label="Job" style={!x.job && x.r.due_date ? { color: 'var(--rust)' } : undefined}>{whyNotStarted(x)}</td>
                <td data-label="Amount" style={{ whiteSpace: 'nowrap' }}>{rm(x.r.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

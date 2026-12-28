import { m, rm, type Rec } from '@/lib/records'
import Empty from '@/app/_components/Empty'
import RecordForm from '@/app/_components/RecordForm'
import { tabContext } from '@/lib/page-context'
import { companyLabel } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

// The Leads tab = the sales funnel as columns. Each lead is a `records` row with
// category='lead'; its `status` is the funnel stage. We show FOUR columns:
//   New (new + contacted — both "top of funnel") → Appointment → Closed → Nurture
// so the numbers here match the Dashboard funnel exactly (getFunnel groups
// new+contacted together as "Leads"). Per card: potential RM + next follow-up.
const COLUMNS: { key: string; label: string; statuses: string[] }[] = [
  { key: 'new', label: 'New', statuses: ['new', 'contacted'] },
  { key: 'appointment', label: 'Appointment', statuses: ['appointment'] },
  { key: 'closed', label: 'Closed', statuses: ['closed'] },
  { key: 'nurture', label: 'Nurture', statuses: ['nurture'] },
]

// Potential RM for a lead: prefer the explicit meta.potential, else the amount.
function potential(r: Rec): number {
  const p = r.meta?.potential
  return Number(p ?? r.amount ?? 0)
}

// The next follow-up line: the action (meta.next) + the date it's due, if any.
function nextFollowUp(r: Rec): string {
  const action = m(r, 'next')
  const when = r.due_date ? ` · by ${r.due_date}` : ''
  return action === '—' ? (r.due_date ? `Follow up by ${r.due_date}` : 'No next step set') : `${action}${when}`
}

export default async function Leads() {
  const { rows: rows, canEdit, companies, defaultCompany } = await tabContext('leads')
  // Homicare quotations, keyed by the calendar site visit they came from.
  const quoteOf = new Map(rows.filter(r => r.category === 'quote').map(q => [String(q.meta?.visit_key), q]))
  const quotes = rows
    .filter(r => r.category === 'quote' && r.status !== 'cancelled')
    .sort((a, b) => b.id - a.id)
  const leads = rows
    .filter(r => r.category === 'lead')
    .sort((a, b) => String(a.meta?.start || a.due_date || '').localeCompare(String(b.meta?.start || b.due_date || '')))

  return (
    <>
      <div className="ph-row"><h1 className="ph">Leads 🎯</h1>{canEdit ? <RecordForm category="lead" companies={companies} defaultCompany={defaultCompany} /> : null}</div>
      <p className="cap">Site visits come from the homicare.sb@gmail.com Google Calendar (events that say “site visit”) and land in Appointment.</p>

      {leads.length === 0 ? (
        <Empty label="leads" />
      ) : (
        <div className="cols">
          {COLUMNS.map(col => {
            const inCol = leads.filter(r => col.statuses.includes((r.status || '').toLowerCase()))
            return (
              <div className="col" key={col.key}>
                <h3>
                  {col.label} <span style={{ color: 'var(--dim)' }}>({inCol.length})</span>
                </h3>
                {inCol.length === 0 ? (
                  <p className="kc s" style={{ color: 'var(--dim)' }}>No leads here.</p>
                ) : (
                  inCol.map(r => (
                    <div className="kc" key={r.id}>
                      <p className="t">{r.title}</p>
                      {r.meta?.source === 'calendar:homicare' ? (
                        <>
                          <p className="s">📅 {r.due_date}{r.meta?.time ? ` · ${r.meta.time}` : ''}</p>
                          {r.meta?.location ? <p className="s">📍 {String(r.meta.location)}</p> : null}
                          {(() => {
                            const q = quoteOf.get(String(r.meta?.sync_key))
                            return q ? <p className="s">🧾 {String(q.meta?.quote_no)} · {q.status}{Number(q.amount) ? ` · ${rm(Number(q.amount))}` : ''}</p> : null
                          })()}
                        </>
                      ) : (
                        <>
                          <p className="s">Potential: {rm(potential(r))}</p>
                          <p className="s">Next: {nextFollowUp(r)}</p>
                        </>
                      )}
                      <p className="s">{companyLabel((r as any).company)}{canEdit ? <> · {canEdit ? <RecordForm category="lead" companies={companies} record={r} /> : null}</> : null}</p>
                    </div>
                  ))
                )}
              </div>
            )
          })}
        </div>
      )}

      <h2 className="ph" style={{ fontSize: 18, marginTop: 28 }}>Quotations 🧾</h2>
      <p className="cap">Started automatically from each site visit. Reply on Telegram with sqft &amp; rate; approve to get the PDF.</p>
      {quotes.length === 0 ? (
        <p className="l">No quotations yet. They start when a site visit is added to the homicare.sb@gmail.com calendar.</p>
      ) : (
        <table className="tbl">
          <thead><tr><th>Quote</th><th>Customer</th><th>Site visit</th><th>Status</th><th>Total</th><th></th></tr></thead>
          <tbody>
            {quotes.map(q => (
              <tr key={q.id}>
                <td data-label="Quote">{String(q.meta?.quote_no ?? q.title)}{Number(q.meta?.revision) > 1 ? ` (rev ${q.meta?.revision})` : ''}</td>
                <td data-label="Customer">
                  <span className="rt-title">{String(q.meta?.customer ?? '')}</span><br />
                  <span className="rt-sub">{String(q.meta?.phone ?? '')}{q.meta?.address ? ` · ${String(q.meta.address).slice(0, 50)}` : ''}</span>
                </td>
                <td data-label="Site visit">{String(q.meta?.visit_date ?? '—')}</td>
                <td data-label="Status"><span className={`pill ${q.status === 'approved' ? 'executed' : q.status === 'rejected' ? 'rejected' : 'open'}`}>{q.status}</span></td>
                <td data-label="Total">{Number(q.amount) ? rm(Number(q.amount)) : '—'}</td>
                <td data-label="">{(q.meta?.lines as any[])?.length ? <a href={`/api/quote-pdf/${q.id}`} target="_blank" rel="noreferrer" className="linkbtn">PDF</a> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

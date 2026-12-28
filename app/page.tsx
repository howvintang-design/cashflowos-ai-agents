import Link from 'next/link'
import { getRecords, rm } from '@/lib/records'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { getVisibleRecords, requireTab } from '@/lib/auth'
import { can } from '@/lib/permissions'
import Icon from '@/app/_components/Icon'
import { EQUIP, ownedOf, usageOn, equipText } from '@/lib/equipment'
import { salesIn, splitOwed, ongoingJobs, mytToday, type Owed } from '@/lib/deals'

export const dynamic = 'force-dynamic'

// Count of proposals still waiting on a human YES — the 🙋 number.
async function proposedCount(): Promise<number> {
  if (!supabaseConfigured) return 0
  const { count, error } = await supabase
    .from('agent_actions')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'proposed')
  if (error) return 0
  return count ?? 0
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function StatItem({ icon, tone, value, label, href }: { icon: string; tone: string; value: string; label: string; href?: string }) {
  const inner = (
    <>
      <span className={`st-ico ${tone}`}><Icon name={icon} size={22} /></span>
      <span style={{ minWidth: 0 }}><p className="st-v">{value}</p><p className="st-l">{label}</p></span>
    </>
  )
  return href ? <Link href={href} className="st">{inner}</Link> : <div className="st">{inner}</div>
}

const smallIco = { width: 30, height: 30, display: 'inline-grid', verticalAlign: 'middle', marginRight: 6 } as const

export default async function Dashboard() {
  const user = await requireTab('dashboard')
  const [all, waiting] = await Promise.all([getRecords(), can(user, 'approvals') ? proposedCount() : Promise.resolve(0)])
  const rows = await getVisibleRecords(all)
  const today = mytToday()
  const monthKey = today.slice(0, 7)
  const monthName = MONTHS[Number(today.slice(5, 7)) - 1]

  // The money rules live in lib/deals.ts.
  const sales = salesIn(rows, monthKey)
  const salesTotal = sales.reduce((s, x) => s + x.total, 0)
  const owed = splitOwed(rows)
  const ongoing = ongoingJobs(rows)

  // Google Calendar events that say "site visit", from today onwards.
  const visits = rows
    .filter(r => r.category === 'lead' && r.meta?.source === 'calendar:homicare' && (r.due_date || '') >= today)
    .sort((a, b) => String(a.meta?.start || a.due_date).localeCompare(String(b.meta?.start || b.due_date)))
  const custRows = rows.filter(r => r.category === 'customer')
  const custOwe = custRows.filter(r => Number(r.meta?.owes || 0) > 0).length
  const custJob = custRows.filter(r => r.meta?.job).length
  // Pending payments, aged from the job's finish date (or the last payment if no finish date).
  const pending = owed.pending
    .map(({ r, job, state }) => {
      const from = (r.due_date || (r.meta?.last_paid as string) || '') as string
      const days = from ? Math.floor((Date.parse(today) - Date.parse(from)) / 86400000) : null
      return { r, job, state, from, days }
    })
    .sort((a, b) => (b.days ?? -1) - (a.days ?? -1))
  const BUCKETS = [
    { label: 'Up to 30 days', test: (d: number | null) => d !== null && d <= 30 },
    { label: '31–45 days', test: (d: number | null) => d !== null && d > 30 && d <= 45 },
    { label: '46–60 days', test: (d: number | null) => d !== null && d > 45 && d <= 60 },
    { label: 'Over 60 days', test: (d: number | null) => d !== null && d > 60 },
    { label: 'No finish date', test: (d: number | null) => d === null },
  ].map(b => {
    const list = pending.filter(p => b.test(p.days))
    return { label: b.label, n: list.length, amt: list.reduce((s, p) => s + Number(p.r.amount || 0), 0) }
  })
  const over60 = BUCKETS[3]

  const seesJobs = can(user, 'tasks')
  const owned = ownedOf(rows)
  const equipToday = usageOn(rows, today)

  const link = (tab: Parameters<typeof can>[1], href: string) => (can(user, tab) ? href : undefined)
  const first = user.display_name.split(' ')[0]

  const startNote = ({ r, job }: Owed) =>
    job ? `Timeline: ${job.meta?.end < job.meta?.start ? 'no dates set (0 days)' : `${job.meta?.stage || 'no status'}, starts ${job.meta?.start}`}`
      : r.due_date ? `Has finish date ${r.due_date} but is not on the timeline` : 'Not on the timeline'

  return (
    <>
      {/* Row 1 — welcome + statistics */}
      <div className="dgrid">
        <div className="card welcome c5">
          <h2>Welcome back, {first} 👋</h2>
          <p className="sub">Sales this month ({monthName})</p>
          <p className="big">{rm(salesTotal)}</p>
          <p className="sub" style={{ marginTop: -6 }}>{sales.length} deal{sales.length === 1 ? '' : 's'} with deposit in</p>
          {link('cash-in', '/cash-in') ? <Link className="btn" href="/cash-in">View cash in</Link> : null}
          <svg className="welcome-art" viewBox="0 0 120 130" aria-hidden="true">
            <path d="M38 0h18l10 40H48Z" fill="#45D9DD" /><path d="M82 0H64L54 40h18Z" fill="#0E9AA0" />
            <circle cx="60" cy="80" r="34" fill="#FFA904" /><circle cx="60" cy="80" r="25" fill="#FFC24D" />
            <path d="m60 64 5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1Z" fill="#fff" />
          </svg>
        </div>

        <div className="card c7">
          <div className="card-h"><h2>Statistics</h2><span className="sub">Homicare · {monthName}</span></div>
          <div className="stats4">
            <StatItem icon="cashin" tone="teal" value={rm(salesTotal)} label={`Sales in ${monthName}`} href="#sales" />
            <StatItem icon="clock" tone="red" value={rm(owed.pendingTotal)} label="Pending payment" href="#pending" />
            <StatItem icon="clock" tone="orange" value={rm(owed.notStartedTotal)} label="Yet to start" href="#yet-to-start" />
            <StatItem icon="leads" tone="green" value={String(visits.length)} label="Site visits ahead" href={link('leads', '/leads')} />
            <StatItem icon="tasks" tone="blue" value={String(ongoing.length)} label="Ongoing jobs" href={link('tasks', '/tasks')} />
          </div>
        </div>
      </div>

      {/* Row 2 — small cards + this month's sales */}
      <div className="dgrid">
        <div className="c4">
          <div className="mini2">
            <div className="card mini">
              <p className="l">Pending payment</p>
              <p className="v">{rm(owed.pendingTotal)}</p>
              <span className="st-l"><span className="st-ico orange" style={smallIco}><Icon name="clock" size={16} /></span>{pending.length} invoice{pending.length === 1 ? '' : 's'}</span>
            </div>
            {can(user, 'approvals') ? (
              <Link href="/approvals" className="card mini" style={{ textDecoration: 'none', color: 'inherit', boxShadow: waiting ? 'var(--shadow), inset 3px 0 0 #F29A00' : undefined }}>
                <p className="l">Needs your YES</p>
                <p className="v">{waiting}</p>
                <span className="st-l"><span className="st-ico teal" style={smallIco}><Icon name="approvals" size={16} /></span>{waiting ? 'Tap to review' : 'All clear'}</span>
              </Link>
            ) : (
              <div className="card mini">
                <p className="l">Over 60 days</p>
                <p className="v">{rm(over60.amt)}</p>
                <span className="st-l">{over60.n} invoice{over60.n === 1 ? '' : 's'}</span>
              </div>
            )}
          </div>
          <div className="card">
            <div className="card-h"><h2>Customers</h2>{link('customers', '/customers') ? <Link href="/customers" className="sub">Open</Link> : null}</div>
            <p className="v">{custRows.length} active</p>
            <p className="l">{custOwe} still owe money</p>
            <p className="l">{custJob} with a job on the timeline</p>
          </div>
        </div>

        <div className="card c8" id="sales">
          <div className="card-h"><h2>Sales in {monthName}</h2><span className="sub">{sales.length} deal{sales.length === 1 ? '' : 's'} · {rm(salesTotal)}</span></div>
          <p className="rt-sub" style={{ margin: '0 0 10px' }}>Counted in the month the deposit came in, at the full invoice amount.</p>
          {sales.length === 0 ? <p className="l">No deposits in {monthName} yet.</p> : (
            <table className="tbl" style={{ boxShadow: 'none' }}>
              <thead><tr><th>Deposit date</th><th>Customer / invoice</th><th>Deposit</th><th>Sale</th></tr></thead>
              <tbody>
                {sales.map(x => (
                  <tr key={x.inv}>
                    <td data-label="Deposit date">{x.date}</td>
                    <td data-label="Customer / invoice"><span className="rt-title">{x.customer}</span><br /><span className="rt-sub">{x.inv}{x.site ? ` · ${x.site.slice(0, 40)}` : ''}</span></td>
                    <td data-label="Deposit">{rm(x.deposit)}</td>
                    <td data-label="Sale"><b>{rm(x.total)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {seesJobs ? (
        <div className="dgrid">
        <div className="card c8">
          <div className="card-h"><h2>Ongoing jobs</h2><span className="sub">Daily Project Timeline · {ongoing.length} job{ongoing.length === 1 ? '' : 's'}</span></div>
          {ongoing.length === 0 ? (
            <p className="l">No job is marked Ongoing on the timeline sheet.</p>
          ) : (
            <table className="tbl" style={{ boxShadow: 'none' }}>
              <thead><tr><th>Start</th><th>Job / site</th><th>Team</th><th>Equipment</th><th>End</th></tr></thead>
              <tbody>
                {ongoing.map(r => (
                  <tr key={r.id}>
                    <td data-label="Start">{(r.meta?.start as string) || '—'}</td>
                    <td data-label="Job / site">{r.title}</td>
                    <td data-label="Team">{(r.meta?.owner as string) || <span style={{ color: 'var(--rust)' }}>no team</span>}</td>
                    <td data-label="Equipment">{equipText(r) || '—'}</td>
                    <td data-label="End">{r.due_date || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="card c4">
          <div className="card-h"><h2>Equipment today</h2><Link href="/tasks#equipment" className="sub">Next 14 days</Link></div>
          {EQUIP.map(e => {
            const used = equipToday.used[e.key]
            const own = owned[e.key]
            const over = own !== undefined && used > own
            return (
              <div className="stage" key={e.key}>
                <div className="stage-top">
                  <span>{e.label}</span>
                  <b style={over ? { color: 'var(--rust)' } : undefined}>{used}{own !== undefined ? ` / ${own}` : ''}{over ? ' · short!' : ''}</b>
                </div>
                {own !== undefined ? <div className="stage-bar"><span style={{ width: `${Math.min(100, (used / own) * 100)}%` }} /></div> : null}
              </div>
            )
          })}
          {equipToday.jobs.filter(j => equipText(j)).map(j => (
            <p key={j.id} className="rt-sub" style={{ margin: '6px 0 0' }}>{j.title}: {equipText(j)}</p>
          ))}
        </div>
        </div>
      ) : null}

      {/* Row 3 — pending payments (aged) + site visits */}
      <div className="dgrid">
        <div className="card c8" id="pending">
          <div className="card-h"><h2>Pending payment</h2><span className="sub">{pending.length} invoices · {rm(owed.pendingTotal)}</span></div>
          <p className="rt-sub" style={{ margin: '0 0 10px' }}>Only jobs marked Ongoing or Completed on the timeline.</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 10, marginBottom: 14 }}>
            {BUCKETS.map((b, i) => (
              <div key={b.label} style={{ background: 'var(--paper)', borderRadius: 8, padding: '10px 12px', boxShadow: i === 3 && b.n ? 'inset 3px 0 0 var(--rust)' : undefined }}>
                <p className="st-l" style={{ margin: 0 }}>{b.label}</p>
                <p className="st-v" style={{ margin: '2px 0 0', fontSize: 16, color: i === 3 && b.n ? 'var(--rust)' : undefined }}>{rm(b.amt)}</p>
                <p className="rt-sub" style={{ margin: 0 }}>{b.n} invoice{b.n === 1 ? '' : 's'}</p>
              </div>
            ))}
          </div>
          {pending.length === 0 ? (
            <p className="l">Nothing pending. 🎉</p>
          ) : (
            <table className="tbl" style={{ boxShadow: 'none' }}>
              <thead><tr><th>Customer / invoice</th><th>Job</th><th>Since</th><th>Days</th><th>Amount</th></tr></thead>
              <tbody>
                {pending.map(({ r, job, state, from, days }) => (
                  <tr key={r.id}>
                    <td data-label="Customer / invoice">
                      <span className="rt-title">{(r.meta?.customer as string) || r.title}</span><br />
                      <span className="rt-sub">{(r.meta?.inv_no as string) || ''}{r.meta?.site ? ` · ${String(r.meta.site).slice(0, 40)}` : ''}</span>
                    </td>
                    <td data-label="Job"><span className={`pill ${state === 'ongoing' ? 'open' : 'done'}`}>{state}</span><br /><span className="rt-sub">{job?.title}</span></td>
                    <td data-label="Since">{from || '—'}</td>
                    <td data-label="Days" style={days !== null && days > 60 ? { color: 'var(--rust)', fontWeight: 600 } : undefined}>{days ?? '—'}</td>
                    <td data-label="Amount">{rm(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="card c4">
          <div className="card-h"><h2>Site visits</h2><span className="sub">From Google Calendar</span></div>
          {visits.length === 0 ? (
            <p className="l">No site visits found. Only events with “site visit” in the title or notes on the homicare.sb@gmail.com calendar show here.</p>
          ) : visits.slice(0, 8).map(v => (
            <div key={v.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
              <span className="rt-title">{v.title}</span><br />
              <span className="rt-sub">{v.due_date}{v.meta?.time ? ` · ${v.meta.time}` : ''}{v.meta?.location ? ` · ${String(v.meta.location).slice(0, 40)}` : ''}</span>
            </div>
          ))}
          {visits.length > 8 && link('leads', '/leads') ? <Link href="/leads" className="linkbtn">See all {visits.length}</Link> : null}
        </div>
      </div>

      {/* Row 4 — deals whose job has not started */}
      <div className="dgrid">
        <div className="card c12" id="yet-to-start">
          <div className="card-h"><h2>Yet to start</h2><span className="sub">{owed.notStarted.length} invoices · {rm(owed.notStartedTotal)}</span></div>
          <p className="rt-sub" style={{ margin: '0 0 10px' }}>Unpaid invoices whose job is not on the timeline, or not marked Ongoing / Completed. Moves to Pending payment once the job starts.</p>
          {owed.notStarted.length === 0 ? <p className="l">Every unpaid job has started.</p> : (
            <table className="tbl" style={{ boxShadow: 'none' }}>
              <thead><tr><th>Customer / invoice</th><th>Invoice status</th><th>Why it is here</th><th>Amount</th></tr></thead>
              <tbody>
                {[...owed.notStarted].sort((a, b) => Number(b.r.amount) - Number(a.r.amount)).map(x => (
                  <tr key={x.r.id}>
                    <td data-label="Customer / invoice"><span className="rt-title">{(x.r.meta?.customer as string) || x.r.title}</span><br /><span className="rt-sub">{(x.r.meta?.inv_no as string) || ''}{x.r.meta?.site ? ` · ${String(x.r.meta.site).slice(0, 40)}` : ''}</span></td>
                    <td data-label="Invoice status">{(x.r.meta?.invoice_status as string) || x.r.status}</td>
                    <td data-label="Why it is here" style={!x.job && x.r.due_date ? { color: 'var(--rust)' } : undefined}>{startNote(x)}</td>
                    <td data-label="Amount">{rm(x.r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  )
}

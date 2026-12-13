import Link from 'next/link'
import { getRecords, getFunnel, rm, type Rec } from '@/lib/records'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { getVisibleRecords, requireTab } from '@/lib/auth'
import { can, companyLabel } from '@/lib/permissions'
import Icon from '@/app/_components/Icon'
import { EQUIP, ownedOf, usageOn, equipText } from '@/lib/equipment'
import CashChart, { Ring, type MonthPoint } from '@/app/_components/CashChart'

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

const WAITING = ['waiting', 'overdue', 'unpaid', 'pending']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// Sheet-synced rows with no date stay out of the monthly chart (their created_at is just the sync time).
const dayOf = (r: Rec) => (r.due_date || (r.meta?.sync_key ? '' : r.created_at) || '').slice(0, 10)

// Last 6 months (Malaysia time), cash collected by each record's date.
// (Cash out / P&L is kept in Bukku, not here.)
function monthly(rows: Rec[]): MonthPoint[] {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kuala_Lumpur' }))
  const out: (MonthPoint & { key: string })[] = []
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    out.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: MONTHS[d.getMonth()], cashIn: 0, cashOut: 0 })
  }
  for (const r of rows) {
    const m = out.find(o => dayOf(r).startsWith(o.key))
    if (!m) continue
    // Only money actually received counts — unpaid balances are in "Who owes me".
    if (r.category === 'cash_in' && !WAITING.includes((r.status || '').toLowerCase())) m.cashIn += Number(r.amount || 0)
  }
  return out.map(({ label, cashIn }) => ({ label, cashIn }))
}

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
  const funnel = getFunnel(rows)

  const sum = (cat: string, statuses?: string[]) =>
    rows
      .filter(r => r.category === cat && (!statuses || statuses.includes((r.status || '').toLowerCase())))
      .reduce((s, r) => s + Number(r.amount || 0), 0)

  const cashIn = rows
    .filter(r => r.category === 'cash_in' && !WAITING.includes((r.status || '').toLowerCase()))
    .reduce((s, r) => s + Number(r.amount || 0), 0)
  const cashOut = sum('cash_out')
  const net = cashIn - cashOut
  const owed = sum('cash_in', WAITING)
  const owedCount = rows.filter(r => r.category === 'cash_in' && WAITING.includes((r.status || '').toLowerCase())).length
  const customers = rows.filter(r => r.category === 'customer').length
  const leadTotal = rows.filter(r => r.category === 'lead').length
  const closeRate = leadTotal ? Math.round((funnel.closed / leadTotal) * 100) : 0

  const months = monthly(rows)
  const thisMonth = months[months.length - 1]
  const lastMonth = months[months.length - 2]
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' })
  const monthKey = today.slice(0, 7)
  // Site visits from homicare.sb's Google Calendar (Leads at stage 'appointment').
  const visits = rows
    .filter(r => r.category === 'lead' && (r.status || '').toLowerCase() === 'appointment' && (r.due_date || '') >= today)
    .sort((a, b) => String(a.meta?.start || a.due_date).localeCompare(String(b.meta?.start || b.due_date)))
  const custRows = rows.filter(r => r.category === 'customer')
  const custOwe = custRows.filter(r => Number(r.meta?.owes || 0) > 0).length
  const custJob = custRows.filter(r => r.meta?.job).length
  const monthEnd = monthKey + '-31'
  const jobsThisMonth = rows.filter(r => r.category === 'task' && r.meta?.start && r.meta.start <= monthEnd && (r.due_date || r.meta.start) >= monthKey + '-01').length
  // Pending payments, aged from the job's finish date (or the last payment if no finish date).
  const pending = rows
    .filter(r => r.category === 'cash_in' && WAITING.includes((r.status || '').toLowerCase()))
    .map(r => {
      const from = (r.due_date || (r.meta?.last_paid as string) || '') as string
      const days = from ? Math.floor((Date.parse(today) - Date.parse(from)) / 86400000) : null
      return { r, from, days }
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

  // Jobs starting in the next 7 days (from the Daily Project Timeline sheet), plus ones on site today.
  const in7 = new Date(Date.parse(today + 'T00:00:00Z') + 7 * 86400000).toISOString().slice(0, 10)
  const jobs = can(user, 'tasks')
    ? rows
        .filter(r => r.category === 'task' && (r.status || '').toLowerCase() !== 'done')
        .map(r => ({ r, start: (r.meta?.start as string) || r.due_date || '', end: r.due_date || '' }))
        .filter(j => j.start && ((j.start >= today && j.start <= in7) || (j.start < today && j.end >= today)))
        .sort((a, b) => (a.start < b.start ? -1 : 1))
    : null

  const owned = ownedOf(rows)
  const equipToday = usageOn(rows, today)

  const link = (tab: Parameters<typeof can>[1], href: string) => (can(user, tab) ? href : undefined)
  const first = user.display_name.split(' ')[0]

  const stages = [
    { label: 'Leads', v: funnel.leads },
    { label: 'Appointments', v: funnel.appointments },
    { label: 'Closed', v: funnel.closed },
    { label: 'Nurture', v: funnel.nurture },
  ]
  const stageMax = Math.max(1, ...stages.map(s => s.v))

  return (
    <>
      {/* Row 1 — welcome + statistics */}
      <div className="dgrid">
        <div className="card welcome c5">
          <h2>Welcome back, {first} 👋</h2>
          <p className="sub">Collected this month ({thisMonth.label})</p>
          <p className="big">{rm(thisMonth.cashIn)}</p>
          <p className="sub" style={{ marginTop: -6 }}>Still owed to you {rm(owed)}</p>
          {link('cash-in', '/cash-in') ? <Link className="btn" href="/cash-in">View cash in</Link> : null}
          <svg className="welcome-art" viewBox="0 0 120 130" aria-hidden="true">
            <path d="M38 0h18l10 40H48Z" fill="#45D9DD" /><path d="M82 0H64L54 40h18Z" fill="#0E9AA0" />
            <circle cx="60" cy="80" r="34" fill="#FFA904" /><circle cx="60" cy="80" r="25" fill="#FFC24D" />
            <path d="m60 64 5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1Z" fill="#fff" />
          </svg>
        </div>

        <div className="card c7">
          <div className="card-h"><h2>Statistics</h2><span className="sub">This month · {thisMonth.label}</span></div>
          <div className="stats4">
            <StatItem icon="cashin" tone="teal" value={rm(thisMonth.cashIn)} label="Collected" href={link('cash-in', '/cash-in')} />
            <StatItem icon="clock" tone="red" value={rm(owed)} label="Pending payment" href={link('cash-in', '/cash-in')} />
            <StatItem icon="leads" tone="orange" value={String(visits.length)} label="Site visits ahead" href={link('leads', '/leads')} />
            <StatItem icon="tasks" tone="blue" value={String(jobsThisMonth)} label="Jobs" href={link('tasks', '/tasks')} />
          </div>
        </div>
      </div>

      {/* Row 2 — small cards + cash report */}
      <div className="dgrid">
        <div className="c4">
          <div className="mini2">
            <div className="card mini">
              <p className="l">Who owes me</p>
              <p className="v">{rm(owed)}</p>
              <span className="st-l"><span className="st-ico orange" style={smallIco}><Icon name="clock" size={16} /></span>{owedCount} unpaid</span>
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

        <div className="card c8">
          <div className="card-h">
            <h2>Cash collected</h2>
            <span className="sub">Last 6 months</span>
          </div>
          <div className="chart-split">
            <CashChart data={months} />
            <div className="chart-side">
              <div><p className="l">{thisMonth.label} collected</p><p className="v amt-in">{rm(thisMonth.cashIn)}</p></div>
              <div><p className="l">{lastMonth.label} collected</p><p className="v">{rm(lastMonth.cashIn)}</p></div>
              <div><p className="l">Pending payment</p><p className="v">{rm(owed)}</p></div>
            </div>
          </div>
        </div>
      </div>

      {jobs ? (
        <div className="dgrid">
        <div className="card c8">
          <div className="card-h"><h2>Upcoming jobs</h2><span className="sub">Next 7 days · {jobs.length} job{jobs.length === 1 ? '' : 's'}</span></div>
          {jobs.length === 0 ? (
            <p className="l">No jobs starting in the next 7 days.</p>
          ) : (
            <table className="tbl" style={{ boxShadow: 'none' }}>
              <thead><tr><th>Start</th><th>Job / site</th><th>Team</th><th>Equipment</th><th>End</th></tr></thead>
              <tbody>
                {jobs.slice(0, 10).map(({ r, start, end }) => (
                  <tr key={r.id}>
                    <td data-label="Start">{start < today ? <span className="pill open">on site now</span> : start}</td>
                    <td data-label="Job / site">{r.title}</td>
                    <td data-label="Team">{(r.meta?.owner as string) || <span style={{ color: 'var(--rust)' }}>no team</span>}</td>
                    <td data-label="Equipment">{equipText(r) || '—'}</td>
                    <td data-label="End">{end || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {jobs.length > 10 ? <Link href="/tasks" className="linkbtn">See all in Tasks</Link> : null}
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

      {/* Row 3 — pending payments (aged) + lead funnel */}
      <div className="dgrid">
        <div className="card c8">
          <div className="card-h"><h2>Pending payment</h2><span className="sub">{pending.length} invoices · {rm(owed)}</span></div>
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
              <thead><tr><th>Customer / invoice</th><th>Since</th><th>Days</th><th>Amount</th></tr></thead>
              <tbody>
                {pending.slice(0, 12).map(({ r, from, days }) => (
                  <tr key={r.id}>
                    <td data-label="Customer / invoice">
                      <span className="rt-title">{(r.meta?.customer as string) || r.title}</span><br />
                      <span className="rt-sub">{(r.meta?.inv_no as string) || ''}{r.meta?.site ? ` · ${String(r.meta.site).slice(0, 40)}` : ''}</span>
                    </td>
                    <td data-label="Since">{from || '—'}</td>
                    <td data-label="Days" style={days !== null && days > 60 ? { color: 'var(--rust)', fontWeight: 600 } : undefined}>{days ?? '—'}</td>
                    <td data-label="Amount">{rm(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {pending.length > 12 && link('cash-in', '/cash-in') ? <Link href="/cash-in" className="linkbtn">See all {pending.length} in Cash In</Link> : null}
        </div>

        <div className="card c4">
          <div className="card-h"><h2>Site visits</h2><span className="sub">From Google Calendar</span></div>
          {visits.length === 0 ? (
            <p className="l">No site visits booked. Add them to the homicare.sb@gmail.com calendar.</p>
          ) : visits.slice(0, 8).map(v => (
            <div key={v.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
              <span className="rt-title">{v.title}</span><br />
              <span className="rt-sub">{v.due_date}{v.meta?.time ? ` · ${v.meta.time}` : ''}{v.meta?.location ? ` · ${String(v.meta.location).slice(0, 40)}` : ''}</span>
            </div>
          ))}
          {visits.length > 8 && link('leads', '/leads') ? <Link href="/leads" className="linkbtn">See all {visits.length}</Link> : null}
        </div>
      </div>
    </>
  )
}

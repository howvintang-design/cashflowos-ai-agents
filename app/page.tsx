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

// Last 6 months (Malaysia time), cash in vs cash out, by each record's date.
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
    if (r.category === 'cash_out') m.cashOut += Number(r.amount || 0)
  }
  return out.map(({ label, cashIn, cashOut }) => ({ label, cashIn, cashOut }))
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
  const profit = thisMonth.cashIn - thisMonth.cashOut
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' })
  const monthKey = today.slice(0, 7)
  const newLeads = rows.filter(r => r.category === 'lead' && String(r.meta?.date || r.created_at || '').startsWith(monthKey)).length
  const monthEnd = monthKey + '-31'
  const jobsThisMonth = rows.filter(r => r.category === 'task' && r.meta?.start && r.meta.start <= monthEnd && (r.due_date || r.meta.start) >= monthKey + '-01').length
  const recent = rows
    .filter(r => r.category === 'cash_in' || r.category === 'cash_out')
    .sort((a, b) => (dayOf(b) < dayOf(a) ? -1 : dayOf(b) > dayOf(a) ? 1 : 0))
    .slice(0, 6)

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
          <p className="sub">Profit this month ({thisMonth.label})</p>
          <p className={`big${profit < 0 ? ' neg' : ''}`}>{rm(profit)}</p>
          <p className="sub" style={{ marginTop: -6 }}>In {rm(thisMonth.cashIn)} · Out {rm(thisMonth.cashOut)}</p>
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
            <StatItem icon="cashin" tone="teal" value={rm(thisMonth.cashIn)} label="Cash in" href={link('cash-in', '/cash-in')} />
            <StatItem icon="cashout" tone="red" value={rm(thisMonth.cashOut)} label="Cash out" href={link('cash-out', '/cash-out')} />
            <StatItem icon="leads" tone="orange" value={String(newLeads)} label="New leads" href={link('leads', '/leads')} />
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
                <p className="l">Net this month</p>
                <p className="v">{rm(thisMonth.cashIn - thisMonth.cashOut)}</p>
                <span className="st-l">{thisMonth.label}</span>
              </div>
            )}
          </div>
          <div className="card">
            <div className="card-h"><h2>Close rate</h2><span className="sub">Leads → closed</span></div>
            <div className="ring-wrap">
              <div>
                <p className="v">{funnel.closed} closed</p>
                <p className="l">out of {leadTotal} leads</p>
                <p className="l" style={{ marginTop: 10 }}>{funnel.appointments} appointments booked</p>
              </div>
              <Ring pct={closeRate} />
            </div>
          </div>
        </div>

        <div className="card c8">
          <div className="card-h">
            <h2>Cash report</h2>
            <div className="legend"><span><i style={{ background: '#0E9AA0' }} />Cash in</span><span><i style={{ background: '#F29A00' }} />Cash out</span></div>
          </div>
          <div className="chart-split">
            <CashChart data={months} />
            <div className="chart-side">
              <div><p className="l">{thisMonth.label} cash in</p><p className="v amt-in">{rm(thisMonth.cashIn)}</p></div>
              <div><p className="l">{thisMonth.label} cash out</p><p className="v amt-out">{rm(thisMonth.cashOut)}</p></div>
              <div><p className="l">{thisMonth.label} net</p><p className="v">{rm(thisMonth.cashIn - thisMonth.cashOut)}</p></div>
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

      {/* Row 3 — recent money + lead funnel */}
      <div className="dgrid">
        <div className="c8">
          <table className="tbl">
            <thead><tr><th>Recent money</th><th>Company</th><th>Status</th><th>Amount</th></tr></thead>
            <tbody>
              {recent.length === 0 ? (
                <tr><td colSpan={4} style={{ color: 'var(--ink-faint)' }}>Nothing yet.</td></tr>
              ) : recent.map(r => {
                const isIn = r.category === 'cash_in'
                return (
                  <tr key={r.id}>
                    <td data-label="What">
                      <span className={`rt-ico st-ico ${isIn ? 'teal' : 'red'}`}><Icon name={isIn ? 'cashin' : 'cashout'} size={18} /></span>
                      <span style={{ display: 'inline-block', verticalAlign: 'middle' }}>
                        <span className="rt-title">{r.title}</span><br />
                        <span className="rt-sub">{dayOf(r) || '—'}</span>
                      </span>
                    </td>
                    <td data-label="Company">{companyLabel(r.company)}</td>
                    <td data-label="Status"><span className={`pill ${(r.status || '').toLowerCase()}`}>{r.status || '—'}</span></td>
                    <td data-label="Amount" className={isIn ? 'amt-in' : 'amt-out'}>{isIn ? '+' : '−'}{rm(r.amount)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <div className="card c4">
          <div className="card-h"><h2>Lead funnel</h2><span className="sub">{funnel.views.toLocaleString('en-MY')} views</span></div>
          {stages.map((s, i) => (
            <div className="stage" key={s.label}>
              <div className="stage-top"><span>{s.label}</span><b>{s.v}{i > 0 ? <span className="rt-sub"> · {funnel.pct[i]}% of previous</span> : null}</b></div>
              <div className="stage-bar"><span style={{ width: `${(s.v / stageMax) * 100}%` }} /></div>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}

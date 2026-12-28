import { Fragment } from 'react'
import { dayText, jobPlace, type MachinePlan } from '@/lib/equipment'

// Timeline: one block per machine type. The top line counts machines out each day
// against how many we own (red = short); below it, one bar per site using them.
export default function MachineTimeline({ days, machines }: { days: string[]; machines: MachinePlan[] }) {
  const day = (d: string) => new Date(d + 'T00:00:00Z')
  const wk = (d: string) => day(d).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short' })
  const dm = (d: string) => day(d).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' })
  return (
    <div className="mt-scroll" tabIndex={0} role="region" aria-label="Machine timeline, today and the next 14 days">
      <div className="mt" style={{ gridTemplateColumns: `var(--mt-name) repeat(${days.length}, minmax(52px, 1fr))` }}>
        <div className="mt-name mt-head">Machine / site</div>
        {days.map((d, i) => (
          <div key={d} className={`mt-day${i === 0 ? ' today' : ''}`}><b>{i === 0 ? 'Today' : wk(d)}</b>{dm(d)}</div>
        ))}
        {machines.map(m => (
          <Fragment key={m.key}>
            <div className="mt-name mt-type"><b>{m.label}</b><span>{m.own === undefined ? 'no limit set' : `own ${m.own}`}</span></div>
            {m.used.map((n, i) => {
              const short = m.own !== undefined && n > m.own
              return (
                <div key={i} className={`mt-use${short ? ' short' : n ? '' : ' none'}`}
                  title={`${dayText(days[i])}: ${n} ${m.label.toLowerCase()} out${m.own !== undefined ? `, own ${m.own}` : ''}${short ? ` (short ${n - m.own!})` : ''}`}>
                  {short ? '⚠ ' : ''}{n}{m.own !== undefined ? `/${m.own}` : ''}
                </div>
              )
            })}
            {m.jobs.length === 0 ? (
              <><div className="mt-name mt-site faint">Not in use</div><div style={{ gridColumn: `2 / span ${days.length}` }} className="mt-row" /></>
            ) : m.jobs.map(j => {
              const going = /on[\s-]*going/i.test(String(j.r.meta?.stage || ''))
              const team = String(j.r.meta?.owner || 'no team')
              return (
                <Fragment key={j.r.id}>
                  <div className="mt-name mt-site" title={j.r.title}>{jobPlace(j.r)}</div>
                  <div className="mt-row" style={{ gridColumn: `2 / span ${days.length}`, gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
                    <div className={`mt-bar${going ? '' : ' soon'}`} style={{ gridColumn: `${j.from + 1} / ${j.to + 2}` }}
                      title={`${j.r.title}\n${j.n} ${m.label.toLowerCase()} · ${team}\n${j.r.meta?.start ?? ''} to ${j.r.due_date ?? ''} · ${j.r.meta?.stage ?? ''}`}>
                      <b>{j.n}</b><span>{jobPlace(j.r)}</span>
                    </div>
                  </div>
                </Fragment>
              )
            })}
          </Fragment>
        ))}
      </div>
    </div>
  )
}

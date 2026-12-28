// 👉 The Machineries tab: where every machine is, today and the next 14 days, and a
// warning when a day needs more than we own. All from the Daily Project Timeline
// sheet (Compressor / Water Jet / Scaffolding / Ladder columns). Rules: lib/equipment.ts.
import { tabContext } from '@/lib/page-context'
import { mytToday } from '@/lib/deals'
import { planMachines, shortText, jobPlace, dayText } from '@/lib/equipment'
import MachineTimeline from '@/app/_components/MachineTimeline'

export const dynamic = 'force-dynamic'

export default async function Machineries() {
  const { rows } = await tabContext('machineries')
  const { days, machines, shortages, noMachine } = planMachines(rows, mytToday())

  return (
    <>
      <h1 className="ph">Machineries 🛠️</h1>
      <p className="cap">Where each machine is, {dayText(days[0])} to {dayText(days[days.length - 1])}. From the Daily Project Timeline sheet.</p>

      {shortages.length ? (
        <div className="mt-alert" role="alert">
          <b>⚠ Not enough machines</b>
          <ul>{shortages.map((s, i) => <li key={i}><b>{shortText(s)}</b><br />Needed at: {s.where.join(', ')}</li>)}</ul>
        </div>
      ) : (
        <div className="mt-ok">✓ Enough machines for every day until {dayText(days[days.length - 1])}.</div>
      )}

      <p className="rowlabel">Where they are today</p>
      <div className="grid">
        {machines.map(m => {
          const now = m.jobs.filter(j => j.from === 0)
          const free = m.own === undefined ? null : m.own - m.used[0]
          return (
            <div className={`stat${free !== null && free < 0 ? ' yes' : ''}`} key={m.key}>
              <p className="l">{m.label}</p>
              <p className="v">{m.used[0]}{m.own !== undefined ? ` / ${m.own}` : ''} out</p>
              {now.map(j => <p key={j.r.id} className="rt-sub" style={{ margin: '4px 0 0' }}>📍 {j.n} at {jobPlace(j.r)}</p>)}
              {free !== null ? <p className="rt-sub" style={{ margin: '4px 0 0' }}>{free >= 0 ? `${free} free` : `${-free} short`}</p> : null}
            </div>
          )
        })}
      </div>

      <div className="card" style={{ marginTop: 6 }}>
        <div className="card-h"><h2>Next 14 days</h2>
          <span className="mt-legend"><span><i className="on" />Ongoing</span><span><i className="soon" />Upcoming</span><span><i className="short" />Not enough</span></span>
        </div>
        <MachineTimeline days={days} machines={machines} />
        <p className="rt-sub" style={{ margin: '12px 0 0' }}>The number on each bar is how many machines are at that site.</p>
      </div>

      {noMachine.length ? (
        <div className="card" style={{ marginTop: 18 }}>
          <div className="card-h"><h2>No machine entered</h2><span className="sub">{noMachine.length} job{noMachine.length === 1 ? '' : 's'}</span></div>
          <p className="rt-sub" style={{ margin: '0 0 8px' }}>These jobs are on in the next 14 days but have no machine in the sheet. If they need one, fill it in so the count is right.</p>
          {noMachine.map(r => <p key={r.id} className="l" style={{ margin: '4px 0' }}>{jobPlace(r)}<span className="rt-sub"> · {String(r.meta?.start ?? '')} to {r.due_date ?? ''}</span></p>)}
        </div>
      ) : null}
    </>
  )
}

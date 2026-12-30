'use client'
import { useEffect, useRef, useState } from 'react'
import { clockText, lanes, type CalItem } from '@/lib/schedule'
import { addDays, dayText } from '@/lib/equipment'
import { mytHour } from '@/lib/sky'

type View = 'month' | 'week' | 'list'
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const HOUR = 44 // px per hour in the week view
const monday = (iso: string) => addDays(iso, -((new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7))
const monthText = (iso: string, month: 'long' | 'short' = 'long') => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', month, year: 'numeric' })
const kindText = (i: CalItem) => (i.kind === 'visit' ? 'Site visit' : 'Start work')
const timeText = (i: CalItem) => (i.from === undefined ? '' : `${clockText(i.from)} – ${clockText(i.to!)}`)

export default function CalendarView({ items, today }: { items: CalItem[]; today: string }) {
  const [view, setView] = useState<View>('week')
  const [at, setAt] = useState(today)          // any day inside the week / month on screen
  const [day, setDay] = useState(today)        // the day tapped in the month view (phones)
  const [open, setOpen] = useState<CalItem | null>(null)
  const [now, setNow] = useState<number | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (window.matchMedia('(max-width: 768px)').matches) setView('month') // a week is too wide for a phone
    const tick = () => setNow(mytHour() * 60 + new Date().getUTCMinutes())
    tick()
    const t = setInterval(tick, 60000)
    return () => clearInterval(t)
  }, [])

  // On a phone, slide the week so today is in sight.
  useEffect(() => {
    const el = scroller.current
    if (view === 'week' && el) el.scrollLeft = Math.max(0, el.querySelector<HTMLElement>('.cw-head.today')?.offsetLeft ?? 0) - 56
  }, [view, at])

  useEffect(() => {
    if (!open) return
    closeBtn.current?.focus()
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open])

  const on = (d: string) => items.filter(i => i.date === d)
  const first = `${at.slice(0, 7)}-01`
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday(at), i))
  const gridStart = monday(first)
  const nextMonth = `${addDays(first, 32).slice(0, 7)}-01`
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i)).filter((_, i, all) => all[i - (i % 7)] < nextMonth)

  function move(n: number) {
    if (view === 'week') return setAt(addDays(at, 7 * n))
    const to = n > 0 ? nextMonth : `${addDays(first, -1).slice(0, 7)}-01`
    setAt(to); setDay(to.slice(0, 7) === today.slice(0, 7) ? today : to)
  }
  const heading = view === 'week' && week[0].slice(0, 7) !== week[6].slice(0, 7)
    ? `${monthText(week[0], 'short')} – ${monthText(week[6], 'short')}` : monthText(view === 'week' ? week[0] : at)

  const chip = (i: CalItem, withTime = false) => (
    <button type="button" key={i.id} className={`cv ${i.kind}${i.tbc ? ' tbc' : ''}${i.done ? ' past' : ''}`} onClick={() => setOpen(i)}
      title={`${kindText(i)}: ${i.title}`}>
      <b>{i.title}</b>{withTime && i.from !== undefined ? <span>{clockText(i.from)}</span> : null}{i.tbc ? <span>TBC</span> : null}
    </button>
  )
  const line = (i: CalItem) => (
    <button type="button" key={i.id} className="cl-row" onClick={() => setOpen(i)}>
      <i className={`cv-dot ${i.kind}`} />
      <span className="cl-main"><b>{i.title}</b><small>{kindText(i)}{i.tbc ? ' · date not confirmed' : ''}{i.done && i.kind === 'start' ? ' · completed' : ''}</small></span>
      <span className="cl-time">{i.from !== undefined ? clockText(i.from) : ''}</span>
    </button>
  )

  // Week view hours: 8am to 6pm, stretched if a visit is earlier or later.
  const timed = week.flatMap(d => on(d)).filter(i => i.from !== undefined)
  const h0 = Math.min(8, ...timed.map(i => Math.floor(i.from! / 60)))
  const h1 = Math.max(18, ...timed.map(i => Math.ceil(i.to! / 60)))
  const hours = Array.from({ length: h1 - h0 }, (_, i) => h0 + i)

  // List view: from today onwards in this month, or the whole month if it isn't this month.
  const listDays = [...new Set(items.filter(i => i.date.slice(0, 7) === at.slice(0, 7) && (at.slice(0, 7) !== today.slice(0, 7) || i.date >= today)).map(i => i.date))]

  return (
    <div className="card cal">
      <div className="cal-bar">
        <h2 aria-live="polite">{heading}</h2>
        <div className="cal-nav">
          <button type="button" aria-label={view === 'week' ? 'Previous week' : 'Previous month'} onClick={() => move(-1)}>‹</button>
          <button type="button" className="cal-today" onClick={() => { setAt(today); setDay(today) }}>Today</button>
          <button type="button" aria-label={view === 'week' ? 'Next week' : 'Next month'} onClick={() => move(1)}>›</button>
        </div>
        <div className="skysw cal-views" role="group" aria-label="View">
          {(['month', 'week', 'list'] as View[]).map(v => (
            <button type="button" key={v} className={view === v ? 'on' : ''} aria-pressed={view === v} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>
          ))}
        </div>
      </div>
      <p className="cal-legend"><span><i className="cv-dot visit" />Site visit</span><span><i className="cv-dot start" />Start work</span></p>

      {view === 'week' ? (
        <div className="cw-scroll" ref={scroller} key={week[0]}>
          <div className="cw">
            <div className="cw-corner" />
            {week.map((d, i) => <div key={d} className={`cw-head${d === today ? ' today' : ''}`}>{WD[i]}<b>{Number(d.slice(8))}</b></div>)}
            <div className="cw-side">Start work</div>
            {week.map(d => <div key={d} className={`cw-all${d === today ? ' today' : ''}`}>{on(d).filter(i => i.from === undefined).map(i => chip(i))}</div>)}
            <div className="cw-hours" style={{ height: hours.length * HOUR }}>{hours.map((h, i) => <span key={h} style={{ top: i * HOUR }}>{clockText(h * 60)}</span>)}</div>
            {week.map(d => (
              <div key={d} className={`cw-day${d === today ? ' today' : ''}`} style={{ height: hours.length * HOUR, backgroundSize: `100% ${HOUR}px` }}>
                {d === today && now !== null && now >= h0 * 60 && now <= h1 * 60 ? <i className="cw-now" style={{ top: (now / 60 - h0) * HOUR }} /> : null}
                {lanes(on(d)).map(({ item: i, lane, of }) => (
                  <button type="button" key={i.id} className={`cv cw-ev ${i.kind}${i.done ? ' past' : ''}`} onClick={() => setOpen(i)}
                    style={{ top: (i.from! / 60 - h0) * HOUR + 1, height: Math.max(24, (i.to! - i.from!) / 60 * HOUR - 2), left: `calc(${lane / of * 100}% + 3px)`, width: `calc(${100 / of}% - 6px)` }}>
                    <b>{i.title}</b><span>{timeText(i)}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {view === 'month' ? (
        <>
          <div className="cm" key={first}>
            {WD.map(w => <div key={w} className="cm-wd">{w}</div>)}
            {cells.map(d => {
              const list = on(d)
              return (
                <div key={d} className={`cm-day${d.slice(0, 7) !== at.slice(0, 7) ? ' out' : ''}${d === today ? ' today' : ''}${d === day ? ' sel' : ''}`}>
                  <button type="button" className="cm-n" aria-label={`${dayText(d)}, ${list.length} item${list.length === 1 ? '' : 's'}`} onClick={() => setDay(d)}>{Number(d.slice(8))}</button>
                  <div className="cm-chips">{list.slice(0, 3).map(i => chip(i, true))}{list.length > 3 ? <button type="button" className="linkbtn cm-more" onClick={() => setDay(d)}>+{list.length - 3} more</button> : null}</div>
                  <div className="cm-dots" aria-hidden="true">{list.slice(0, 4).map(i => <i key={i.id} className={`cv-dot ${i.kind}`} />)}</div>
                </div>
              )
            })}
          </div>
          <div className="cm-below">
            <p className="cl-day">{dayText(day)}{day === today ? ' · today' : ''}</p>
            {on(day).length ? on(day).map(line) : <p className="l">Nothing on this day.</p>}
          </div>
        </>
      ) : null}

      {view === 'list' ? (
        <div className="cl" key={first}>
          {listDays.length === 0 ? <p className="l">Nothing {at.slice(0, 7) === today.slice(0, 7) ? 'more ' : ''}in {monthText(at)}. Tap › for the next month.</p> : listDays.map(d => (
            <div key={d}><p className="cl-day">{dayText(d)}{d === today ? ' · today' : ''}</p>{on(d).map(line)}</div>
          ))}
        </div>
      ) : null}

      {!items.some(i => i.kind === 'visit' && i.date >= today) ? (
        <p className="rt-sub cal-tip">No upcoming site visits. To show one here, add it in Google Calendar with a time and “site visit” in the title.</p>
      ) : null}

      {open ? (
        <div className="modal-backdrop" onClick={() => setOpen(null)} role="presentation">
          <div className="modal" role="dialog" aria-modal="true" aria-label={open.title} onClick={e => e.stopPropagation()}>
            <p className="cl-day" style={{ marginTop: 0 }}><i className={`cv-dot ${open.kind}`} /> {kindText(open)}{open.tbc ? ' · date not confirmed' : ''}</p>
            <p className="modal-title">{open.title}</p>
            <dl className="cal-dl">
              <dt>Date</dt><dd>{dayText(open.date)} {open.date.slice(0, 4)}{open.from !== undefined ? `, ${timeText(open)}` : ''}</dd>
              {open.rows.map(([k, v]) => [<dt key={k}>{k}</dt>, <dd key={k + 'v'}>{v}</dd>])}
            </dl>
            <button type="button" className="btn ghost" ref={closeBtn} style={{ width: '100%', marginTop: 16 }} onClick={() => setOpen(null)}>Close</button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

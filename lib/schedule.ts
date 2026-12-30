// What goes on the Calendar tab. Pure functions, no network.
//  • Appointments = site visits. Upcoming ones come from Google Calendar; past ones
//    from the quotation made for that visit (the calendar sync only keeps today onwards).
//  • Start work   = the start date of each job on the Daily Project Timeline sheet.
import type { Rec } from './records'
import { jobState } from './deals'
import { jobPlace, equipText } from './equipment'

export type CalItem = {
  id: string
  kind: 'visit' | 'start'
  date: string            // YYYY-MM-DD, Malaysia
  title: string
  from?: number           // minutes after midnight (visits only)
  to?: number
  tbc?: boolean           // date not confirmed yet
  done?: boolean          // job finished / visit is over
  rows: [string, string][] // details shown when tapped
}

const DAY = 1440
const mytMinutes = (iso: unknown): number | undefined => {
  const t = Date.parse(String(iso ?? ''))
  if (Number.isNaN(t)) return undefined
  const d = new Date(t + 8 * 3600000)
  return d.getUTCHours() * 60 + d.getUTCMinutes()
}
// "10:00 am" → 600
export function clockMinutes(s: unknown): number | undefined {
  const m = String(s ?? '').trim().match(/^(\d{1,2}):(\d{2})\s*([ap])\.?m\.?$/i)
  if (!m) return undefined
  return (Number(m[1]) % 12 + (m[3].toLowerCase() === 'p' ? 12 : 0)) * 60 + Number(m[2])
}
export const clockText = (n: number) => {
  const h = Math.floor(n / 60) % 24, m = n % 60
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`
}
const row = (label: string, v: unknown): [string, string][] => (String(v ?? '').trim() ? [[label, String(v).trim()]] : [])
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)

export function calendarItems(rows: Rec[], today: string): CalItem[] {
  const out: CalItem[] = []
  const seen = new Set<string>()

  for (const r of rows) {
    if (r.category !== 'lead' || r.meta?.source !== 'calendar:homicare') continue
    const date = String(r.due_date || '')
    if (!isDate(date)) continue
    seen.add(String(r.meta.sync_key))
    const from = mytMinutes(r.meta.start)
    const end = mytMinutes(r.meta.end)
    const to = from === undefined ? undefined : end !== undefined && end > from ? end : Math.min(from + 60, DAY)
    out.push({
      id: `v${r.id}`, kind: 'visit', date, title: r.title, from, to, done: date < today,
      rows: [...row('Place', r.meta.location), ...row('Notes', r.notes)],
    })
  }
  for (const r of rows) {
    if (r.category !== 'quote' || r.status === 'cancelled' || seen.has(String(r.meta?.visit_key))) continue
    const date = String(r.meta?.visit_date || '')
    if (!isDate(date)) continue
    const from = clockMinutes(r.meta.visit_time)
    out.push({
      id: `q${r.id}`, kind: 'visit', date, title: `Site visit: ${r.meta.customer || r.title}`, from, to: from === undefined ? undefined : from + 60, done: date < today,
      rows: [...row('Place', r.meta.address), ...row('Phone', r.meta.phone), ...row('Quotation', `${r.meta.quote_no || r.title} (${r.status})`)],
    })
  }
  for (const r of rows) {
    if (r.category !== 'task' || r.meta?.source !== 'sheet:timeline') continue
    const date = String(r.meta?.start || ''), end = String(r.due_date || r.meta?.end || '')
    if (!isDate(date) || (end && end < date)) continue // 0-day rows have no real date yet
    const days = isDate(end) ? Math.round((Date.parse(end) - Date.parse(date)) / 86400000) + 1 : 0
    const state = jobState(r)
    out.push({
      id: `j${r.id}`, kind: 'start', date, title: jobPlace(r), tbc: /\(\s*tbc\s*\)/i.test(r.title), done: state === 'completed',
      rows: [
        ...row('Finish', isDate(end) ? `${end.split('-').reverse().join('/')} (${days} day${days === 1 ? '' : 's'})` : ''),
        ...row('Team', r.meta?.owner), ...row('Machines', equipText(r)),
        ...row('Status', state === 'completed' ? 'Completed' : state === 'ongoing' ? 'Ongoing' : 'Upcoming'),
      ],
    })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.from ?? -1) - (b.from ?? -1) || a.title.localeCompare(b.title))
}

// Side-by-side lanes for visits that overlap on the same day.
export function lanes(items: CalItem[]): { item: CalItem; lane: number; of: number }[] {
  const timed = items.filter(i => i.from !== undefined).sort((a, b) => a.from! - b.from!)
  const out: { item: CalItem; lane: number; of: number }[] = []
  let group: typeof out = [], ends: number[] = [], until = -1
  const close = () => { group.forEach(g => { g.of = ends.length }); out.push(...group); group = []; ends = [] }
  for (const item of timed) {
    if (item.from! >= until) { close(); until = -1 }
    let lane = ends.findIndex(e => e <= item.from!)
    if (lane < 0) { lane = ends.length; ends.push(0) }
    ends[lane] = item.to!
    until = Math.max(until, item.to!)
    group.push({ item, lane, of: 1 })
  }
  close()
  return out
}

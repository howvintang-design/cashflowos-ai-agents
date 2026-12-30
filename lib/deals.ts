// The money rules for Homicare, in one place (dashboard, morning brief, bot and
// Payment tab all use this). Pure functions, no network.
//
//  • Sales this month  = the WHOLE invoice total of every deal whose deposit (first
//                        payment) landed in the month. Balance paid later doesn't move it.
//  • Pending payment   = unpaid balance of deals whose job is Ongoing or Completed on
//                        the Daily_Project_Timeline sheet.
//                        Plus BEFORE_TIMELINE: jobs done before that sheet was in use.
//  • Yet to start      = unpaid balance of every other deal (not on the timeline, or not
//                        marked Ongoing / Completed there).
//  • Pending + Yet to start always equals everything unpaid.
import type { Rec } from './records'

const UNPAID = ['waiting', 'overdue', 'unpaid', 'pending']
export const isUnpaid = (r: Rec) => r.category === 'cash_in' && UNPAID.includes((r.status || '').toLowerCase())

export const mytToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' })

// ---------- jobs ----------
export type JobState = 'ongoing' | 'completed' | 'not started'

export function jobState(job: Rec): JobState {
  const stage = String(job.meta?.stage || '').toLowerCase()
  const start = String(job.meta?.start || ''), end = String(job.meta?.end || '')
  // The sheet's Status is worked out from the dates, so a "(TBC)" row with 0 days
  // (end before start) shows Completed although nothing has happened yet.
  if (start && end && end < start) return 'not started'
  if (/on[\s-]*going|in[\s-]*progress/.test(stage)) return 'ongoing'
  if (/complete|done/.test(stage)) return 'completed'
  return 'not started'
}

const isJob = (r: Rec) => r.category === 'task' && r.meta?.source === 'sheet:timeline'

export const ongoingJobs = (rows: Rec[]) =>
  rows.filter(r => isJob(r) && jobState(r) === 'ongoing')
    .sort((a, b) => String(a.meta?.start).localeCompare(String(b.meta?.start)))

// ---------- sales ----------
export type Sale = { inv: string; customer: string; site: string; date: string; total: number; deposit: number }

export function salesIn(rows: Rec[], month: string): Sale[] {
  const first = new Map<string, Rec>() // earliest payment number per invoice = the deposit
  const payNo = (r: Rec) => Number(String(r.meta?.payment).slice(1))
  for (const r of rows) {
    if (r.category !== 'cash_in' || !/^P\d$/.test(String(r.meta?.payment ?? ''))) continue
    const cur = first.get(r.meta.inv_no)
    if (!cur || payNo(r) < payNo(cur)) first.set(r.meta.inv_no, r)
  }
  return [...first.values()]
    .filter(r => (r.due_date || '').startsWith(month))
    .map(r => ({
      inv: String(r.meta.inv_no), customer: String(r.meta.customer || r.title), site: String(r.meta.site || ''),
      date: r.due_date!, total: Number(r.meta.invoice_total) || Number(r.amount), deposit: Number(r.amount),
    }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

// ---------- which timeline job belongs to which invoice ----------
const TITLES = new Set(['mr', 'mrs', 'ms', 'miss', 'madam', 'mdm', 'datuk', 'dato', 'datin', 'dr', 'tan', 'sri', 'puan', 'encik', 'en'])
// Words too common in addresses / job titles to prove anything.
const COMMON = new Set(['jalan', 'jln', 'taman', 'bandar', 'bdr', 'seksyen', 'sek', 'sdn', 'bhd', 'selangor', 'kuala', 'lumpur', 'malaysia', 'the', 'and', 'arrange', 'tbc', 'touch', 'resume', 'painting', 'texture', 'paint', 'spray', 'tile', 'factory'])
const words = (s: string) => (s.toLowerCase().match(/[a-z]+/g) ?? []).map(w => (w.length > 4 ? w.replace(/s$/, '') : w))
const nameWords = (s: string) => {
  const all = words(s).filter(w => w.length > 1)
  const real = all.filter(w => !TITLES.has(w))
  return (real.length ? real : all.slice(-1)).filter(w => w.length > 2 && !COMMON.has(w)) // "Mr Tan" keeps "tan"
}
const siteWords = (s: string) => new Set(words(s).filter(w => w.length > 3 && !COMMON.has(w)))
const houseNos = (s: string) => [...s.matchAll(/\bno[.:\s]*\s*(\d+)/gi)].map(m => String(+m[1]))
const poNos = (s: unknown) => [...String(s ?? '').matchAll(/PO\s*0*(\d+)/gi)].map(m => m[1])
const overlap = (a: string[], b: string[]) => a.some(x => b.includes(x))

// Same word, allowing one letter of difference in long names (a typo in one sheet).
function alike(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const [x, y] = [a.slice(i), b.slice(i)]
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1)
}

type Invoice = { inv: string; customer: string; site: string; quote: string; pos: string[]; finish: string; deposit: string }

function sameDeal(job: Rec, inv: Invoice, nameIsUnique: (w: string) => boolean): boolean {
  const title = job.title
  // 1) Exact numbers: "(123) Name" = INV26123, "(Q456) …" = quotation, PO numbers.
  if (overlap(poNos(job.meta?.po_no), inv.pos)) return true
  const tag = title.match(/^\s*\((Q?)(\d{2,4})\)/i)
  if (tag) return tag[1] ? inv.quote.toUpperCase() === `Q${tag[2]}` : new RegExp(`^INV\\d{2}${tag[2]}$`).test(inv.inv)

  // 2) No number: compare house number, name and place. Different house number = different job.
  //    A job that was over before this deal's deposit belongs to an older deal.
  if (inv.deposit && String(job.meta?.end || job.meta?.start || '') < inv.deposit && jobState(job) !== 'not started') return false
  const jobHouse = houseNos(title)
  const invHouse = houseNos(inv.site).concat((inv.site.match(/^\s*(\d+)\s*,/) ?? []).slice(1))
  const house = overlap(jobHouse, invHouse)
  if (jobHouse.length && invHouse.length && !house) return false
  const tw = words(title)
  const hit = nameWords(inv.customer).filter(w => tw.some(t => alike(t, w)))
  const sw = siteWords(inv.site)
  const places = [...new Set(tw)].filter(w => sw.has(w) && !hit.includes(w)).length
  if (hit.length) return house || places > 0 || hit.some(nameIsUnique)
  if (house && places >= 2) return true
  return house && !!inv.finish && inv.finish === job.meta?.end
}

// Finished jobs from before the Daily_Project_Timeline was in use, so they will never be
// on it (owner's decision, 2026-12-31). Counted as completed.
const BEFORE_TIMELINE = new Set(['INV26148', 'INV26155'])

export type Owed = { r: Rec; job: Rec | null; state: JobState | null }

export function splitOwed(rows: Rec[]): { pending: Owed[]; notStarted: Owed[]; pendingTotal: number; notStartedTotal: number } {
  const jobs = rows.filter(isJob)
  // How many different invoices share a name (a common surname alone proves nothing).
  const owners = new Map<string, Set<string>>()
  for (const r of rows) {
    if (r.category !== 'cash_in' || !r.meta?.inv_no) continue
    for (const w of nameWords(String(r.meta.customer || ''))) owners.set(w, (owners.get(w) ?? new Set()).add(String(r.meta.inv_no)))
  }
  const deposits = new Map<string, string>()
  for (const r of rows) {
    if (r.category === 'cash_in' && r.meta?.payment === 'P1' && r.due_date) deposits.set(String(r.meta.inv_no), r.due_date)
  }
  const unique = (w: string) => owners.get(w)?.size === 1

  const pending: Owed[] = [], notStarted: Owed[] = []
  for (const r of rows.filter(isUnpaid)) {
    const inv: Invoice = {
      inv: String(r.meta?.inv_no || ''), customer: String(r.meta?.customer || r.title), site: String(r.meta?.site || ''),
      quote: String(r.meta?.quote_no || ''), pos: poNos(r.meta?.po_no), finish: r.due_date || '', deposit: deposits.get(String(r.meta?.inv_no)) || '',
    }
    const mine = jobs.filter(j => sameDeal(j, inv, unique))
    // Several rows for one deal (main job, resume, touch up): started once = started.
    const job = mine.find(j => jobState(j) === 'ongoing') ?? mine.find(j => jobState(j) === 'completed') ?? mine[0] ?? null
    const state = job ? jobState(job) : BEFORE_TIMELINE.has(inv.inv) ? 'completed' : null
    ;(state === 'ongoing' || state === 'completed' ? pending : notStarted).push({ r, job, state })
  }
  const total = (xs: Owed[]) => Math.round(xs.reduce((s, x) => s + Number(x.r.amount || 0), 0) * 100) / 100
  return { pending, notStarted, pendingTotal: total(pending), notStartedTotal: total(notStarted) }
}

// How long money has been owed: from the finish date, or the last payment if there is none.
export function owedDays(r: Rec): { from: string; days: number | null } {
  const from = String(r.due_date || r.meta?.last_paid || '')
  return { from, days: from ? Math.floor((Date.parse(mytToday()) - Date.parse(from)) / 86400000) : null }
}

export const whyNotStarted = ({ r, job }: Owed) =>
  job ? `Timeline: ${job.meta?.end < job.meta?.start ? 'no dates set (0 days)' : `${job.meta?.stage || 'no status'}, starts ${job.meta?.start}`}`
    : r.due_date ? `Has finish date ${r.due_date} but is not on the timeline` : 'Not on the timeline'

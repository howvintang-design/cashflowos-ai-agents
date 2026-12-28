// Who has which machine on which day, from the jobs synced off the
// Daily Project Timeline (meta.compressor / water_jet / scaffolding / ladder)
// and the "How Many We Own" row (category 'equipment'). Pure functions.
import type { Rec } from './records'

export const EQUIP = [
  { key: 'compressor', label: 'Compressor' },
  { key: 'water_jet', label: 'Water jet' },
  { key: 'scaffolding', label: 'Scaffolding' },
  { key: 'ladder', label: 'Ladder' },
] as const
export type EquipKey = (typeof EQUIP)[number]['key']

const UNLIMITED = 500 // the sheet uses 999 for "no limit"

export function ownedOf(rows: Rec[]): Partial<Record<EquipKey, number>> {
  const r = rows.find(x => x.category === 'equipment')
  const out: Partial<Record<EquipKey, number>> = {}
  for (const e of EQUIP) {
    const n = Number(r?.meta?.[e.key] || 0)
    if (n > 0 && n < UNLIMITED) out[e.key] = n
  }
  return out
}

export const jobEquip = (r: Rec) =>
  EQUIP.filter(e => Number(r.meta?.[e.key] || 0) > 0).map(e => ({ ...e, n: Number(r.meta[e.key]) }))

export const equipText = (r: Rec) =>
  jobEquip(r).map(e => (e.n > 1 ? `${e.n} ${e.label.toLowerCase()}` : e.label.toLowerCase())).join(', ')

export const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10)
}

// ---------- Machineries tab: today + the next 14 days ----------
export const PLAN_DAYS = 15 // today plus 14

export type MachineJob = { r: Rec; n: number; from: number; to: number } // from/to = day columns, 0 = today
export type MachinePlan = { key: EquipKey; label: string; own?: number; used: number[]; jobs: MachineJob[] }
export type Shortage = { label: string; from: string; to: string; need: number; own: number; where: string[] }

const startOf = (r: Rec) => String(r.meta?.start || r.due_date || '')
const endOf = (r: Rec) => String(r.due_date || r.meta?.start || '')
const isLive = (r: Rec) => r.category === 'task' && (r.status || '').toLowerCase() !== 'done' && !!startOf(r)

// "(Q613) Kenneth @ No.343 Seremban" → "Kenneth @ No.343 Seremban"
export const jobPlace = (r: Rec) => r.title.replace(/^\s*\([^)]*\)\s*/, '') || r.title

export function planMachines(rows: Rec[], today: string): { days: string[]; machines: MachinePlan[]; shortages: Shortage[]; noMachine: Rec[] } {
  const days = Array.from({ length: PLAN_DAYS }, (_, i) => addDays(today, i))
  const last = days[days.length - 1]
  const owned = ownedOf(rows)
  const live = rows.filter(r => isLive(r) && startOf(r) <= last && endOf(r) >= today && endOf(r) >= startOf(r)) // 0-day rows are not scheduled yet
    .sort((a, b) => startOf(a).localeCompare(startOf(b)) || a.title.localeCompare(b.title))

  const machines = EQUIP.map(e => {
    const jobs = live.filter(r => Number(r.meta?.[e.key] || 0) > 0).map(r => ({
      r, n: Number(r.meta[e.key]),
      from: Math.max(0, days.indexOf(startOf(r))), // started before today → starts at the left edge
      to: endOf(r) >= last ? days.length - 1 : days.indexOf(endOf(r)),
    }))
    const used = days.map((_, i) => jobs.reduce((s, j) => s + (j.from <= i && j.to >= i ? j.n : 0), 0))
    return { key: e.key, label: e.label, own: owned[e.key], used, jobs }
  })

  // Days in a row with the same shortage are one alert.
  const shortages: Shortage[] = []
  for (const m of machines) {
    if (m.own === undefined) continue
    let open: (Shortage & { i: number }) | null = null
    m.used.forEach((need, i) => {
      if (need <= m.own!) { open = null; return }
      const where = m.jobs.filter(j => j.from <= i && j.to >= i).map(j => `${jobPlace(j.r)}${j.n > 1 ? ` (${j.n})` : ''}`)
      if (open && open.need === need && open.where.join() === where.join()) { open.to = days[i]; return }
      open = { label: m.label, from: days[i], to: days[i], need, own: m.own!, where, i }
      shortages.push(open)
    })
  }
  shortages.sort((a, b) => a.from.localeCompare(b.from))
  return { days, machines, shortages, noMachine: live.filter(r => r.meta?.source === 'sheet:timeline' && !jobEquip(r).length) }
}

export const dayText = (iso: string) =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })

export const shortText = (s: Shortage) =>
  `${s.label}: ${s.need - s.own} short, ${s.from === s.to ? dayText(s.from) : `${dayText(s.from)} to ${dayText(s.to)}`} (need ${s.need}, own ${s.own})`

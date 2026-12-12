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

// Jobs on site on a day (not marked done), with what each one holds.
export function usageOn(rows: Rec[], day: string) {
  const jobs = rows.filter(r =>
    r.category === 'task' && (r.status || '').toLowerCase() !== 'done' &&
    (r.meta?.start || '') <= day && (r.due_date || r.meta?.start || '') >= day)
  const used: Record<EquipKey, number> = { compressor: 0, water_jet: 0, scaffolding: 0, ladder: 0 }
  for (const j of jobs) for (const e of jobEquip(j)) used[e.key] += e.n
  return { jobs, used }
}

export const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10)
}

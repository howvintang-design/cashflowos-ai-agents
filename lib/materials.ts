// Materials, in one place (Material tab, the move form, 8am brief). Pure functions, no network.
//
//  Stock now = the STOCK tab of the HOMICARE INVENTORY SYSTEM sheet
//              + every "move in" − every "move out" entered in the app.
//  App moves are their own rows (meta.source 'app:material'), so a sheet sync never
//  touches them and the sheet's own numbers are never changed by the app.
import type { Rec } from './records'

export const STORE = 'Office Store'
export const APP_SOURCE = 'app:material'
export const REMOVED = 'material_move_removed' // a move entered by mistake: kept, but not counted

export type Cans = { full: number; half: number; partial: number }
export type StockLine = Cans & { name: string; location: string }

export const itemKey = (name: unknown) => String(name ?? '').trim().replace(/\s+/g, ' ').toUpperCase()
const cansOf = (r: Rec): Cans => ({ full: Number(r.meta?.full || 0), half: Number(r.meta?.half || 0), partial: Number(r.meta?.partial || 0) })
export const qtyText = (c: Cans) =>
  [c.full && `${c.full} full`, c.half && `${c.half} half`, c.partial && `${c.partial} part`].filter(Boolean).join(', ') || '0'
export const isAppMove = (r: Rec) => r.category === 'material_move' && r.meta?.source === APP_SOURCE

export function stockNow(rows: Rec[]): StockLine[] {
  const at = (name: string, location: string) => itemKey(name) + '|' + location.toLowerCase()
  const map = new Map<string, StockLine>()
  for (const r of rows) {
    if (r.category !== 'stock') continue
    const location = String(r.meta?.location || STORE)
    map.set(at(r.title, location), { name: r.title, location, ...cansOf(r) })
  }
  for (const r of rows) {
    if (!isAppMove(r)) continue
    const k = at(r.title, STORE), c = cansOf(r), sign = r.status === 'in' ? 1 : -1
    const line = map.get(k) ?? { name: r.title, location: STORE, full: 0, half: 0, partial: 0 }
    line.full += sign * c.full; line.half += sign * c.half; line.partial += sign * c.partial
    map.set(k, line)
  }
  return [...map.values()].sort((a, b) => a.location.localeCompare(b.location) || a.name.localeCompare(b.name, 'en', { numeric: true }))
}

export const isEmpty = (s: Cans) => !s.full && !s.half && !s.partial

// Every item that can be picked: the sheet's ITEMS list + anything already in stock.
export function itemNames(rows: Rec[]): string[] {
  const names = new Map<string, string>()
  const list = rows.find(r => r.category === 'stock_items')?.meta?.items
  for (const n of [...(Array.isArray(list) ? list : []), ...stockNow(rows).map(s => s.name)]) {
    const t = String(n).trim()
    if (t && !names.has(itemKey(t))) names.set(itemKey(t), t)
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
}

export type MoveLine = { item: string } & Cans

// Tidy + check what the form sent. `rows` = everything saved so far.
export function checkMove(rows: Rec[], dir: 'in' | 'out', lines: MoveLine[]): { lines: MoveLine[] } | { error: string } {
  if (!lines.length) return { error: 'Add at least one item.' }
  if (lines.length > 30) return { error: 'Too many items in one go (30 at most).' }
  const known = new Map(itemNames(rows).map(n => [itemKey(n), n]))
  const merged = new Map<string, MoveLine>() // the same item twice = one line
  for (const l of lines) {
    const k = itemKey(l.item)
    if (!k) return { error: 'Pick an item on every line.' }
    if (k.length > 60) return { error: 'That item name is too long.' }
    const name = known.get(k) ?? l.item.trim().replace(/\s+/g, ' ')
    for (const v of [l.full, l.half, l.partial]) {
      if (!Number.isInteger(v) || v < 0 || v > 999) return { error: `${name}: use whole numbers for the cans.` }
    }
    if (isEmpty(l)) return { error: `${name}: enter how many cans.` }
    const m = merged.get(k) ?? { item: name, full: 0, half: 0, partial: 0 }
    m.full += l.full; m.half += l.half; m.partial += l.partial
    merged.set(k, m)
  }
  if (dir === 'out') {
    const stock = new Map(stockNow(rows).filter(s => s.location === STORE).map(s => [itemKey(s.name), s]))
    for (const [k, l] of merged) {
      const s = stock.get(k) ?? { full: 0, half: 0, partial: 0 }
      if (l.full > s.full || l.half > s.half || l.partial > s.partial) {
        return { error: `${l.item}: the store has ${qtyText(s)}, you entered ${qtyText(l)}. If the list is wrong, move the missing cans in first with "Stock count" as the place.` }
      }
    }
  }
  return { lines: [...merged.values()] }
}

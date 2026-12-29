// PO check for upcoming projects, in one place (Dashboard, Tasks tab, 8am Telegram brief).
// Pure functions, no network. Source: the Daily Project Timeline sheet.
//
//  • PO made       = the "PO no." column has a number in it. (Send Date is NOT proof:
//                    it is filled in even when no PO exists.)
//  • Not needed    = someone typed "no need", "not needed", "no PO" or "N/A" in "PO no.".
//  • Make PO now   = no PO and the project starts within PO_REMIND_DAYS days.
import type { Rec } from './records'
import { jobState } from './deals'
import { addDays, dayText, jobPlace } from './equipment'

export const PO_REMIND_DAYS = 7

export type PoState = 'made' | 'not needed' | 'make now' | 'later'
export type PoRow = { r: Rec; start: string; days: number; makeBy: string; state: PoState; po: string; note: string }

export function upcomingPOs(rows: Rec[], today: string): PoRow[] {
  return rows
    .filter(r => r.category === 'task' && r.meta?.source === 'sheet:timeline' && String(r.meta?.start || '') >= today && jobState(r) !== 'completed')
    .map(r => {
      const start = String(r.meta.start)
      const days = Math.round((Date.parse(start) - Date.parse(today)) / 86400000)
      const po = String(r.meta?.po_no || '').trim()
      const state: PoState = /\d/.test(po) ? 'made'
        : /no\s*need|not\s*need|no\s*po|\bn\s*\/?\s*a\b/i.test(po) ? 'not needed'
        : days <= PO_REMIND_DAYS ? 'make now' : 'later'
      return { r, start, days, makeBy: addDays(start, -PO_REMIND_DAYS), state, po, note: String(r.meta?.po_status || '') }
    })
    .sort((a, b) => a.start.localeCompare(b.start) || a.r.title.localeCompare(b.r.title))
}

export const inDays = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`)
export const poText = (p: PoRow) => `${jobPlace(p.r)}: starts ${dayText(p.start)} (${inDays(p.days)})`

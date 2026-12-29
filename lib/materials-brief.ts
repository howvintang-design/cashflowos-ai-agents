import type { Rec } from './records'
import { planMachines, shortText } from './equipment'
import { upcomingPOs, poText } from './po'
import { stockNow } from './materials'

// The 8am materials brief text (Telegram HTML). Pure: rows in, message out.
const LOW_FULL_CANS = 1 // "running low" = this many full cans or fewer at the store

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export const mytDate = (offsetDays = 0) =>
  new Date(Date.now() + offsetDays * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' })

export function buildMaterialsBrief(rows: Rec[], today = mytDate(0), syncNote = ''): string {
  const yesterday = new Date(Date.parse(today + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10)
  const moves = rows.filter(r => r.category === 'material_move')
  // Sheet stock + moves entered in the app, in the shape used below.
  const stock = stockNow(rows).map(s => ({ title: s.name, meta: s }))

  const yMoves = moves.filter(r => r.due_date === yesterday)
  let movesBlock: string
  if (yMoves.length) {
    movesBlock = yMoves
      .slice(0, 15)
      .map(r => `${r.status === 'in' ? '⬇️' : '⬆️'} ${esc(r.title)} · ${esc(r.meta?.qty)} · ${esc(r.meta?.from || '?')} → ${esc(r.meta?.to || '?')}${r.meta?.staff ? ` (${esc(r.meta.staff)})` : ''}`)
      .join('\n')
    if (yMoves.length > 15) movesBlock += `\n…and ${yMoves.length - 15} more`
  } else {
    const last = moves.map(r => r.due_date || '').filter(Boolean).sort().pop()
    movesBlock = `No moves recorded yesterday.${last ? ` Last move logged: ${last}.` : ''}`
  }

  const low = stock
    .filter(r => /store/i.test(String(r.meta?.location || '')))
    .filter(r => Number(r.meta?.full || 0) <= LOW_FULL_CANS)
    .sort((a, b) => Number(a.meta?.full || 0) - Number(b.meta?.full || 0) || a.title.localeCompare(b.title))
  const out = low.filter(r => Number(r.meta?.full || 0) + Number(r.meta?.half || 0) + Number(r.meta?.partial || 0) === 0)
  const nearly = low.filter(r => !out.includes(r))
  const lowBlock = low.length
    ? [
        out.length ? `❌ Out: ${out.slice(0, 30).map(r => esc(r.title)).join(', ')}${out.length > 30 ? ` +${out.length - 30} more` : ''}` : '',
        nearly.length ? `⚠️ Low: ${nearly.slice(0, 40).map(r => `${esc(r.title)} (${r.meta?.full || 0}F/${r.meta?.half || 0}H/${r.meta?.partial || 0}P)`).join(', ')}${nearly.length > 40 ? ` +${nearly.length - 40} more` : ''}` : '',
      ].filter(Boolean).join('\n')
    : 'Nothing low in the store.'

  // Only speaks up when a day in the next 14 needs more machines than we own.
  const short = planMachines(rows, today).shortages
  const machineBlock = short.length
    ? `🚨 <b>Not enough machines</b>\n${short.slice(0, 8).map(s => `• ${esc(shortText(s))}\n  At: ${esc(s.where.join(', '))}`).join('\n')}${short.length > 8 ? `\n…and ${short.length - 8} more, see Machineries` : ''}\n\n`
    : ''

  // Every morning from 7 days before the start, until a PO number is in the sheet.
  const noPo = upcomingPOs(rows, today).filter(p => p.state === 'make now')
  const poBlock = noPo.length
    ? `📝 <b>Make PO (${noPo.length})</b>\n${noPo.slice(0, 10).map(p => `• ${esc(poText(p))}`).join('\n')}${noPo.length > 10 ? `\n…and ${noPo.length - 10} more, see Dashboard` : ''}\n<i>Then fill in "PO no." on the timeline sheet.</i>\n\n`
    : ''

  return (
    poBlock +
    machineBlock +
    `🪣 <b>HOMICARE materials — ${today}</b>\n\n` +
    `<b>Moves yesterday (${yesterday})</b>\n${movesBlock}\n\n` +
    `<b>Store stock (≤${LOW_FULL_CANS} full can)</b>\n${lowBlock}` +
    (syncNote ? `\n\n<i>${esc(syncNote)}</i>` : '')
  )
}


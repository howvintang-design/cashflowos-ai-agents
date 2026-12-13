// Pure helpers for the Homicare Quotation agent (no I/O — easy to test).

export type QuoteLine = { desc: string; qty: number; unit: string; rate: number; amount: number }

const num = (s: string) => Number(String(s).replace(/,/g, ''))
const r2 = (n: number) => Math.round(n * 100) / 100

// ---- Calendar event → customer details ------------------------------------
// Sales puts name, phone and site address on the event. We accept them anywhere:
// title, location or description. Address = location if set, else the leftover text.
const PHONE = /(\+?6?0\s*1[0-9][\d\s-]{6,11}\d|\+?6?0\s*[3-9][\d\s-]{6,10}\d)/
const NOISE = /\b(site\s*visit|visit|survey|appointment|appt|homicare)\b/gi

export function parseVisit(summary = '', description = '', location = ''): { name: string; phone: string; address: string } {
  const all = `${summary}\n${description}\n${location}`
  const phone = (all.match(PHONE)?.[1] ?? '').replace(/[\s-]/g, '')
  const scrub = (s: string) =>
    s.replace(PHONE, ' ').replace(NOISE, ' ').replace(/^[\s:|,–—-]+|[\s:|,–—-]+$/g, '').replace(/\s{2,}/g, ' ').trim()
  let name = scrub(summary.split(/\s[|–—-]\s/)[0] ?? summary) || scrub(summary)
  let address = location.trim()
  if (!address) {
    // First description line that isn't the phone or the name.
    address = description
      .split(/\r?\n/)
      .map(l => scrub(l.replace(/<[^>]+>/g, ' ')))
      .filter(l => l && l.toLowerCase() !== name.toLowerCase() && !/^(name|phone|tel|hp)\b/i.test(l))
      .map(l => l.replace(/^(address|addr|site|location)\s*[:=-]\s*/i, ''))
      .join(', ')
  }
  // "Mr Lee, No 20 Jalan X" in the title with no other address → split on the first comma.
  if (!address && name.includes(',')) {
    const [n, ...rest] = name.split(',')
    name = n.trim(); address = rest.join(',').trim()
  }
  return { name: name || 'Customer', phone, address }
}

// ---- Salesman's reply → priced lines ---------------------------------------
// One item per line. Accepts e.g.
//   Living hall 450 sqft @ 8.50       Kitchen 120sqft x RM12
//   Staircase 2 units x 350           Transport RM 300       Discount RM 200
const N = '([\\d][\\d,]*(?:\\.\\d+)?)'
const UNIT = '(sq\\.?\\s*ft|sqft|sf|ft2|kaki|units?|pcs?|nos?|m2|lots?)?'
const PRICED = new RegExp(`^(.*?)[\\s,:=-]*${N}\\s*${UNIT}\\s*(?:@|x|×|\\*|at)\\s*(?:rm\\s*)?${N}\\s*(?:\\/\\s*\\w+|psf)?\\s*$`, 'i')
const LUMP = new RegExp(`^(.*?)[\\s,:=-]*rm\\s*${N}\\s*(?:lump\\s*-?\\s*sum|l\\/?s|nett?|only|total)?\\s*$`, 'i')

function unitOf(u?: string): string {
  if (!u) return 'sqft'
  const s = u.toLowerCase().replace(/[\s.]/g, '')
  if (/^(sqft|sf|ft2|kaki)$/.test(s)) return 'sqft'
  if (/^units?$/.test(s)) return 'unit'
  if (/^(pcs?|nos?)$/.test(s)) return 'pc'
  if (s === 'm2') return 'm²'
  return 'lot'
}

export function parseLines(text: string): { lines: QuoteLine[]; unread: string[]; remark: string; scope: string[] } {
  const lines: QuoteLine[] = []
  const unread: string[] = []
  const remarks: string[] = []
  const scope: string[] = []
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '').trim()
    if (!l) continue
    const rem = l.match(/^(remarks?|notes?|nota)\s*[:=-]\s*(.+)$/i)
    if (rem) { remarks.push(rem[2].trim()); continue }
    const sc = l.match(/^(scope(?:\s*of\s*work)?)\s*[:=-]\s*(.+)$/i)
    if (sc) { scope.push(...sc[2].split(/\s*[;,]\s*/).filter(Boolean)); continue }
    const p = l.match(PRICED)
    if (p) {
      const qty = num(p[2]), rate = num(p[4])
      if (qty > 0 && rate > 0) {
        lines.push({ desc: p[1].trim() || `Item ${lines.length + 1}`, qty, unit: unitOf(p[3]), rate, amount: r2(qty * rate) })
        continue
      }
    }
    const s = l.match(LUMP)
    if (s && num(s[2]) > 0) {
      const desc = s[1].trim() || `Item ${lines.length + 1}`
      const neg = /\b(discount|less|deduct|minus|rebate)\b/i.test(desc)
      const amt = num(s[2]) * (neg ? -1 : 1)
      lines.push({ desc, qty: 1, unit: 'lot', rate: amt, amount: r2(amt) })
      continue
    }
    unread.push(l)
  }
  return { lines, unread, remark: remarks.join(' '), scope }
}

export const totalOf = (lines: QuoteLine[]) => r2(lines.reduce((s, l) => s + l.amount, 0))

export const money = (n: number) =>
  `RM ${Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// The line table as Telegram HTML.
export function linesHtml(lines: QuoteLine[]): string {
  return lines
    .map((l, i) =>
      l.unit === 'lot' && l.qty === 1
        ? `${i + 1}. ${esc(l.desc)} — <b>${money(l.amount)}</b>`
        : `${i + 1}. ${esc(l.desc)} — ${l.qty.toLocaleString('en-MY')} ${l.unit} × ${money(l.rate)} = <b>${money(l.amount)}</b>`,
    )
    .join('\n')
}

export const HOW_TO_REPLY =
  '<b>Reply to this message</b> with one item per line, e.g.\n' +
  '<code>Living hall wall 450 sqft @ 8.50\nFence 120 sqft x 12\nPillar 2 units x 350\nTransport RM 300\nDiscount RM 200\nScope: Spray Coating Works\nRemark: 3 coats, 5 days work</code>'

// Turn saved lines back into reply text, so Modify can be copied, edited and sent back.
export function linesToText(lines: QuoteLine[], scope?: string[], remark?: string): string {
  const rows = lines.map(l =>
    l.unit === 'lot' && l.qty === 1 ? `${l.desc} RM ${Math.abs(l.amount)}` : `${l.desc} ${l.qty} ${l.unit === 'unit' ? 'units' : l.unit} @ ${l.rate}`)
  if (scope?.length) rows.push(`Scope: ${scope.join('; ')}`)
  if (remark) rows.push(`Remark: ${remark}`)
  return rows.join('\n')
}

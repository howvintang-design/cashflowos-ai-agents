import { Pdf } from './pdf'
import { money, type QuoteLine } from './quote-parse'

export type QuoteDoc = {
  quote_no: string
  date: string            // YYYY-MM-DD
  customer: string
  phone?: string
  address?: string
  visit_date?: string
  lines: QuoteLine[]
  total: number
  remark?: string
  revision?: number
}

const TEAL: [number, number, number] = [0.055, 0.604, 0.627]
const fmtDate = (d?: string) => (d ? new Date(d + 'T00:00:00+08:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' }) : '')
const plusDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const n2 = (n: number) => Number(n).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function buildQuotePdf(q: QuoteDoc): Buffer {
  const p = new Pdf()
  const L = 40, R = p.width - 40

  // Header band
  p.box(0, 0, p.width, 86, TEAL)
  p.text('HOMICARE', L, 44, { size: 24, bold: true, color: [1, 1, 1] })
  p.text('Spray granite coating', L, 64, { size: 10, color: [0.9, 0.97, 0.97] })
  p.text('QUOTATION', R, 44, { size: 18, bold: true, align: 'right', color: [1, 1, 1] })
  p.text(q.quote_no + (q.revision && q.revision > 1 ? `  (rev ${q.revision})` : ''), R, 64, { size: 10, align: 'right', color: [0.9, 0.97, 0.97] })

  // Customer + quote facts
  let y = 120
  p.text('QUOTE TO', L, y, { size: 8, bold: true, color: [0.45, 0.45, 0.45] })
  p.text('DETAILS', 360, y, { size: 8, bold: true, color: [0.45, 0.45, 0.45] })
  y += 16
  p.text(q.customer, L, y, { size: 12, bold: true })
  const facts: [string, string][] = [
    ['Date', fmtDate(q.date)],
    ['Valid until', fmtDate(plusDays(q.date, 30))],
    ...(q.visit_date ? [['Site visit', fmtDate(q.visit_date)] as [string, string]] : []),
  ]
  facts.forEach(([k, v], i) => {
    p.text(k, 360, y + i * 15, { size: 9, color: [0.45, 0.45, 0.45] })
    p.text(v, R, y + i * 15, { size: 9, align: 'right' })
  })
  let cy = y + 15
  if (q.phone) { p.text(q.phone, L, cy, { size: 10 }); cy += 14 }
  if (q.address) for (const ln of p.wrap(q.address, 280, 10)) { p.text(ln, L, cy, { size: 10 }); cy += 13 }
  y = Math.max(cy, y + facts.length * 15) + 22

  // Table
  const col = { no: L + 6, desc: L + 30, qty: 340, rate: 440, amt: R - 6 }
  const head = () => {
    p.box(L, y - 13, R - L, 20, [0.94, 0.97, 0.97])
    p.text('#', col.no, y, { size: 9, bold: true })
    p.text('Description', col.desc, y, { size: 9, bold: true })
    p.text('Qty', col.qty, y, { size: 9, bold: true, align: 'right' })
    p.text('Rate (RM)', col.rate, y, { size: 9, bold: true, align: 'right' })
    p.text('Amount (RM)', col.amt, y, { size: 9, bold: true, align: 'right' })
    y += 22
  }
  head()
  q.lines.forEach((l, i) => {
    const desc = p.wrap(l.desc, col.qty - col.desc - 60, 10)
    const h = Math.max(1, desc.length) * 13 + 8
    if (y + h > p.height - 140) { p.newPage(); y = 60; head() }
    const lump = l.unit === 'lot' && l.qty === 1
    p.text(String(i + 1), col.no, y, { size: 10 })
    desc.forEach((d, k) => p.text(d, col.desc, y + k * 13, { size: 10 }))
    p.text(lump ? '-' : `${l.qty.toLocaleString('en-MY')} ${l.unit}`, col.qty, y, { size: 10, align: 'right' })
    p.text(lump ? '-' : n2(l.rate), col.rate, y, { size: 10, align: 'right' })
    p.text(n2(l.amount), col.amt, y, { size: 10, align: 'right', color: l.amount < 0 ? [0.75, 0.2, 0.15] : undefined })
    y += h
    p.line(L, y - 10, R, y - 10)
  })

  // Total
  if (y > p.height - 150) { p.newPage(); y = 60 }
  y += 8
  p.box(330, y - 15, R - 330, 26, TEAL)
  p.text('TOTAL', 342, y + 2, { size: 11, bold: true, color: [1, 1, 1] })
  p.text(money(q.total), R - 10, y + 2, { size: 12, bold: true, align: 'right', color: [1, 1, 1] })
  y += 40

  if (q.remark) {
    p.text('REMARKS', L, y, { size: 8, bold: true, color: [0.45, 0.45, 0.45] })
    y += 14
    for (const ln of p.wrap(q.remark, R - L, 10)) { p.text(ln, L, y, { size: 10 }); y += 13 }
    y += 10
  }

  // Footer
  const fy = p.height - 50
  p.line(L, fy - 14, R, fy - 14)
  p.text('This quotation is valid for 30 days from the date above.', L, fy, { size: 8, color: [0.45, 0.45, 0.45] })
  p.text('Homicare', R, fy, { size: 8, bold: true, align: 'right', color: [0.45, 0.45, 0.45] })
  return p.bytes()
}

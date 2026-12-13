import { Pdf } from './pdf'
import { money, type QuoteLine } from './quote-parse'

// Homicare "ESTIMATE QUOTATION" — laid out like Desktop\How Vin\Homicare\Quotation Format.xlsx.

export type QuoteDoc = {
  quote_no: string
  date: string            // YYYY-MM-DD
  customer: string
  phone?: string
  address?: string
  visit_date?: string
  scope?: string[]        // "Spray Coating Works" by default
  lines: QuoteLine[]
  total: number
  remark?: string         // extra remark from sales (added under the standard remarks)
  revision?: number
  draft?: boolean         // true until approved → "DRAFT" banner
}

const COMPANY = {
  name: 'Homicare (003207876-W)',
  address: ['D-2-3A, M-AVENUE', 'Jalan 1/38A, Segambut Bahagia', '51200 Kuala Lumpur'],
  tel: 'Tel: +6011- 6192 2929',
  bank: ['HONG LEONG BANK', '19300061575', 'HOMICARE ENTERPRISE'],
}
const REMARKS = [
  '*Inclusive of (2) two color code for spray texture coating.',
  '*Price quoted excluded any treatment or rectification for wall unevenness on existing wall areas.',
  '*Price quoted excluded for skim wall service, plastering wall service & scaffolding.',
  '*For any additional work other than stated as in quotation will be claimed as Variation Order.',
  '*If there any defect caused by others contractor after handover, all touch-up works are with charges.',
]
const WARRANTY = [
  '*Five (5) years warranty applicable for product Suzuka Magic Granite/Stony Coat/ Ceramic Coating',
  '-Warranty covered for large area shedding or peeling due to materials defect upon inspection on site.',
  '-Warranty not covered for natural disasters & human caused damaged.',
]
const TERMS = [
  '1. Confirmation Payment: 50% Upon confirmation of the project.',
  '2. Completion Payment: 50% Upon successful completion of all project deliverables and acceptance by the Client.',
]

const BLUE: [number, number, number] = [0, 0.69, 0.94] // #00B0F0 (header fill in the Excel)
const GREY: [number, number, number] = [0.42, 0.42, 0.42]
const fmtDate = (d?: string) => (d ? new Date(d + 'T00:00:00+08:00').toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' }) : '')
const n2 = (n: number) => Number(n).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function buildQuotePdf(q: QuoteDoc): Buffer {
  const p = new Pdf()
  const L = 36, R = p.width - 36
  let y = 46

  if (q.draft) {
    p.box(0, 0, p.width, 18, [1, 0.93, 0.8])
    p.text('DRAFT - for approval, not yet sent to customer', p.width / 2, 12.5, { size: 8, bold: true, align: 'center', color: [0.6, 0.35, 0] })
  }

  // Letterhead (left) + title block (right)
  p.text(COMPANY.name, L, y, { size: 17, bold: true })
  p.text('ESTIMATE QUOTATION', R, y, { size: 15, bold: true, align: 'right' })
  y += 16
  COMPANY.address.forEach((a, i) => p.text(a, L, y + i * 12, { size: 9 }))
  p.text(COMPANY.tel, L, y + 36, { size: 9 })
  p.text('Date :', 400, y, { size: 9, bold: true }); p.text(fmtDate(q.date), R, y, { size: 9, align: 'right' })
  p.text('Quotation Ref:', 400, y + 12, { size: 9, bold: true })
  p.text(q.quote_no + (q.revision && q.revision > 1 ? ` (rev ${q.revision})` : ''), R, y + 12, { size: 9, align: 'right' })
  y += 58
  p.line(L, y - 8, R, y - 8, { gray: 0.75 })

  // Scope (left) + customer (right)
  const RX = 320
  p.text(`Attn: ${q.customer}`, RX, y, { size: 10, bold: true })
  p.text(`Contact : ${q.phone || '-'}`, RX, y + 13, { size: 10 })
  y += 32
  p.text('Scope Of Work', L, y, { size: 10, bold: true })
  p.text('Site Address', RX, y, { size: 10, bold: true })
  const scope = (q.scope?.length ? q.scope : ['Spray Coating Works']).map(s => `- ${s}`)
  let ly = y + 13
  for (const s of scope) for (const ln of p.wrap(s, RX - L - 20, 10)) { p.text(ln, L, ly, { size: 10 }); ly += 12 }
  let ry = y + 13
  for (const ln of p.wrap(q.address || '-', R - RX, 10)) { p.text(ln, RX, ry, { size: 10 }); ry += 12 }
  if (q.visit_date) { p.text(`Site visit: ${fmtDate(q.visit_date)}`, RX, ry + 2, { size: 8, color: GREY }); ry += 12 }
  y = Math.max(ly, ry) + 18

  // Item table: Item | Description | Unit Rate (RM) | Quantity | Amount
  const col = { item: L + 18, desc: L + 44, rate: 395, qty: 470, amt: R - 6 }
  const head = () => {
    p.box(L, y - 13, R - L, 20, BLUE)
    p.text('Item', col.item, y, { size: 9, bold: true, align: 'center' })
    p.text('Description', col.desc, y, { size: 9, bold: true })
    p.text('Unit Rate (RM)', col.rate, y, { size: 9, bold: true, align: 'right' })
    p.text('Quantity', col.qty, y, { size: 9, bold: true, align: 'right' })
    p.text('Amount', col.amt, y, { size: 9, bold: true, align: 'right' })
    y += 21
  }
  head()
  q.lines.forEach((l, i) => {
    const desc = p.wrap(l.desc, col.rate - col.desc - 70, 10)
    const h = Math.max(1, desc.length) * 12 + 9
    if (y + h > p.height - 60) { p.newPage(); y = 50; head() }
    const lump = l.unit === 'lot' && l.qty === 1
    p.text(String(i + 1), col.item, y, { size: 10, align: 'center' })
    desc.forEach((d, k) => p.text(d, col.desc, y + k * 12, { size: 10 }))
    p.text(lump ? n2(l.amount) : n2(l.rate), col.rate, y, { size: 10, align: 'right' })
    p.text(lump ? '1 lot' : `${l.qty.toLocaleString('en-MY')} ${l.unit}`, col.qty, y, { size: 10, align: 'right' })
    p.text(n2(l.amount), col.amt, y, { size: 10, align: 'right', color: l.amount < 0 ? [0.75, 0.2, 0.15] : undefined })
    y += h
    p.line(L, y - 10, R, y - 10)
  })

  // Totals
  const need = (h: number) => { if (y + h > p.height - 40) { p.newPage(); y = 50 } }
  need(50)
  y += 6
  p.text('Sub Total :', col.qty, y, { size: 10, align: 'right' })
  p.text(money(q.total), col.amt, y, { size: 10, bold: true, align: 'right' })
  y += 16
  p.text('50% Deposit:', col.qty, y, { size: 10, bold: true, align: 'right' })
  p.text(money(Math.round(q.total * 50) / 100), col.amt, y, { size: 10, bold: true, align: 'right' })
  y += 26

  // Remarks + warranty
  const block = (title: string, rows: string[], size = 9) => {
    need(16 + rows.length * 12)
    p.text(title, L, y, { size: 10, bold: true }); y += 13
    for (const r of rows) for (const ln of p.wrap(r, R - L, size)) { need(12); p.text(ln, L, y, { size }); y += 11.5 }
    y += 8
  }
  block('Remarks:', [...REMARKS, ...(q.remark ? [`*${q.remark}`] : [])])
  block('WARRANTY', WARRANTY)

  // Payment + terms
  need(70)
  p.text('All Payments Should Be Made Payable to :', L, y, { size: 9 }); y += 12
  p.text(COMPANY.bank[0], L, y, { size: 9 }); y += 12
  p.text(COMPANY.bank[1], L, y, { size: 9, bold: true }); y += 12
  p.text(COMPANY.bank[2], L, y, { size: 9, bold: true }); y += 18
  block('Terms & Conditions:', TERMS, 8.5)
  return p.bytes()
}

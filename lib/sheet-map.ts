// Turns raw Google Sheet rows into app records. Pure functions only (no network,
// no database), so they can be tested with sample rows.
//
// Every synced record carries meta.sync_key (stable id from the sheet row) and
// meta.source (which sheet tab it came from). The sync uses those to update rows
// in place instead of duplicating them each morning.

import type { Grid, Cell } from './google-sheets'

export type SyncRow = {
  category: string
  title: string
  status: string
  amount: number
  due_date: string | null
  notes: string | null
  company: string
  created_at: string | null
  meta: Record<string, any> & { sync_key: string; source: string }
}

// ---------- small helpers ----------
const norm = (s: Cell) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
export const txt = (v: Cell) => (v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim())

export function money(v: Cell): number {
  if (typeof v === 'number') return Math.round(v * 100) / 100
  const s = txt(v).replace(/[^0-9.\-]/g, '')
  const n = parseFloat(s)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0
}

const pad = (n: number) => String(n).padStart(2, '0')

// Google date serial (days since 1899-12-30) → YYYY-MM-DD
function fromSerial(n: number): string | null {
  if (!Number.isFinite(n) || n < 20000 || n > 80000) return null
  const d = new Date(Math.round((n - 25569) * 86400 * 1000))
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

// Dates arrive as serials (real date cells) or text. Text order differs per sheet:
// Master list + timeline write DD/MM/YYYY, the inventory form writes M/D/YYYY.
export function parseDate(v: Cell, order: 'dmy' | 'mdy' = 'dmy'): string | null {
  if (typeof v === 'number') return fromSerial(v)
  const s = txt(v)
  if (!s) return null
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/)
  if (!m) return null
  let a = +m[1], b = +m[2]
  const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]
  let [d, mo] = order === 'dmy' ? [a, b] : [b, a]
  if (mo > 12 && d <= 12) [d, mo] = [mo, d] // obviously swapped — fix it
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null
  return `${y}-${pad(mo)}-${pad(d)}`
}

const digits = (s: Cell) => txt(s).replace(/\D/g, '').replace(/^60/, '0')

// Find the header row (first row containing `mustHave`) and give a column lookup.
function headerOf(grid: Grid, mustHave: string, scan = 6) {
  const want = norm(mustHave)
  for (let i = 0; i < Math.min(scan, grid.length); i++) {
    const row = grid[i] ?? []
    if (row.some(c => norm(c) === want)) {
      const idx = new Map<string, number>()
      row.forEach((c, j) => { const k = norm(c); if (k && !idx.has(k)) idx.set(k, j) })
      const col = (...names: string[]) => {
        for (const n of names) { const j = idx.get(norm(n)); if (j !== undefined) return j }
        return -1
      }
      return { start: i + 1, col }
    }
  }
  return null
}

const at = (row: Cell[], j: number): Cell => (j < 0 ? null : row[j] ?? null)

// Same sheet row content can repeat (copy-pasted jobs). Number repeats so keys stay unique.
function keyer() {
  const seen = new Map<string, number>()
  return (base: string) => {
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    return n === 1 ? base : `${base}#${n}`
  }
}

const tsOf = (d: string | null) => (d ? `${d}T09:00:00+08:00` : null)

// Date + clock time (Malaysia) → ISO timestamp, so same-day moves keep their order.
function stampOf(v: Cell, order: 'dmy' | 'mdy'): string | null {
  if (typeof v === 'number') {
    if (v < 20000 || v > 80000) return null
    return new Date(Math.round((v - 25569) * 86400000) - 8 * 3600000).toISOString()
  }
  const d = parseDate(v, order)
  if (!d) return null
  const t = txt(v).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/)
  return t ? `${d}T${pad(+t[1])}:${t[2]}:${t[3] ?? '00'}+08:00` : tsOf(d)
}

// ============================================================
// Master list → leads, cash in, customers
// ============================================================
type Quote = { no: string; name: string; phone: string; date: string | null; value: number; status: string; follow: string | null; inv: string; site: string; remarks: string }

function leadStageFromQuote(s: string): string {
  const x = s.toLowerCase()
  if (x.startsWith('proceed')) return 'closed'
  if (x.includes('not proceed') || x.includes('no response') || x.includes('not found')) return 'lost'
  if (x.includes('follow') || x.includes('pending')) return 'appointment'
  return 'contacted'
}

export function mapMasterList(g: { enquiries: Grid; quotation: Grid; invoice: Grid; invMec: Grid }): SyncRow[] {
  const out: SyncRow[] = []

  // ---- quotations (used to enrich enquiries, and as leads when no enquiry matches)
  const quotes: Quote[] = []
  const hq = headerOf(g.quotation, 'Quot No.')
  if (hq) {
    const c = {
      no: hq.col('Quot No.'), name: hq.col('Name'), phone: hq.col('No. Phone', 'Phone'), date: hq.col('Date'),
      site: hq.col('Site/ Location', 'Site/Location', 'Location'), value: hq.col('Est. Value', 'Value'),
      status: hq.col('Status'), follow: hq.col('Follow up date'), inv: hq.col('INV No.'), remarks: hq.col('Remarks'),
    }
    for (const row of g.quotation.slice(hq.start)) {
      const no = txt(at(row, c.no))
      if (!no) continue
      quotes.push({
        no, name: txt(at(row, c.name)), phone: digits(at(row, c.phone)), date: parseDate(at(row, c.date)),
        value: money(at(row, c.value)), status: txt(at(row, c.status)), follow: parseDate(at(row, c.follow)),
        inv: txt(at(row, c.inv)), site: txt(at(row, c.site)), remarks: txt(at(row, c.remarks)),
      })
    }
  }
  const quoteByPhone = new Map<string, Quote>()
  for (const q of quotes) if (q.phone) quoteByPhone.set(q.phone, q) // later quote wins

  // ---- enquiries → leads
  const usedQuotes = new Set<string>()
  const he = headerOf(g.enquiries, 'Tel No.')
  if (he) {
    const c = {
      date: he.col('Date'), phone: he.col('Tel No.'), lang: he.col('Language'), ads: he.col('Ads'),
      loc: he.col('Location'), area: he.col('Wall Area'), cond: he.col('Wall Condition'), own: he.col('Ownership'),
    }
    const k = keyer()
    // last enquiry per phone gets the quote (so a repeat enquiry doesn't double the value)
    const lastRowForPhone = new Map<string, number>()
    g.enquiries.slice(he.start).forEach((row, i) => { const p = digits(at(row, c.phone)); if (p) lastRowForPhone.set(p, i) })
    g.enquiries.slice(he.start).forEach((row, i) => {
      const phone = txt(at(row, c.phone))
      const date = parseDate(at(row, c.date))
      if (!phone && !date) return
      const p = digits(phone)
      const q = p && lastRowForPhone.get(p) === i ? quoteByPhone.get(p) : undefined
      if (q) usedQuotes.add(q.no)
      out.push({
        category: 'lead',
        title: q?.name || phone || 'Enquiry',
        status: q ? leadStageFromQuote(q.status) : 'new',
        amount: 0,
        due_date: q?.follow ?? null,
        notes: q?.remarks || null,
        company: 'homicare',
        created_at: tsOf(date),
        meta: {
          sync_key: k(`enq:${date}|${p || phone}`),
          source: 'sheet:enquiries',
          phone, date, language: txt(at(row, c.lang)), source_ad: txt(at(row, c.ads)),
          source_label: txt(at(row, c.ads)) || 'Unknown',
          location: txt(at(row, c.loc)), wall_area: txt(at(row, c.area)),
          wall_condition: txt(at(row, c.cond)), ownership: txt(at(row, c.own)),
          ...(q ? { quote_no: q.no, potential: q.value || undefined, quote_status: q.status, site: q.site, inv_no: q.inv || undefined } : {}),
        },
      })
    })
  }
  // quotes with no matching enquiry still count as leads
  const kq = keyer()
  for (const q of quotes) {
    if (usedQuotes.has(q.no)) continue
    out.push({
      category: 'lead',
      title: q.name || q.no,
      status: leadStageFromQuote(q.status),
      amount: 0,
      due_date: q.follow,
      notes: q.remarks || null,
      company: 'homicare',
      created_at: tsOf(q.date),
      meta: {
        sync_key: kq(`quo:${q.no}`), source: 'sheet:quotation',
        phone: q.phone, date: q.date, quote_no: q.no, potential: q.value || undefined,
        quote_status: q.status, site: q.site, inv_no: q.inv || undefined, source_label: 'Quotation',
      },
    })
  }

  // ---- invoices → cash in (one row per payment received + one for the balance)
  const customers = new Map<string, { name: string; phone: string; site: string; owes: number; billed: number; invoices: string[]; last: string | null }>()
  const invoiceTab = (grid: Grid, source: string) => {
    const h = headerOf(grid, 'INV No.')
    if (!h) return
    const c = {
      inv: h.col('INV No.'), phone: h.col('Tel No.'), name: h.col('Name'), site: h.col('Location / Site', 'Location/Site'),
      item: h.col('Item'), total: h.col('Total (RM)'), quote: h.col('Quot No.'), po: h.col('PO No.'),
      received: h.col('Received (RM)'), balance: h.col('Balance (RM)'), finish: h.col('Finish Date'),
      status: h.col('Status'), overdue: h.col('Overdue Days'), remarks: h.col('Remarks'),
      p: [1, 2, 3, 4, 5].map(n => ({ n, amt: h.col(`P${n} (RM)`), date: h.col(`P${n} Date`) })),
    }
    for (const row of grid.slice(h.start)) {
      let inv = txt(at(row, c.inv))
      if (!inv) continue
      if (/^\d+$/.test(inv)) inv = `INV${inv}`
      const name = txt(at(row, c.name)) || inv
      const phone = txt(at(row, c.phone))
      const site = txt(at(row, c.site))
      const total = money(at(row, c.total))
      const status = txt(at(row, c.status))
      const fullyPaid = /fully\s*paid/i.test(status)
      const finish = parseDate(at(row, c.finish))
      const balance = money(at(row, c.balance))
      const overdueDays = money(at(row, c.overdue))
      const base = {
        source, inv_no: inv, customer: name, phone, site, invoice_total: total, invoice_status: status,
        quote_no: txt(at(row, c.quote)) || undefined, po_no: txt(at(row, c.po)) || undefined,
        item: txt(at(row, c.item)) || undefined,
      }
      let paidAny = false
      let lastPaid: string | null = null
      for (const p of c.p) {
        const amt = money(at(row, p.amt))
        if (amt <= 0) continue
        paidAny = true
        const d = parseDate(at(row, p.date))
        if (d && (!lastPaid || d > lastPaid)) lastPaid = d
        out.push({
          category: 'cash_in', title: `${inv} · ${name} · P${p.n}`, status: 'paid', amount: amt,
          due_date: d ?? finish, notes: null, company: 'homicare', created_at: tsOf(d ?? finish),
          meta: { ...base, sync_key: `inv:${inv}|p${p.n}`, payment: `P${p.n}` },
        })
      }
      if (!paidAny && fullyPaid) {
        const amt = money(at(row, c.received)) || total
        if (amt > 0) out.push({
          category: 'cash_in', title: `${inv} · ${name}`, status: 'paid', amount: amt,
          due_date: finish, notes: 'Marked Fully Paid in sheet (no payment dates).', company: 'homicare', created_at: tsOf(finish),
          meta: { ...base, sync_key: `inv:${inv}|paid` },
        })
      }
      const owes = !fullyPaid && balance > 0 ? balance : 0
      if (owes > 0) out.push({
        category: 'cash_in', title: `${inv} · ${name} · balance`, status: overdueDays > 0 ? 'overdue' : 'pending',
        amount: owes, due_date: finish, notes: txt(at(row, c.remarks)) || null, company: 'homicare', created_at: tsOf(finish),
        meta: { ...base, sync_key: `inv:${inv}|bal`, overdue_days: overdueDays || undefined, last_paid: lastPaid ?? undefined },
      })
      // customer roll-up (by phone, else name)
      const ck = digits(phone) || name.toLowerCase()
      const cu = customers.get(ck) ?? { name, phone, site, owes: 0, billed: 0, invoices: [], last: null }
      cu.owes += owes
      cu.billed += total
      cu.invoices.push(inv)
      if (finish && (!cu.last || finish > cu.last)) cu.last = finish
      if (site) cu.site = site
      customers.set(ck, cu)
    }
  }
  invoiceTab(g.invoice, 'sheet:invoice')
  invoiceTab(g.invMec, 'sheet:inv_mec')

  const recent = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10)
  for (const [ck, cu] of customers) {
    out.push({
      category: 'customer', title: cu.name, status: cu.owes > 0 || (cu.last ?? '') >= recent ? 'active' : 'inactive', amount: 0,
      due_date: null, notes: null, company: 'homicare', created_at: tsOf(cu.last),
      meta: {
        sync_key: `cust:${ck}`, source: 'sheet:invoice', owes: Math.round(cu.owes * 100) / 100,
        phone: cu.phone, site: cu.site, billed: Math.round(cu.billed * 100) / 100,
        invoices: cu.invoices.join(', '), last_touch: cu.last ?? undefined,
      },
    })
  }
  return out
}

// ============================================================
// Daily_Project_Timeline → tasks (jobs)
// ============================================================
export function mapTimeline(grid: Grid): SyncRow[] {
  const h = headerOf(grid, 'Project / Site')
  if (!h) return []
  const c = {
    site: h.col('Project / Site'), team: h.col('Site Team'), start: h.col('Start Date'), dur: h.col('Duration (days)', 'Duration'),
    end: h.col('End Date'), status: h.col('Status'), po: h.col('PO no.'), send: h.col('Send Date'), pos: h.col('PO Status'),
    comp: h.col('Compressor'), jet: h.col('Water Jet'), scaf: h.col('Scaffolding'), ladder: h.col('Ladder'),
  }
  const k = keyer()
  const out: SyncRow[] = []
  for (const row of grid.slice(h.start)) {
    const site = txt(at(row, c.site))
    const stage = txt(at(row, c.status))
    const start = parseDate(at(row, c.start))
    const end = parseDate(at(row, c.end))
    if (!site || !start) continue
    if (stage.startsWith('#') || txt(at(row, c.end)).startsWith('#')) continue // broken formula rows
    const dur = money(at(row, c.dur))
    const equip: Record<string, number> = {}
    for (const [name, j] of [['compressor', c.comp], ['water_jet', c.jet], ['scaffolding', c.scaf], ['ladder', c.ladder]] as const) {
      const n = money(at(row, j)); if (n > 0) equip[name] = n
    }
    out.push({
      category: 'task',
      title: site,
      status: /complete|done/i.test(stage) ? 'done' : 'open',
      amount: 0,
      due_date: end ?? start,
      notes: null,
      company: 'homicare',
      created_at: tsOf(start),
      meta: {
        sync_key: k(`job:${site.toLowerCase()}|${start}`), source: 'sheet:timeline', kind: 'job',
        owner: txt(at(row, c.team)) || undefined, start, end: end ?? undefined,
        duration: dur > 0 && dur < 1000 ? dur : undefined, stage: stage || undefined,
        po_no: txt(at(row, c.po)) || undefined, po_sent: parseDate(at(row, c.send)) ?? undefined,
        po_status: txt(at(row, c.pos)) || undefined, ...equip,
      },
    })
  }
  return out
}

// "Equipment & Team by day" tab, top rows: "How Many We Own :" with counts under
// the Compressor / Water Jet / Scaffolding / Ladder headers (999 = no limit).
export function mapEquipmentOwned(grid: Grid): SyncRow[] {
  const h = headerOf(grid, 'Compressor')
  const ownRow = grid.find(r => norm(r?.[0]).startsWith('howmanyweown'))
  if (!h || !ownRow) return []
  const owned: Record<string, number> = {}
  for (const [key, name] of [['compressor', 'Compressor'], ['water_jet', 'Water Jet'], ['scaffolding', 'Scaffolding'], ['ladder', 'Ladder']] as const) {
    const n = money(at(ownRow, h.col(name)))
    if (n > 0) owned[key] = n
  }
  return [{
    category: 'equipment', title: 'Equipment owned', status: 'active', amount: 0, due_date: null, notes: null,
    company: 'homicare', created_at: null, meta: { sync_key: 'equipment:owned', source: 'sheet:timeline', ...owned },
  }]
}

// ============================================================
// HOMICARE INVENTORY SYSTEM → stock + material moves
// ============================================================
function fromRemark(remark: string): string | null {
  const m = remark.match(/from\s+(?:site\s+)?(.+?)(?:\s+to\s+.+)?$/i)
  return m ? m[1].replace(/\bsite\b/i, '').trim() : null
}

// The names people can pick in the app's Move in / Move out form (ITEMS + STAFF tabs), as one row.
export function mapStockItems(items: Grid, staff: Grid): SyncRow[] {
  const col = (grid: Grid, name: string, keep: (row: Grid[number], h: NonNullable<ReturnType<typeof headerOf>>) => boolean) => {
    const h = headerOf(grid, name)
    if (!h) return []
    return [...new Set(grid.slice(h.start).filter(r => keep(r, h)).map(r => txt(at(r, h.col(name)))).filter(Boolean))]
  }
  const list = col(items, 'ItemName', (r, h) => !/tool/i.test(txt(at(r, h.col('Category')))))
  if (!list.length) return []
  return [{
    category: 'stock_items', title: 'Materials list', status: 'ok', amount: 0, due_date: null, notes: null, company: 'homicare', created_at: null,
    meta: { sync_key: 'stock:items', source: 'sheet:stock', items: list, staff: col(staff, 'StaffName', (r, h) => !/inactive/i.test(txt(at(r, h.col('Status'))))) },
  }]
}

export function mapInventory(g: { items: Grid; locations: Grid; stock: Grid; transactions: Grid }): SyncRow[] {
  const out: SyncRow[] = []
  const lookup = (grid: Grid, idName: string, labelName: string) => {
    const map = new Map<string, string>()
    const h = headerOf(grid, idName)
    if (!h) return map
    const i = h.col(idName), l = h.col(labelName)
    for (const row of grid.slice(h.start)) { const id = txt(at(row, i)); if (id) map.set(id, txt(at(row, l))) }
    return map
  }
  const items = lookup(g.items, 'ItemID', 'ItemName')
  const locs = lookup(g.locations, 'LocationID', 'LocationName')
  const itemName = (id: string) => items.get(id) || `Item ${id}`
  const locName = (id: string) => locs.get(id) || (id ? `Location ${id}` : '')

  const hs = headerOf(g.stock, 'ItemID')
  if (hs) {
    const c = { item: hs.col('ItemID'), loc: hs.col('LocationID'), full: hs.col('FullCan'), half: hs.col('HalfCan'), part: hs.col('PartialCan'), upd: hs.col('LastUpdate') }
    for (const row of g.stock.slice(hs.start)) {
      const item = txt(at(row, c.item)), loc = txt(at(row, c.loc))
      if (!item) continue
      const full = money(at(row, c.full)), half = money(at(row, c.half)), partial = money(at(row, c.part))
      const updated = parseDate(at(row, c.upd), 'mdy')
      out.push({
        category: 'stock', title: itemName(item), status: full + half + partial > 0 ? 'in_stock' : 'empty', amount: 0,
        due_date: updated, notes: null, company: 'homicare', created_at: tsOf(updated),
        meta: { sync_key: `stock:${item}|${loc}`, source: 'sheet:stock', item_id: item, location: locName(loc), full, half, partial },
      })
    }
  }

  const ht = headerOf(g.transactions, 'ItemID')
  if (ht) {
    const c = {
      date: ht.col('Date'), action: ht.col('Action'), item: ht.col('ItemID'), loc: ht.col('LocationID'),
      full: ht.col('FullCan'), half: ht.col('HalfCan'), part: ht.col('PartialCan'), staff: ht.col('Staff'),
      project: ht.col('Project'), remark: ht.col('Remark'),
      from: ht.col('From', 'From Site', 'From Location'), to: ht.col('To', 'To Site', 'To Location'),
    }
    const k = keyer()
    for (const row of g.transactions.slice(ht.start)) {
      const item = txt(at(row, c.item))
      const action = txt(at(row, c.action)).toUpperCase()
      if (!item || !action) continue
      const rawDate = at(row, c.date)
      const date = parseDate(rawDate, 'mdy')
      const loc = locName(txt(at(row, c.loc)))
      const project = txt(at(row, c.project))
      const remark = txt(at(row, c.remark))
      const isIn = action.includes('IN')
      let from = txt(at(row, c.from)), to = txt(at(row, c.to))
      if (!from) from = isIn ? (fromRemark(remark) || (/initial|innitial/i.test(remark) ? 'Opening stock' : '')) : loc
      if (!to) to = isIn ? loc : project
      const full = money(at(row, c.full)), half = money(at(row, c.half)), partial = money(at(row, c.part))
      const qty = [full && `${full} full`, half && `${half} half`, partial && `${partial} partial`].filter(Boolean).join(', ') || '0'
      out.push({
        category: 'material_move', title: itemName(item), status: isIn ? 'in' : 'out', amount: 0,
        due_date: date, notes: remark || null, company: 'homicare',
        created_at: stampOf(rawDate, 'mdy'),
        meta: {
          sync_key: k(`mv:${typeof rawDate === 'number' ? rawDate.toFixed(5) : txt(rawDate)}|${item}|${action}`),
          source: 'sheet:transactions', action, item_id: item, from: from || undefined, to: to || undefined,
          full, half, partial, qty, staff: txt(at(row, c.staff)) || undefined, project: project || undefined,
        },
      })
    }
  }
  return out
}

// ============================================================
// Google Calendar (homicare.sb@gmail.com) → site visit appointments (Leads)
// Only timed events with "site visit" written in the title or notes count. Everything
// else on the calendar is ignored and never stored.
// ============================================================
type CalEventLite = { id: string; summary?: string; description?: string; location?: string; status?: string; start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string } }

export function mapCalendar(events: CalEventLite[], calendarId: string): SyncRow[] {
  const out: SyncRow[] = []
  for (const e of events) {
    const start = e.start?.dateTime
    if (!start || e.status === 'cancelled') continue
    if (!/site[\s-]*visit/i.test(`${e.summary ?? ''} ${e.description ?? ''}`)) continue
    const day = new Date(start).toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' })
    const time = new Date(start).toLocaleTimeString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', hour: 'numeric', minute: '2-digit' })
    out.push({
      category: 'lead',
      title: txt(e.summary ?? null) || 'Site visit',
      status: 'appointment',
      amount: 0,
      due_date: day,
      notes: txt(e.description ?? null).slice(0, 500) || null,
      company: 'homicare',
      created_at: start,
      meta: {
        sync_key: `cal:${e.id}`, source: 'calendar:homicare', calendar: calendarId,
        date: day, time, start, end: e.end?.dateTime, location: txt(e.location ?? null) || undefined,
        next: `Site visit ${day} ${time}`, source_label: 'Google Calendar',
      },
    })
  }
  return out
}

// ============================================================
// Customers = people who still owe money (invoice balances) or whose job is
// in progress on the Daily Project Timeline. Built from records already synced.
// ============================================================
type RecLite = { title: string; status: string; amount: number; due_date: string | null; meta: Record<string, any> }

const TITLES = /^(mr|mrs|ms|miss|madam|mdm|datuk|dato|datin|dr|tan sri|puan|encik|en)\b\.?\s*/i
function personKey(name: string): string {
  let n = name.replace(/^\([^)]*\)\s*/, '').split('@')[0].trim().toLowerCase()
  for (let i = 0; i < 2; i++) n = n.replace(TITLES, '')
  return (n.match(/[a-z]+/) ?? [''])[0]
}

export function deriveCustomers(balances: RecLite[], jobs: RecLite[]): SyncRow[] {
  type Cu = { name: string; phone: string; site: string; owes: number; invoices: string[]; oldest: string | null; job?: RecLite }
  const byKey = new Map<string, Cu>()
  for (const b of balances) {
    const name = String(b.meta?.customer || b.title)
    const k = digits(b.meta?.phone) || name.toLowerCase()
    const cu = byKey.get(k) ?? { name, phone: String(b.meta?.phone || ''), site: String(b.meta?.site || ''), owes: 0, invoices: [], oldest: null }
    cu.owes += Number(b.amount || 0)
    if (b.meta?.inv_no) cu.invoices.push(String(b.meta.inv_no))
    const since = b.due_date || b.meta?.last_paid || null
    if (since && (!cu.oldest || since < cu.oldest)) cu.oldest = since
    byKey.set(k, cu)
  }
  // Attach each job in progress to the owing customer with the same first name, if exactly one matches.
  const out: SyncRow[] = []
  const extraJobs: RecLite[] = []
  for (const j of jobs) {
    const pk = personKey(j.title)
    const matches = pk ? [...byKey.values()].filter(c => personKey(c.name) === pk && !c.job) : []
    if (matches.length === 1) matches[0].job = j
    else extraJobs.push(j)
  }
  const jobMeta = (j?: RecLite) => (j ? {
    job: j.title, job_stage: j.meta?.stage, job_start: j.meta?.start, job_end: j.due_date ?? undefined, team: j.meta?.owner,
  } : {})
  for (const [k, cu] of byKey) {
    out.push({
      category: 'customer', title: cu.name, status: 'active', amount: 0, due_date: null, notes: null,
      company: 'homicare', created_at: tsOf(cu.oldest),
      meta: {
        sync_key: `cust:${k}`, source: 'derived:customers', owes: Math.round(cu.owes * 100) / 100,
        phone: cu.phone || undefined, site: cu.site || undefined, invoices: cu.invoices.join(', ') || undefined,
        last_touch: cu.oldest ?? undefined,
        next: cu.job ? `Job ${cu.job.meta?.stage || 'in progress'} · collect ${Math.round(cu.owes)}` : `Collect RM ${Math.round(cu.owes).toLocaleString('en-MY')}`,
        ...jobMeta(cu.job),
      },
    })
  }
  for (const j of extraJobs) {
    out.push({
      category: 'customer', title: j.title.replace(/^\([^)]*\)\s*/, ''), status: 'active', amount: 0, due_date: null, notes: null,
      company: 'homicare', created_at: tsOf(j.meta?.start ?? null),
      meta: {
        sync_key: `cust-job:${j.meta?.sync_key ?? j.title}`, source: 'derived:customers', owes: 0,
        next: `Job ${j.meta?.stage || 'in progress'}${j.due_date ? ` till ${j.due_date}` : ''}`, ...jobMeta(j),
      },
    })
  }
  return out
}

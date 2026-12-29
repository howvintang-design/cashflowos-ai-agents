import 'server-only'
import { supabase } from './supabase'
import { readRanges, readCalendar, sheetsConfigured } from './google-sheets'
import { runQuoteAgent } from './quote-agent'
import { mapMasterList, mapTimeline, mapEquipmentOwned, mapInventory, mapStockItems, mapCalendar, deriveCustomers, type SyncRow } from './sheet-map'
import { logRun } from './runs'

// Google Sheets are the master. Each morning (and on "Sync now") we read them and
// make Supabase match: new rows are added, changed rows updated, rows deleted from
// the sheet are deleted here. Only rows with meta.sync_key are touched, so anything
// typed straight into the app (or by the Telegram bot) is never removed.

export const SHEETS = {
  master: process.env.SHEET_MASTER_LIST_ID || '1USkEwj6Wj2UJ3-s8ftV3rNjtfO02fSnH_pYPhAnEz00',
  timeline: process.env.SHEET_TIMELINE_ID || '1amA0u33g5sv2QDwZm5YxfxSk1yLroF6wBIpMGyrs9fk',
  inventory: process.env.SHEET_INVENTORY_ID || '1lGc7u4hR3dQDjJaNqRSEwkTZ7hHVI0IyUm4gBSRTdcI',
}

export const CALENDAR_ID = process.env.GOOGLE_CALENDAR_ID || 'homicare.sb@gmail.com'
// More calendars to look for site visits in (comma-separated, set in Vercel only: this
// repo is public). Each must be shared with the robot account, "See all event details".
export const CALENDAR_IDS = [...new Set([CALENDAR_ID, ...(process.env.SITE_VISIT_CALENDARS || '').split(',')].map(s => s.trim()).filter(Boolean))]

type SourceResult = { name: string; ok: boolean; rows: number; added: number; updated: number; removed: number; error?: string }
export type SyncReport = { ok: boolean; at: string; sources: SourceResult[] }

// Each group = one spreadsheet. It owns these meta.source values.
const GROUPS: { name: string; sources: string[]; load: () => Promise<SyncRow[]> }[] = [
  {
    name: 'Master list',
    // Only the money tabs. Enquiries + quotations are not imported (owner's choice);
    // customers are built further down from pending money + jobs in progress.
    sources: ['sheet:invoice', 'sheet:inv_mec'],
    load: async () => {
      const r = await readRanges(SHEETS.master, ['INVOICE!A:AF', "'INV MEC'!A:M"])
      return mapMasterList({ enquiries: [], quotation: [], invoice: r['INVOICE!A:AF'], invMec: r["'INV MEC'!A:M"] })
        .filter(x => x.category !== 'customer')
    },
  },
  {
    name: 'Daily Project Timeline',
    sources: ['sheet:timeline'],
    load: async () => {
      const r = await readRanges(SHEETS.timeline, ["'Daily Timeline'!A1:N3000", "'Equipment & Team by day'!A1:F4"])
      return [...mapTimeline(r["'Daily Timeline'!A1:N3000"]), ...mapEquipmentOwned(r["'Equipment & Team by day'!A1:F4"])]
    },
  },
  {
    name: 'Inventory',
    sources: ['sheet:stock', 'sheet:transactions'],
    load: async () => {
      const r = await readRanges(SHEETS.inventory, ['ITEMS!A:F', 'LOCATIONS!A:C', 'STOCK!A:F', 'TRANSACTIONS!A:Z', 'STAFF!A:C'])
      return [
        ...mapInventory({ items: r['ITEMS!A:F'], locations: r['LOCATIONS!A:C'], stock: r['STOCK!A:F'], transactions: r['TRANSACTIONS!A:Z'] }),
        ...mapStockItems(r['ITEMS!A:F'], r['STAFF!A:C']),
      ]
    },
  },
  {
    name: 'Google Calendar',
    sources: ['calendar:homicare'],
    load: async () => {
      // Upcoming site visits: today (Malaysia) to 60 days ahead.
      const from = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }) + 'T00:00:00+08:00')
      const to = new Date(from.getTime() + 60 * 86400000)
      // If one calendar can't be read this throws, so nothing already saved gets removed.
      const lists = await Promise.all(CALENDAR_IDS.map(async id => mapCalendar(await readCalendar(id, from.toISOString(), to.toISOString()), id)))
      return lists.flat() // the same event on two calendars has the same key, so it is saved once
    },
  },
  {
    // Runs last: reads the money + jobs just synced above.
    name: 'Customers',
    sources: ['derived:customers'],
    load: async () => {
      const pick = 'title,status,amount,due_date,meta'
      const [bal, jobs] = await Promise.all([
        supabase.from('records').select(pick).eq('category', 'cash_in').in('status', ['pending', 'overdue']).in('meta->>source', ['sheet:invoice', 'sheet:inv_mec']),
        supabase.from('records').select(pick).eq('category', 'task').eq('meta->>source', 'sheet:timeline').neq('status', 'done'),
      ])
      if (bal.error || jobs.error) throw new Error(`read: ${(bal.error || jobs.error)!.message}`)
      return deriveCustomers((bal.data ?? []) as any[], (jobs.data ?? []) as any[])
    },
  },
]

type Existing = { id: number; category: string; title: string; status: string; amount: number; due_date: string | null; notes: string | null; company: string | null; meta: Record<string, any> }

async function existingFor(sources: string[]): Promise<Existing[]> {
  const all: Existing[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('records')
      .select('id,category,title,status,amount,due_date,notes,company,meta')
      .in('meta->>source', sources)
      .order('id')
      .range(from, from + 999)
    if (error) throw new Error(`read existing: ${error.message}`)
    all.push(...((data ?? []) as Existing[]))
    if (!data || data.length < 1000) break
  }
  return all
}

const clean = (o: Record<string, any>) => JSON.parse(JSON.stringify(o)) // drops undefined
// Postgres re-orders jsonb keys, so compare with keys sorted.
const stable = (v: any): string =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}'
    : JSON.stringify(v)
const same = (a: Existing, b: SyncRow) =>
  a.category === b.category && a.title === b.title && a.status === b.status &&
  Number(a.amount) === Number(b.amount) && (a.due_date ?? null) === b.due_date &&
  (a.notes ?? null) === b.notes && (a.company ?? null) === b.company &&
  stable(clean(a.meta ?? {})) === stable(clean(b.meta))

const chunks = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))

export async function applyGroup(rows: SyncRow[], sources: string[]): Promise<Omit<SourceResult, 'name' | 'ok'>> {
  const have = await existingFor(sources)
  const byKey = new Map(have.map(r => [r.meta?.sync_key as string, r]))
  const wanted = new Set<string>()
  const inserts: any[] = []
  const updates: any[] = []
  for (const r of rows) {
    const key = r.meta.sync_key
    if (wanted.has(key)) continue // defensive: never write the same key twice
    wanted.add(key)
    const row = { ...r, meta: clean(r.meta) }
    const old = byKey.get(key)
    if (!old) inserts.push({ ...row, created_at: row.created_at ?? new Date().toISOString() })
    else if (!same(old, r)) {
      const { created_at, ...rest } = row
      updates.push({ id: old.id, ...rest })
    }
  }
  const gone = have.filter(r => !wanted.has(r.meta?.sync_key)).map(r => r.id)

  // Safety: if a sheet suddenly reads as nearly empty, don't wipe the app copy.
  if (have.length >= 20 && rows.length < have.length * 0.3) {
    throw new Error(`Sheet returned ${rows.length} rows but app has ${have.length}. Skipped to be safe — check the sheet/tab names.`)
  }

  for (const c of chunks(inserts, 500)) {
    const { error } = await supabase.from('records').insert(c)
    if (error) throw new Error(`insert: ${error.message}`)
  }
  // id is "generated always", so no bulk upsert — update changed rows 10 at a time.
  for (const c of chunks(updates, 10)) {
    const res = await Promise.all(c.map(({ id, ...row }) => supabase.from('records').update(row).eq('id', id)))
    const bad = res.find(r => r.error)
    if (bad?.error) throw new Error(`update: ${bad.error.message}`)
  }
  for (const c of chunks(gone, 200)) {
    const { error } = await supabase.from('records').delete().in('id', c)
    if (error) throw new Error(`delete: ${error.message}`)
  }
  return { rows: rows.length, added: inserts.length, updated: updates.length, removed: gone.length }
}

export async function syncSheets(trigger: 'cron' | 'button' | 'calendar', only?: string[]): Promise<SyncReport> {
  const at = new Date().toISOString()
  if (!sheetsConfigured()) {
    return { ok: false, at, sources: [{ name: 'Google', ok: false, rows: 0, added: 0, updated: 0, removed: 0, error: 'GOOGLE_SERVICE_ACCOUNT_JSON is not set in Vercel yet.' }] }
  }
  const sources: SourceResult[] = []
  for (const g of GROUPS) {
    if (only && !only.includes(g.name)) continue
    try {
      const rows = await g.load()
      sources.push({ name: g.name, ok: true, ...(await applyGroup(rows, g.sources)) })
    } catch (e: any) {
      sources.push({ name: g.name, ok: false, rows: 0, added: 0, updated: 0, removed: 0, error: String(e?.message || e) })
    }
  }
  // New / changed site visits → Homicare quotation agent.
  if (sources.find(s => s.name === 'Google Calendar')?.ok) {
    try {
      const q = await runQuoteAgent()
      sources.push({ name: 'Quotations', ok: true, rows: 0, added: q.created, updated: q.updated + q.reminded, removed: q.cancelled })
    } catch (e: any) {
      sources.push({ name: 'Quotations', ok: false, rows: 0, added: 0, updated: 0, removed: 0, error: String(e?.message || e) })
    }
  }
  const report = { ok: sources.every(s => s.ok), at, sources }
  await logRun('sheet-sync', report.ok ? 'ok' : 'failed', { trigger, sources })
  return report
}

export async function lastSync(): Promise<{ at: string; outcome: string; detail: any } | null> {
  const { data } = await supabase
    .from('agent_runs')
    .select('started_at,outcome,detail')
    .eq('agent_key', 'sheet-sync')
    .order('started_at', { ascending: false })
    .limit(1)
  const r = data?.[0]
  return r ? { at: r.started_at, outcome: r.outcome, detail: r.detail } : null
}

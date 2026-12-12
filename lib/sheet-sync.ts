import 'server-only'
import { supabase } from './supabase'
import { readRanges, sheetsConfigured } from './google-sheets'
import { mapMasterList, mapTimeline, mapEquipmentOwned, mapInventory, type SyncRow } from './sheet-map'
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

type SourceResult = { name: string; ok: boolean; rows: number; added: number; updated: number; removed: number; error?: string }
export type SyncReport = { ok: boolean; at: string; sources: SourceResult[] }

// Each group = one spreadsheet. It owns these meta.source values.
const GROUPS: { name: string; sources: string[]; load: () => Promise<SyncRow[]> }[] = [
  {
    name: 'Master list',
    sources: ['sheet:enquiries', 'sheet:quotation', 'sheet:invoice', 'sheet:inv_mec'],
    load: async () => {
      const r = await readRanges(SHEETS.master, ["'ENQUIRIES UPDATE'!A:H", 'QUOTATION!A:K', 'INVOICE!A:AF', "'INV MEC'!A:M"])
      return mapMasterList({
        enquiries: r["'ENQUIRIES UPDATE'!A:H"], quotation: r['QUOTATION!A:K'],
        invoice: r['INVOICE!A:AF'], invMec: r["'INV MEC'!A:M"],
      })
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
      const r = await readRanges(SHEETS.inventory, ['ITEMS!A:F', 'LOCATIONS!A:C', 'STOCK!A:F', 'TRANSACTIONS!A:Z'])
      return mapInventory({ items: r['ITEMS!A:F'], locations: r['LOCATIONS!A:C'], stock: r['STOCK!A:F'], transactions: r['TRANSACTIONS!A:Z'] })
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

export async function syncSheets(trigger: 'cron' | 'button'): Promise<SyncReport> {
  const at = new Date().toISOString()
  if (!sheetsConfigured()) {
    return { ok: false, at, sources: [{ name: 'Google', ok: false, rows: 0, added: 0, updated: 0, removed: 0, error: 'GOOGLE_SERVICE_ACCOUNT_JSON is not set in Vercel yet.' }] }
  }
  const sources: SourceResult[] = []
  for (const g of GROUPS) {
    try {
      const rows = await g.load()
      sources.push({ name: g.name, ok: true, ...(await applyGroup(rows, g.sources)) })
    } catch (e: any) {
      sources.push({ name: g.name, ok: false, rows: 0, added: 0, updated: 0, removed: 0, error: String(e?.message || e) })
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

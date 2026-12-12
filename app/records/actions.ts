'use server'

// 🔒 Add / Edit a record from the web app. Every save re-checks on the server:
// the person may EDIT that tab, and may use that company. The browser is never trusted.

import { revalidatePath } from 'next/cache'
import { supabase } from '@/lib/supabase'
import { getCurrentUser, recordVisibleTo } from '@/lib/auth'
import { can, CATEGORY_TAB, companiesOf } from '@/lib/permissions'
import { RECORD_FIELDS, NUMERIC_META } from '@/lib/record-fields'

export type SaveResult = { ok: boolean; error?: string }

export async function saveRecordAction(form: FormData): Promise<SaveResult> {
  const u = await getCurrentUser()
  if (!u || u.must_change_password) return { ok: false, error: 'Please log in again.' }

  const category = String(form.get('_category') ?? '')
  const tab = CATEGORY_TAB[category]
  const fields = RECORD_FIELDS[category]
  if (!tab || !fields) return { ok: false, error: 'Unknown record type.' }
  if (!can(u, tab, 'edit')) return { ok: false, error: 'You only have view access to this tab.' }

  const company = String(form.get('_company') ?? '')
  if (!(companiesOf(u) as string[]).includes(company)) return { ok: false, error: 'Pick a company you have access to.' }

  const idRaw = String(form.get('_id') ?? '')
  const id = idRaw ? Number(idRaw) : null

  // Existing record: must be the same type and one this person can already see.
  let meta: Record<string, any> = {}
  if (id) {
    const { data: existing } = await supabase.from('records').select('id, category, company, meta').eq('id', id).maybeSingle()
    if (!existing || existing.category !== category || !recordVisibleTo(u, existing.company ?? null)) {
      return { ok: false, error: 'That record is not available to you.' }
    }
    if (existing.meta?.sync_key) {
      return { ok: false, error: 'This row comes from Google Sheets. Change it in the sheet instead.' }
    }
    meta = existing.meta ?? {}
  }

  const row: Record<string, any> = { category, company }
  for (const f of fields) {
    const raw = String(form.get(f.name) ?? '').trim()
    if (f.required && !raw) return { ok: false, error: `${f.label} is needed.` }
    if (f.type === 'select' && raw && f.options && !f.options.includes(raw)) return { ok: false, error: `Bad ${f.label}.` }
    let v: any = raw === '' ? null : raw
    if (f.type === 'number' && v != null) {
      v = Number(String(v).replace(/,/g, ''))
      if (!Number.isFinite(v)) return { ok: false, error: `${f.label} must be a number.` }
    }
    if (f.type === 'date' && v != null && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return { ok: false, error: `${f.label} must be a date.` }
    if (typeof v === 'string' && v.length > 500) v = v.slice(0, 500)
    if (f.meta) {
      if (v == null) delete meta[f.name]
      else meta[f.name] = NUMERIC_META.has(f.name) ? Number(v) : v
    } else {
      row[f.name] = v
    }
  }
  if (row.amount == null) row.amount = 0
  if (!row.status) row.status = fields.find(f => f.name === 'status')?.options?.[0] ?? 'open'
  meta.updated_by = u.username
  if (!id) meta.created_by = u.username
  row.meta = meta

  const res = id
    ? await supabase.from('records').update(row).eq('id', id)
    : await supabase.from('records').insert(row)
  if (res.error) return { ok: false, error: 'Could not save: ' + res.error.message }

  revalidatePath('/', 'layout')
  return { ok: true }
}

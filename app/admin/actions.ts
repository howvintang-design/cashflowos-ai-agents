'use server'

// 🔒 Owner-only user management. Every action re-checks the caller is the owner.
import { revalidatePath } from 'next/cache'
import { supabase } from '@/lib/supabase'
import { getCurrentUser, hashPassword, tempPassword } from '@/lib/auth'
import { COMPANIES, EDITABLE_TABS, TAB_LIST, type Level } from '@/lib/permissions'

export type AdminResult = { ok: boolean; error?: string; message?: string; temp?: string }

async function owner() {
  const u = await getCurrentUser()
  return u && u.is_owner && !u.must_change_password ? u : null
}

// Only accept known tabs + levels and known companies, whatever the browser sends.
function cleanPerms(input: Record<string, string>): Record<string, Level> {
  const out: Record<string, Level> = {}
  for (const t of TAB_LIST) {
    const v = input?.[t.key]
    if (v === 'view') out[t.key] = 'view'
    else if (v === 'edit') out[t.key] = EDITABLE_TABS.includes(t.key) ? 'edit' : 'view'
  }
  return out
}
const cleanCompanies = (list: string[]) => COMPANIES.map(c => c.key).filter(k => list?.includes(k))

async function target(id: number) {
  const { data } = await supabase.from('app_users').select('id, is_owner, status, session_version').eq('id', id).maybeSingle()
  return data as { id: number; is_owner: boolean; status: string; session_version: number } | null
}

// Save ticks. For a pending sign-up, `approve: true` also turns the account on.
export async function saveAccessAction(id: number, perms: Record<string, string>, companies: string[], approve = false): Promise<AdminResult> {
  if (!(await owner())) return { ok: false, error: 'Owner only.' }
  const t = await target(id)
  if (!t) return { ok: false, error: 'User not found.' }
  if (t.is_owner) return { ok: false, error: 'The owner always has full access.' }
  const cos = cleanCompanies(companies)
  const p = cleanPerms(perms)
  if (approve && cos.length === 0) return { ok: false, error: 'Tick at least one company before approving.' }
  if (approve && Object.keys(p).length === 0) return { ok: false, error: 'Tick at least one tab before approving.' }

  const patch: Record<string, any> = { perms: p, companies: cos }
  if (approve) { patch.status = 'active'; patch.approved_at = new Date().toISOString() }
  const { error } = await supabase.from('app_users').update(patch).eq('id', id)
  if (error) return { ok: false, error: error.message }
  revalidatePath('/admin')
  return { ok: true, message: approve ? 'Approved — they can log in now.' : 'Saved.' }
}

export async function setStatusAction(id: number, status: 'active' | 'disabled'): Promise<AdminResult> {
  if (!(await owner())) return { ok: false, error: 'Owner only.' }
  const t = await target(id)
  if (!t) return { ok: false, error: 'User not found.' }
  if (t.is_owner) return { ok: false, error: 'You cannot disable the owner account.' }
  if (status === 'active' && t.status === 'pending') return { ok: false, error: 'Use Approve for new sign-ups.' }
  // Disabling bumps the session version → logged out everywhere, immediately.
  const { error } = await supabase.from('app_users')
    .update({ status, session_version: t.session_version + 1 }).eq('id', id)
  if (error) return { ok: false, error: error.message }
  revalidatePath('/admin')
  return { ok: true, message: status === 'disabled' ? 'Disabled — they can no longer log in.' : 'Enabled again.' }
}

// Gives a temporary password, shown ONCE to the owner. The user must change it at next login.
export async function resetPasswordAction(id: number): Promise<AdminResult> {
  if (!(await owner())) return { ok: false, error: 'Owner only.' }
  const t = await target(id)
  if (!t) return { ok: false, error: 'User not found.' }
  if (t.is_owner) return { ok: false, error: 'Change your own password in My account.' }
  const temp = tempPassword()
  const { error } = await supabase.from('app_users').update({
    password_hash: hashPassword(temp), must_change_password: true,
    session_version: t.session_version + 1, failed_logins: 0, locked_until: null,
  }).eq('id', id)
  if (error) return { ok: false, error: error.message }
  revalidatePath('/admin')
  return { ok: true, temp, message: 'Send this temporary password to them (e.g. on WhatsApp). It is shown only once.' }
}

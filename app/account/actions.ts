'use server'

// 🔒 My account: change my own password, and upload my profile photo.
import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { supabase } from '@/lib/supabase'
import { getCurrentUser, hashPassword, homeFor, passwordProblem, verifyPassword, type DbUser } from '@/lib/auth'
import { SESSION_COOKIE, SESSION_DAYS, signSession } from '@/lib/session-token'

export type AccountResult = { ok: boolean; error?: string; go?: string }

export async function changePasswordAction(form: FormData): Promise<AccountResult> {
  const u = await getCurrentUser()
  if (!u) return { ok: false, error: 'Please log in again.' }
  const current = String(form.get('current') ?? '')
  const next = String(form.get('password') ?? '')
  const confirm = String(form.get('confirm') ?? '')
  if (!verifyPassword(current, u.password_hash)) return { ok: false, error: 'Your current password is not right.' }
  const bad = passwordProblem(next) || (next !== confirm ? 'The two new passwords do not match.' : null)
    || (next === current ? 'Pick a new password different from the old one.' : null)
  if (bad) return { ok: false, error: bad }

  // New version → every other device using the old password gets logged out.
  const version = u.session_version + 1
  const { data, error } = await supabase.from('app_users')
    .update({ password_hash: hashPassword(next), must_change_password: false, session_version: version })
    .eq('id', u.id).select('*').maybeSingle()
  if (error || !data) return { ok: false, error: 'Could not save — try again.' }
  const jar = await cookies()
  jar.set(SESSION_COOKIE, signSession(u.id, version), {
    httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: SESSION_DAYS * 86_400,
  })
  return { ok: true, go: homeFor(data as DbUser) }
}

// The browser shrinks the photo to a small JPEG first, then sends it as a data URL.
export async function uploadPhotoAction(dataUrl: string): Promise<AccountResult> {
  const u = await getCurrentUser()
  if (!u || u.must_change_password) return { ok: false, error: 'Please log in again.' }
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '')
  if (!m) return { ok: false, error: 'That photo could not be read.' }
  const bytes = Buffer.from(m[1], 'base64')
  if (bytes.length > 400_000) return { ok: false, error: 'Photo is too big.' }

  const path = `avatars/user-${u.id}-${Date.now()}.jpg`
  const up = await supabase.storage.from('vault').upload(path, bytes, { contentType: 'image/jpeg', upsert: true })
  if (up.error) return { ok: false, error: 'Upload failed: ' + up.error.message }
  const old = u.photo_path
  await supabase.from('app_users').update({ photo_path: path }).eq('id', u.id)
  if (old) await supabase.storage.from('vault').remove([old])
  revalidatePath('/', 'layout')
  return { ok: true }
}

'use server'

// 🔒 Log in, sign up, and the one-time owner setup. These run on the server; the
// login page (a client component) calls them. /login is outside the front door
// (proxy.ts), so these work before anyone is logged in.

import crypto from 'crypto'
import { cookies } from 'next/headers'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { SESSION_COOKIE, SESSION_DAYS, signSession } from '@/lib/session-token'
import {
  hashPassword, verifyPassword, passwordProblem, normUsername, usernameProblem, homeFor, toPublic, type DbUser,
} from '@/lib/auth'

export type AuthResult = { ok: boolean; error?: string; message?: string; go?: string }

const MAX_TRIES = 5
const LOCK_MINUTES = 15
const slow = () => new Promise(r => setTimeout(r, 400))   // makes password guessing slower

async function startSession(u: DbUser) {
  const jar = await cookies()
  jar.set(SESSION_COOKIE, signSession(u.id, u.session_version), {
    httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: SESSION_DAYS * 86_400,
  })
}

const str = (f: FormData, k: string) => {
  const v = f.get(k)
  return typeof v === 'string' ? v : ''
}

export async function loginAction(form: FormData): Promise<AuthResult> {
  if (!supabaseConfigured) return { ok: false, error: 'The database is not connected yet.' }
  const username = normUsername(str(form, 'username'))
  const password = str(form, 'password')
  if (!username || !password) return { ok: false, error: 'Enter your username and password.' }

  const { data } = await supabase.from('app_users').select('*').eq('username', username).maybeSingle()
  const u = data as DbUser | null
  if (!u) { await slow(); return { ok: false, error: 'Wrong username or password.' } }

  if (u.is_owner && !u.password_hash) {
    return { ok: false, error: 'First time? Tap "First-time owner setup" below to choose your password.' }
  }
  if (u.locked_until && new Date(u.locked_until).getTime() > Date.now()) {
    return { ok: false, error: `Too many wrong tries. Try again in ${LOCK_MINUTES} minutes.` }
  }
  if (!verifyPassword(password, u.password_hash)) {
    const tries = (u.failed_logins ?? 0) + 1
    await supabase.from('app_users').update({
      failed_logins: tries >= MAX_TRIES ? 0 : tries,
      locked_until: tries >= MAX_TRIES ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null,
    }).eq('id', u.id)
    await slow()
    return { ok: false, error: 'Wrong username or password.' }
  }
  if (u.status === 'pending') return { ok: false, error: 'Your account is waiting for approval from How Vin.' }
  if (u.status !== 'active') return { ok: false, error: 'This account has been disabled. Please speak to How Vin.' }

  await supabase.from('app_users')
    .update({ failed_logins: 0, locked_until: null, last_login_at: new Date().toISOString() })
    .eq('id', u.id)
  await startSession(u)
  return { ok: true, go: u.must_change_password ? '/account?force=1' : homeFor(toPublic({ ...u, perms: u.perms ?? {}, companies: u.companies ?? [] })) }
}

export async function signupAction(form: FormData): Promise<AuthResult> {
  if (!supabaseConfigured) return { ok: false, error: 'The database is not connected yet.' }
  const username = normUsername(str(form, 'username'))
  const displayName = str(form, 'display_name').trim()
  const password = str(form, 'password')
  const confirm = str(form, 'confirm')

  const bad = usernameProblem(username)
    || (!displayName || displayName.length > 40 ? 'Enter your name (up to 40 letters).' : null)
    || passwordProblem(password)
    || (password !== confirm ? 'The two passwords do not match.' : null)
  if (bad) return { ok: false, error: bad }

  const { error } = await supabase.from('app_users').insert({
    username, display_name: displayName, password_hash: hashPassword(password), status: 'pending',
  })
  if (error) {
    if (/duplicate|unique/i.test(error.message)) return { ok: false, error: 'That username is taken — pick another.' }
    return { ok: false, error: 'Could not sign you up right now. Try again.' }
  }
  return { ok: true, message: 'Request sent! How Vin will approve your account — then log in with this username and password.' }
}

// One-time: the owner (Howvin) chooses a password. Proven with the old APP_PASSCODE,
// so a stranger who finds the site first cannot claim the owner account.
export async function ownerSetupAction(form: FormData): Promise<AuthResult> {
  if (!supabaseConfigured) return { ok: false, error: 'The database is not connected yet.' }
  const passcode = (process.env.APP_PASSCODE ?? '').trim()
  const code = str(form, 'passcode').trim()
  const password = str(form, 'password')
  const confirm = str(form, 'confirm')

  const { data } = await supabase.from('app_users').select('*').eq('is_owner', true).order('id').limit(1).maybeSingle()
  const owner = data as DbUser | null
  if (!owner) return { ok: false, error: 'Owner account not found — run the database update first.' }
  if (owner.password_hash) return { ok: false, error: 'The owner password is already set. Log in normally.' }
  if (!passcode) return { ok: false, error: 'APP_PASSCODE is not set on the server, so setup cannot be verified.' }

  const a = crypto.createHash('sha256').update(code).digest()
  const b = crypto.createHash('sha256').update(passcode).digest()
  if (!crypto.timingSafeEqual(a, b)) { await slow(); return { ok: false, error: 'That old passcode is not right.' } }

  const bad = passwordProblem(password) || (password !== confirm ? 'The two passwords do not match.' : null)
  if (bad) return { ok: false, error: bad }

  const { data: updated, error } = await supabase.from('app_users')
    .update({ password_hash: hashPassword(password), last_login_at: new Date().toISOString() })
    .eq('id', owner.id).is('password_hash', null)
    .select('*').maybeSingle()
  if (error || !updated) return { ok: false, error: 'Could not save — try again.' }
  await startSession(updated as DbUser)
  return { ok: true, go: '/' }
}

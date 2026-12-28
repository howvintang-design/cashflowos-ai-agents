import 'server-only'
import crypto from 'crypto'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { supabase, supabaseConfigured } from './supabase'
import { SESSION_COOKIE, verifySession } from './session-token'
import { can, COMPANIES, companiesOf, TAB_LIST, type CompanyKey, type PublicUser, type TabKey } from './permissions'
import type { Rec } from './records'

// 🔒 Staff logins. Passwords are stored as salted scrypt hashes — never in plain text.

export type DbUser = PublicUser & {
  status: 'pending' | 'active' | 'disabled'
  password_hash: string | null
  must_change_password: boolean
  photo_path: string | null
  session_version: number
  failed_logins: number
  locked_until: string | null
  last_login_at: string | null
  approved_at: string | null
  created_at: string
}

// ---- passwords ----------------------------------------------------------
export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16)
  const hash = crypto.scryptSync(pw, salt, 64)
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`
}

export function verifyPassword(pw: string, stored: string | null): boolean {
  if (!stored) return false
  const [algo, s, h] = stored.split('$')
  if (algo !== 'scrypt' || !s || !h) return false
  const want = Buffer.from(h, 'base64')
  const got = crypto.scryptSync(pw, Buffer.from(s, 'base64'), want.length)
  return crypto.timingSafeEqual(got, want)
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return 'Password must be at least 8 characters.'
  if (pw.length > 100) return 'Password is too long.'
  return null
}

// A readable temporary password for resets, e.g. "hc-7KQ4-M2XP".
export function tempPassword(): string {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const pick = (n: number) => Array.from(crypto.randomBytes(n), b => abc[b % abc.length]).join('')
  return `hc-${pick(4)}-${pick(4)}`
}

export const normUsername = (u: string) => u.trim().toLowerCase()
export const usernameProblem = (u: string) =>
  /^[a-z0-9._-]{3,20}$/.test(u) ? null : 'Username: 3–20 letters/numbers (dots, dashes and underscores are OK). No spaces.'

// ---- current user -------------------------------------------------------
// Cached per request: every component that asks gets the same answer for free.
export const getCurrentUser = cache(async (): Promise<DbUser | null> => {
  if (!supabaseConfigured) return null
  const jar = await cookies()
  const claims = verifySession(jar.get(SESSION_COOKIE)?.value)
  if (!claims) return null
  const { data, error } = await supabase.from('app_users').select('*').eq('id', claims.u).maybeSingle()
  if (error || !data) return null
  const u = data as DbUser
  // A disabled account, or a password reset (version bump), ends the session immediately.
  if (u.status !== 'active' || u.session_version !== claims.v) return null
  u.perms = u.perms ?? {}
  u.companies = u.companies ?? []
  return u
})

export async function requireUser(): Promise<DbUser> {
  const u = await getCurrentUser()
  if (!u) redirect('/login')
  if (u.must_change_password) redirect('/account?force=1')
  return u
}

export async function requireOwner(): Promise<DbUser> {
  const u = await requireUser()
  if (!u.is_owner) redirect('/no-access')
  return u
}

// First tab this user is allowed to open (where to send them after login).
export function homeFor(u: PublicUser): string {
  return TAB_LIST.find(t => can(u, t.key))?.href ?? '/account'
}

export async function requireTab(tab: TabKey, need: 'view' | 'edit' = 'view'): Promise<DbUser> {
  const u = await requireUser()
  if (!can(u, tab, need)) {
    if (tab === 'dashboard' && need === 'view') redirect(homeFor(u))
    redirect('/no-access')
  }
  return u
}

// ---- company filter -----------------------------------------------------
export const COMPANY_COOKIE = 'cfo_company'

// The company the user picked in the sidebar switcher ('all' = every company they may see).
export async function selectedCompany(u: PublicUser): Promise<'all' | CompanyKey> {
  const allowed = companiesOf(u)
  const jar = await cookies()
  const v = jar.get(COMPANY_COOKIE)?.value
  if (v && v !== 'all' && (allowed as string[]).includes(v)) return v as CompanyKey
  return allowed.length === 1 ? allowed[0] : 'all'
}

// Can this user see a record of this company? Untagged (null) = owner only.
export function recordVisibleTo(u: PublicUser, company: string | null): boolean {
  if (company == null) return u.is_owner
  return (companiesOf(u) as string[]).includes(company)
}

// Records filtered to what the logged-in user may see + the company switcher.
export async function getVisibleRecords(rows: Rec[]): Promise<Rec[]> {
  const u = await requireUser()
  const pick = await selectedCompany(u)
  return rows.filter(r => {
    const c = (r as any).company ?? null
    if (!recordVisibleTo(u, c)) return false
    // Only one company in this app: untagged rows (e.g. added by the bot) stay visible to the owner.
    return pick === 'all' || COMPANIES.length === 1 || c === pick
  })
}

// ---- profile photos -----------------------------------------------------
// Photos live in the private "vault" bucket under avatars/; we hand out 1-hour signed links.
export async function photoUrls(paths: (string | null)[]): Promise<Record<string, string>> {
  const list = paths.filter((p): p is string => !!p)
  if (!list.length) return {}
  const { data } = await supabase.storage.from('vault').createSignedUrls(list, 3600)
  const out: Record<string, string> = {}
  for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl
  return out
}

export const toPublic = (u: DbUser): PublicUser => ({
  id: u.id, username: u.username, display_name: u.display_name,
  is_owner: u.is_owner, perms: u.perms, companies: u.companies,
})

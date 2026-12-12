import crypto from 'crypto'

// 🔒 The signed login cookie. Shared by proxy.ts (fast check on every request)
// and lib/auth.ts (full check against the database).
//
// Cookie value = base64url(JSON {u: userId, v: sessionVersion, e: expiresAtMs}) + "." + HMAC
// The HMAC key is derived from the server-only SUPABASE_SERVICE_ROLE_KEY, so no
// extra secret has to be configured — and nobody can forge a cookie without it.

export const SESSION_COOKIE = 'cfo_session'
export const SESSION_DAYS = 30

export type SessionClaims = { u: number; v: number; e: number }

function key(): Buffer {
  const base = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim()
  return crypto.createHash('sha256').update('homicare-session-v1:' + base).digest()
}

const b64 = (b: Buffer) => b.toString('base64url')

export function signSession(userId: number, version: number): string {
  const claims: SessionClaims = { u: userId, v: version, e: Date.now() + SESSION_DAYS * 86_400_000 }
  const body = b64(Buffer.from(JSON.stringify(claims)))
  const sig = b64(crypto.createHmac('sha256', key()).update(body).digest())
  return `${body}.${sig}`
}

// Returns the claims if the cookie is genuine and not expired, else null. Never throws.
export function verifySession(token: string | undefined | null): SessionClaims | null {
  if (!token || typeof token !== 'string') return null
  const dot = token.indexOf('.')
  if (dot < 1) return null
  const body = token.slice(0, dot)
  const sig = token.slice(dot + 1)
  const want = crypto.createHmac('sha256', key()).update(body).digest()
  let got: Buffer
  try { got = Buffer.from(sig, 'base64url') } catch { return null }
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null
  try {
    const c = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionClaims
    if (!Number.isFinite(c.u) || !Number.isFinite(c.v) || !Number.isFinite(c.e)) return null
    if (c.e < Date.now()) return null
    return c
  } catch {
    return null
  }
}

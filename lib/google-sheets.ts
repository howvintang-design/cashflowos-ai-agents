import 'server-only'
import { createSign } from 'node:crypto'

// Read-only Google Sheets access through a service account (a robot Google login).
// Setup: put the whole service-account JSON key in the Vercel env var
// GOOGLE_SERVICE_ACCOUNT_JSON, and share each sheet with the robot's email (Viewer).
// No extra npm packages: we sign the Google token request ourselves.

type Key = { client_email: string; private_key: string }

function readKey(): Key | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim()
  if (!raw) return null
  try {
    const k = JSON.parse(raw)
    if (!k.client_email || !k.private_key) return null
    // Some copy-pastes turn the key's line breaks into literal "\n".
    return { client_email: k.client_email, private_key: String(k.private_key).replace(/\\n/g, '\n') }
  } catch {
    return null
  }
}

export const sheetsConfigured = () => readKey() !== null
export const robotEmail = () => readKey()?.client_email ?? null

const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64url')

let cached: { token: string; exp: number } | null = null

async function accessToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token
  const key = readKey()
  if (!key) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not set (or is not valid JSON).')
  const now = Math.floor(Date.now() / 1000)
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claim = b64url(JSON.stringify({
    iss: key.client_email,
    scope: 'https://www.googleapis.com/auth/spreadsheets.readonly https://www.googleapis.com/auth/calendar.readonly',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }))
  const signer = createSign('RSA-SHA256')
  signer.update(`${head}.${claim}`)
  const jwt = `${head}.${claim}.${b64url(signer.sign(key.private_key))}`
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  })
  const j: any = await res.json().catch(() => ({}))
  if (!res.ok || !j.access_token) throw new Error(`Google login failed: ${j.error_description || j.error || res.status}`)
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 }
  return cached.token
}

export type Cell = string | number | boolean | null
export type Grid = Cell[][]

// Read several tab ranges of one spreadsheet. Numbers come back as numbers and
// real date cells as Google date serials (days since 1899-12-30).
export async function readRanges(spreadsheetId: string, ranges: string[]): Promise<Record<string, Grid>> {
  const token = await accessToken()
  const qs = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' })
  for (const r of ranges) qs.append('ranges', r)
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${qs}`, {
    headers: { authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  const j: any = await res.json().catch(() => ({}))
  if (!res.ok) {
    const msg = j?.error?.message || String(res.status)
    if (res.status === 403 || res.status === 404) {
      throw new Error(`No access to sheet ${spreadsheetId}. Share it with ${robotEmail()} as Viewer. (${msg})`)
    }
    throw new Error(`Sheets read failed: ${msg}`)
  }
  const out: Record<string, Grid> = {}
  ranges.forEach((r, i) => { out[r] = (j.valueRanges?.[i]?.values ?? []) as Grid })
  return out
}

// ---- Google Calendar (read-only) ----------------------------------------
// The calendar owner shares the calendar with the robot email
// ("See all event details"). calendarId is the owner's email for their main calendar.
export type CalEvent = {
  id: string
  summary?: string
  description?: string
  location?: string
  status?: string
  start?: { dateTime?: string; date?: string }
  end?: { dateTime?: string; date?: string }
}

export async function readCalendar(calendarId: string, fromISO: string, toISO: string): Promise<CalEvent[]> {
  const token = await accessToken()
  const out: CalEvent[] = []
  let pageToken = ''
  for (let i = 0; i < 10; i++) {
    const qs = new URLSearchParams({ timeMin: fromISO, timeMax: toISO, singleEvents: 'true', orderBy: 'startTime', maxResults: '250' })
    if (pageToken) qs.set('pageToken', pageToken)
    const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${qs}`, {
      headers: { authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
    const j: any = await res.json().catch(() => ({}))
    if (!res.ok) {
      const msg = j?.error?.message || String(res.status)
      if (res.status === 403 || res.status === 404) {
        throw new Error(`No access to calendar ${calendarId}. Share it with ${robotEmail()} ("See all event details"), and enable the Google Calendar API. (${msg})`)
      }
      throw new Error(`Calendar read failed: ${msg}`)
    }
    out.push(...((j.items ?? []) as CalEvent[]))
    pageToken = j.nextPageToken || ''
    if (!pageToken) break
  }
  return out
}

// Authenticated call to any Google API the robot's scopes allow (used for calendar watch).
export async function googleFetch(url: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; body: any }> {
  const token = await accessToken()
  const res = await fetch(url, {
    ...init,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers || {}) },
    cache: 'no-store',
  })
  const body = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, body }
}

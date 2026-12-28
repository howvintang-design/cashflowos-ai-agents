import 'server-only'
import { createHmac, randomUUID } from 'crypto'
import { supabase } from './supabase'
import { googleFetch } from './google-sheets'
import { logRun } from './runs'
import { CALENDAR_ID, CALENDAR_IDS } from './sheet-sync'

// Google Calendar push: Google calls /api/calendar-hook the moment an event on the
// homicare.sb calendar is added / changed / removed, so the quotation agent reacts
// within seconds. A channel lasts up to 7 days; the daily cron renews it.

export const hookToken = () =>
  createHmac('sha256', (process.env.CRON_SECRET || 'no-secret').trim()).update('calendar-hook').digest('hex').slice(0, 40)

const hookUrl = () => {
  const host = (process.env.APP_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || 'homicare.vercel.app').replace(/^https?:\/\//, '').replace(/\/$/, '')
  return `https://${host}/api/calendar-hook`
}

type Channel = { id: string; resourceId: string; expiration: number }

async function current(calendar: string): Promise<Channel | null> {
  let q = supabase
    .from('agent_runs').select('detail').eq('agent_key', 'calendar-watch').eq('outcome', 'ok')
  // Channels made before there were several calendars have no calendar noted: they are the main one.
  q = calendar === CALENDAR_ID ? q.or(`detail->>calendar.is.null,detail->>calendar.eq."${calendar}"`) : q.eq('detail->>calendar', calendar)
  const { data, error } = await q.order('started_at', { ascending: false }).limit(1)
  if (error) throw new Error(`calendar watch: ${error.message}`)
  const d = data?.[0]?.detail
  return d?.id && d?.resourceId ? { id: d.id, resourceId: d.resourceId, expiration: Number(d.expiration) } : null
}

type WatchResult = { renewed: boolean; expires?: string; error?: string }

export async function ensureCalendarWatch(force = false): Promise<WatchResult[]> {
  return Promise.all(CALENDAR_IDS.map(id => watchOne(id, force).catch(e => ({ renewed: false, error: String(e?.message || e) }))))
}

async function watchOne(calendar: string, force: boolean): Promise<WatchResult> {
  const cur = await current(calendar)
  if (!force && cur && cur.expiration - Date.now() > 2 * 86400000) {
    return { renewed: false, expires: new Date(cur.expiration).toISOString() }
  }
  const res = await googleFetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar)}/events/watch`,
    { method: 'POST', body: JSON.stringify({ id: randomUUID(), type: 'web_hook', address: hookUrl(), token: hookToken(), params: { ttl: String(7 * 86400) } }) },
  )
  if (!res.ok) {
    const error = res.body?.error?.message || String(res.status)
    await logRun('calendar-watch', 'failed', { error, calendar })
    return { renewed: false, error }
  }
  const ch: Channel = { id: res.body.id, resourceId: res.body.resourceId, expiration: Number(res.body.expiration) }
  await logRun('calendar-watch', 'ok', { ...ch, calendar, address: hookUrl() })
  // Stop the old channel so Google doesn't call us twice per change.
  if (cur) {
    await googleFetch('https://www.googleapis.com/calendar/v3/channels/stop', {
      method: 'POST', body: JSON.stringify({ id: cur.id, resourceId: cur.resourceId }),
    }).catch(() => {})
  }
  return { renewed: true, expires: new Date(ch.expiration).toISOString() }
}

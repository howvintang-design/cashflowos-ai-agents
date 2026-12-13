import 'server-only'
import { createHmac, randomUUID } from 'crypto'
import { supabase } from './supabase'
import { googleFetch } from './google-sheets'
import { logRun } from './runs'
import { CALENDAR_ID } from './sheet-sync'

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

async function current(): Promise<Channel | null> {
  const { data } = await supabase
    .from('agent_runs').select('detail').eq('agent_key', 'calendar-watch').eq('outcome', 'ok')
    .order('started_at', { ascending: false }).limit(1)
  const d = data?.[0]?.detail
  return d?.id && d?.resourceId ? { id: d.id, resourceId: d.resourceId, expiration: Number(d.expiration) } : null
}

export async function ensureCalendarWatch(force = false): Promise<{ renewed: boolean; expires?: string; error?: string }> {
  const cur = await current()
  if (!force && cur && cur.expiration - Date.now() > 2 * 86400000) {
    return { renewed: false, expires: new Date(cur.expiration).toISOString() }
  }
  const res = await googleFetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(CALENDAR_ID)}/events/watch`,
    { method: 'POST', body: JSON.stringify({ id: randomUUID(), type: 'web_hook', address: hookUrl(), token: hookToken(), params: { ttl: String(7 * 86400) } }) },
  )
  if (!res.ok) {
    const error = res.body?.error?.message || String(res.status)
    await logRun('calendar-watch', 'failed', { error })
    return { renewed: false, error }
  }
  const ch: Channel = { id: res.body.id, resourceId: res.body.resourceId, expiration: Number(res.body.expiration) }
  await logRun('calendar-watch', 'ok', { ...ch, address: hookUrl() })
  // Stop the old channel so Google doesn't call us twice per change.
  if (cur) {
    await googleFetch('https://www.googleapis.com/calendar/v3/channels/stop', {
      method: 'POST', body: JSON.stringify({ id: cur.id, resourceId: cur.resourceId }),
    }).catch(() => {})
  }
  return { renewed: true, expires: new Date(ch.expiration).toISOString() }
}

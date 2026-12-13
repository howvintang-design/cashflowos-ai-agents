import { syncSheets } from '@/lib/sheet-sync'
import { ensureCalendarWatch } from '@/lib/calendar-watch'

// Daily Google Sheets → Supabase sync. Vercel Cron calls this at 00:30 UTC
// (8:30am Malaysia), half an hour before the 9am morning brief.
// Same fail-closed Bearer check as /api/cron-daily.
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('forbidden', { status: 401 })
  }
  const report = await syncSheets('cron')
  const calendarWatch = await ensureCalendarWatch(new URL(req.url).searchParams.has('rewatch')).catch(e => ({ error: String(e?.message || e) }))
  return Response.json({ ...report, calendarWatch }, { status: report.ok ? 200 : 500 })
}

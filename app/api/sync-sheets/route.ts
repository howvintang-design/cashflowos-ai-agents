import { syncSheets } from '@/lib/sheet-sync'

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
  return Response.json(report, { status: report.ok ? 200 : 500 })
}

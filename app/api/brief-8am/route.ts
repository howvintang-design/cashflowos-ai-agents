import { getRecords } from '@/lib/records'
import { buildMaterialsBrief, mytDate } from '@/lib/materials-brief'
import { syncSheets } from '@/lib/sheet-sync'
import { logRun } from '@/lib/runs'

// 8:00am Malaysia materials brief → Telegram.
// Triggered by Supabase pg_cron at 00:00 UTC (exact to the minute, runs in the
// cloud even when the laptop is off). Steps: refresh the Google Sheets, then send
// yesterday's material moves + items running low in the store.
// Same fail-closed Bearer check as the other cron routes (CRON_SECRET).
// Add ?dry=1 to get the message back without sending it.

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('forbidden', { status: 401 })
  }
  const dry = new URL(req.url).searchParams.get('dry') === '1'

  // 1) Fresh data first. If the sync fails we still send, with a warning line.
  const sync = await syncSheets('cron')
  const inv = sync.sources.find(s => s.name === 'Inventory')
  const syncNote = inv?.ok ? '' : `⚠️ Sheet sync problem: ${inv?.error || sync.sources[0]?.error || 'unknown'} (showing last saved data)`

  // 2) Build the message from Homicare records only.
  const rows = (await getRecords()).filter(r => (r.company ?? 'homicare') === 'homicare')
  const text = buildMaterialsBrief(rows, mytDate(0), syncNote)
  if (dry) return Response.json({ ok: true, dry: true, text, sync })

  // 3) Send to the owner. Report Telegram's answer so failures are visible.
  const chat = process.env.OWNER_CHAT_ID?.trim()
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (!chat || !token) {
    await logRun('brief-8am', 'failed', { error: 'OWNER_CHAT_ID or TELEGRAM_BOT_TOKEN missing' })
    return Response.json({ ok: false, error: 'OWNER_CHAT_ID or TELEGRAM_BOT_TOKEN missing' }, { status: 500 })
  }
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text, parse_mode: 'HTML' }),
  })
  const tg: any = await res.json().catch(() => ({}))
  const ok = !!tg.ok
  await logRun('brief-8am', ok ? 'ok' : 'failed', { message_id: tg.result?.message_id, error: tg.description, sync_ok: sync.ok })
  return Response.json({ ok, message_id: tg.result?.message_id ?? null, error: tg.description ?? null, sync_ok: sync.ok }, { status: ok ? 200 : 502 })
}

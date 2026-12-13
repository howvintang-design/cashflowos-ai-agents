import { getRecords } from '@/lib/records'
import { buildMaterialsBrief, mytDate } from '@/lib/materials-brief'
import { syncSheets } from '@/lib/sheet-sync'
import { runQuoteMorning } from '@/lib/quote-agent'
import { logRun } from '@/lib/runs'

// 8:00am Malaysia materials brief → Telegram.
// Triggered by Vercel Cron at 00:00 UTC (lands 8:00-8:59 MYT on Hobby; runs in the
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
  //    Capped at 35s so a slow Google call can't eat the 60s budget and block the send.
  type Sync = Awaited<ReturnType<typeof syncSheets>>
  const timeout = new Promise<null>(r => setTimeout(() => r(null), 35_000))
  const sync: Sync | null = await Promise.race([syncSheets('cron').catch(() => null), timeout])
  const inv = sync?.sources.find(s => s.name === 'Inventory')
  const syncNote = inv?.ok ? '' : `⚠️ Sheet sync ${sync ? `problem: ${inv?.error || sync.sources[0]?.error || 'unknown'}` : 'too slow'} (showing last saved data)`

  // 2) Build the message from Homicare records only.
  const rows = (await getRecords()).filter(r => (r.company ?? 'homicare') === 'homicare')
  let text = buildMaterialsBrief(rows, mytDate(0), syncNote)
  if (!rows.some(r => r.category === 'stock')) text += '\n\n⚠️ No stock data loaded. Check the app.'
  // Telegram's limit is 4096 chars. Cut on a line break so no HTML tag is split.
  if (text.length > 4000) text = text.slice(0, text.lastIndexOf('\n', 3950)) + '\n…(cut, see Tasks tab)'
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
    signal: AbortSignal.timeout(10_000),
  }).catch((e: any) => ({ json: async () => ({ ok: false, description: String(e?.message || e) }) }) as unknown as Response)
  const tg: any = await res.json().catch(() => ({}))
  const ok = !!tg.ok
  // Homicare quotations: day-after-visit "Do now / Remind me tomorrow" prompts.
  const quotes = await runQuoteMorning().catch((e: any) => ({ nudged: 0, error: String(e?.message || e) }))
  await logRun('brief-8am', ok ? 'ok' : 'failed', { message_id: tg.result?.message_id, error: tg.description, sync_ok: !!sync?.ok })
  return Response.json({ ok, message_id: tg.result?.message_id ?? null, error: tg.description ?? null, sync_ok: !!sync?.ok, quotes }, { status: ok ? 200 : 502 })
}

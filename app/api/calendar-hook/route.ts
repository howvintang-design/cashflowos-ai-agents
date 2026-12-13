import { after } from 'next/server'
import { supabase } from '@/lib/supabase'
import { syncSheets } from '@/lib/sheet-sync'
import { hookToken } from '@/lib/calendar-watch'

// Google Calendar push notifications for homicare.sb@gmail.com.
// Google only says "something changed" — we re-read the calendar and run the quotation agent.
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(req: Request) {
  if (req.headers.get('x-goog-channel-token') !== hookToken()) return new Response('forbidden', { status: 401 })
  const state = req.headers.get('x-goog-resource-state')
  if (state === 'sync') return new Response('ok') // channel just created

  // Bursts: Google can send several pings for one edit. Let one run per 30 seconds
  // (claim a slot in tg_updates with a negative id — Telegram ids are always positive).
  const slot = -(1e12 + Math.floor(Date.now() / 30000))
  const { data } = await supabase.from('tg_updates').upsert({ update_id: slot }, { onConflict: 'update_id', ignoreDuplicates: true }).select()
  if (!data?.length) return new Response('ok')

  after(async () => {
    await new Promise(r => setTimeout(r, 4000)) // let the burst settle
    await syncSheets('calendar', ['Google Calendar']).catch(e => console.error('[CFO] calendar hook sync:', e))
  })
  return new Response('ok')
}

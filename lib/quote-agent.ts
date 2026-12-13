import 'server-only'
import { supabase } from './supabase'
import { logRun } from './runs'
import { sendMessage, editMessageReplyMarkup } from './telegram'
import { sendDocument, sendTracked } from './telegram-doc'
import { runAutopilot, proposeAndNotify, claim, type ActionRow } from './actions'
import { parseVisit, parseLines, totalOf, linesHtml, money, HOW_TO_REPLY, type QuoteLine } from './quote-parse'
import { buildQuotePdf } from './quote-pdf'

// ============================================================
// Homicare Quotation agent
//  🟢 site visit booked on homicare.sb calendar → draft quote (customer, phone, address)
//     + Telegram ping asking for sqft & rate after the visit; reminder the day after.
//  🟡 reply with items → revised quote → waits for YES (Telegram or app)
//  ✅ on YES → quotation PDF sent to Telegram. The robot never messages customers.
// For now every message goes to the owner (OWNER_CHAT_ID).
// ============================================================

export const QUOTE_SOURCE = 'agent:quotation'
const owner = () => (process.env.OWNER_CHAT_ID || '').trim()
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' })
const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

type Rec = { id: number; title: string; status: string; amount: number; due_date: string | null; notes: string | null; meta: Record<string, any> }

async function quoteBy(filter: (q: any) => any): Promise<Rec[]> {
  const { data, error } = await filter(supabase.from('records').select('id,title,status,amount,due_date,notes,meta').eq('category', 'quote'))
  if (error) throw new Error(error.message)
  return (data ?? []) as Rec[]
}

async function patchQuote(q: Rec, fields: Partial<Rec>, meta: Record<string, any> = {}) {
  const next = { ...fields, meta: { ...q.meta, ...meta } }
  const { error } = await supabase.from('records').update(next).eq('id', q.id)
  if (error) throw new Error(`quote update: ${error.message}`)
  Object.assign(q, next)
}

function visitDetails(v: Rec) {
  const d = parseVisit(v.title, v.notes ?? '', String(v.meta?.location ?? ''))
  return { customer: d.name, phone: d.phone, address: d.address, visit_date: v.due_date, visit_time: v.meta?.time ?? '' }
}

const header = (q: Rec) =>
  `<b>${esc(q.meta.quote_no)}</b> · ${esc(q.meta.customer)}\n` +
  `📞 ${esc(q.meta.phone || 'no phone on the event')}\n📍 ${esc(q.meta.address || 'no address on the event')}\n` +
  `📅 Site visit ${esc(q.meta.visit_date || '')}${q.meta.visit_time ? ` ${esc(q.meta.visit_time)}` : ''}`

// ---- 🟢 executor: create the draft quote (runs through runAutopilot = once only) ----
export async function createDraftQuote(p: any): Promise<any> {
  const quote_no_base = `HQ${String(p.visit_date || today()).replace(/-/g, '').slice(2)}`
  const { data, error } = await supabase
    .from('records')
    .insert({
      category: 'quote', company: 'homicare', status: 'awaiting details', amount: 0,
      title: `${quote_no_base} · ${p.customer}`, due_date: p.visit_date ?? null, notes: null,
      created_at: new Date().toISOString(),
      meta: {
        source: QUOTE_SOURCE, visit_key: p.visit_key, customer: p.customer, phone: p.phone, address: p.address,
        visit_date: p.visit_date, visit_time: p.visit_time, lines: [], revision: 0, tg_msgs: [],
      },
    })
    .select('id')
  if (error) throw new Error(`draft quote insert: ${error.message}`)
  const id = data![0].id as number
  const quote_no = `${quote_no_base}-${id}`
  await supabase.from('records').update({ title: `${quote_no} · ${p.customer}`, meta: {
    source: QUOTE_SOURCE, visit_key: p.visit_key, customer: p.customer, phone: p.phone, address: p.address,
    visit_date: p.visit_date, visit_time: p.visit_time, lines: [], revision: 0, tg_msgs: [], quote_no,
  } }).eq('id', id)
  return { kind: 'quote_draft', record_id: id, quote_no, title: `${quote_no} · ${p.customer}` }
}

// ---- The watcher: runs after every calendar sync ----
export async function runQuoteAgent(): Promise<{ created: number; updated: number; cancelled: number; reminded: number }> {
  const out = { created: 0, updated: 0, cancelled: 0, reminded: 0 }
  const chat = owner()
  const { data: vdata, error } = await supabase
    .from('records').select('id,title,status,amount,due_date,notes,meta')
    .eq('category', 'lead').eq('meta->>source', 'calendar:homicare')
  if (error) throw new Error(error.message)
  const visits = (vdata ?? []) as Rec[]
  const quotes = await quoteBy(q => q.eq('meta->>source', QUOTE_SOURCE))
  const byVisit = new Map(quotes.map(q => [q.meta?.visit_key as string, q]))
  const now = today()

  // 1) New site visit → draft quote + ping.
  for (const v of visits) {
    const key = v.meta?.sync_key as string
    const d = visitDetails(v)
    const q = byVisit.get(key)
    if (!q) {
      const done = await runAutopilot('quote-draft', { idempotencyKey: `quote-draft:${key}`, visit_key: key, ...d })
      if (!done) continue
      out.created++
      const [fresh] = await quoteBy(x => x.eq('id', done.result.record_id))
      if (chat && fresh) {
        const msg = await sendTracked(chat,
          `🗓️ <b>New site visit booked</b> — draft quotation started.\n\n${header(fresh)}\n\n${HOW_TO_REPLY}`)
        if (msg) await patchQuote(fresh, {}, { tg_msgs: [msg] })
      }
      continue
    }
    // 2) Visit moved / details edited while still waiting for details → keep the draft in step.
    if (q.status === 'awaiting details') {
      const changed = (['customer', 'phone', 'address', 'visit_date', 'visit_time'] as const).filter(k => (q.meta[k] ?? '') !== (d[k] ?? ''))
      if (changed.length) {
        await patchQuote(q, { due_date: d.visit_date, title: `${q.meta.quote_no} · ${d.customer}` }, d)
        out.updated++
        if (chat) await sendMessage(chat, `✏️ Site visit updated (${changed.join(', ')}) — ${header(q)}`)
      }
    }
  }

  // 3) Future visit removed from the calendar → cancel the draft (never delete).
  const live = new Set(visits.map(v => v.meta?.sync_key))
  for (const q of quotes) {
    if (q.status !== 'awaiting details' || live.has(q.meta.visit_key)) continue
    if ((q.meta.visit_date || '') < now) continue // past visits drop off the calendar window — that's normal
    await patchQuote(q, { status: 'cancelled' }, { cancelled_at: new Date().toISOString() })
    out.cancelled++
    if (chat) await sendMessage(chat, `🚫 Site visit removed from the calendar — marked <b>${esc(q.meta.quote_no)}</b> (${esc(q.meta.customer)}) as cancelled.`)
  }

  // 4) Day after the visit and still no details → one reminder.
  for (const q of quotes) {
    if (q.status !== 'awaiting details' || q.meta.reminded || !q.meta.visit_date || q.meta.visit_date >= now) continue
    if (!chat) break
    const msg = await sendTracked(chat, `⏰ <b>Still waiting for quotation details</b>\n\n${header(q)}\n\n${HOW_TO_REPLY}`)
    await patchQuote(q, {}, { reminded: true, tg_msgs: [...(q.meta.tg_msgs || []), ...(msg ? [msg] : [])] })
    out.reminded++
  }

  if (out.created || out.updated || out.cancelled || out.reminded) await logRun('quotation', 'ok', out)
  return out
}

// ---- 🟡 A Telegram reply with items → revised quote → ask for YES ----
// Returns true if the message was a quote reply (handled), false to let the bot carry on.
export async function handleQuoteReply(msg: any): Promise<boolean> {
  const replyTo = msg?.reply_to_message?.message_id
  if (!replyTo) return false
  const [q] = await quoteBy(x => x.contains('meta', { tg_msgs: [replyTo] }))
  if (!q) return false
  const chatId = msg.chat.id

  if (['approved', 'cancelled'].includes(q.status)) {
    await sendMessage(chatId, `${esc(q.meta.quote_no)} is already <b>${q.status}</b>. Book a new site visit for a new quotation.`)
    return true
  }
  const { lines, unread, remark } = parseLines(String(msg.text || ''))
  if (!lines.length) {
    await sendMessage(chatId, `🤔 I couldn't read any items.\n\n${HOW_TO_REPLY}`)
    return true
  }
  const total = totalOf(lines)
  const revision = Number(q.meta.revision || 0) + 1

  // A newer revision replaces any older one still waiting for a YES.
  if (q.meta.action_id) {
    const old = await claim(Number(q.meta.action_id), null, 'rejected')
    if (old?.notify_chat_id && old.notify_message_id) await editMessageReplyMarkup(old.notify_chat_id, old.notify_message_id)
  }
  await patchQuote(q, { status: 'pending approval', amount: total }, { lines, remark: remark || q.meta.remark || '', revision })

  const text =
    `📝 <b>Quotation ready for approval</b>${revision > 1 ? ` (revision ${revision})` : ''}\n\n${header(q)}\n\n` +
    `${linesHtml(lines)}\n\n<b>Total ${money(total)}</b>` +
    (q.meta.remark ? `\nRemark: ${esc(q.meta.remark)}` : '') +
    (unread.length ? `\n\n⚠️ Skipped (couldn't read): ${unread.map(esc).join(' | ')}` : '') +
    `\n\nApprove to get the PDF. To change it, reply to this message with the full item list again.`
  const row = await proposeAndNotify({
    agentKey: 'quotation',
    idempotencyKey: `quote:${q.id}:r${revision}`,
    payload: { quote_id: q.id, revision, quote_no: q.meta.quote_no, customer: q.meta.customer, total,
      note: `Quotation ${q.meta.quote_no} · ${q.meta.customer} · ${money(total)} (${lines.length} item${lines.length === 1 ? '' : 's'})${revision > 1 ? ` · rev ${revision}` : ''}` },
    chatId,
    text,
    expiresInH: 24 * 14,
  })
  if (row) {
    const { data } = await supabase.from('agent_actions').select('notify_message_id').eq('id', row.id)
    const mid = data?.[0]?.notify_message_id
    await patchQuote(q, {}, { action_id: row.id, tg_msgs: [...(q.meta.tg_msgs || []), ...(mid ? [mid] : [])] })
  }
  return true
}

// ---- ✅ executor: approved → PDF to Telegram ----
export async function approveQuote(p: any): Promise<any> {
  const [q] = await quoteBy(x => x.eq('id', Number(p.quote_id)))
  if (!q) throw new Error('quotation not found')
  if (Number(q.meta.revision) !== Number(p.revision)) throw new Error(`a newer revision (${q.meta.revision}) exists — approve that one`)
  const lines = (q.meta.lines || []) as QuoteLine[]
  const pdf = buildQuotePdf({
    quote_no: q.meta.quote_no, date: today(), customer: q.meta.customer, phone: q.meta.phone, address: q.meta.address,
    visit_date: q.meta.visit_date, lines, total: Number(q.amount), remark: q.meta.remark, revision: Number(q.meta.revision),
  })
  const file = `${q.meta.quote_no} ${q.meta.customer}.pdf`.replace(/[\\/:*?"<>|]/g, '')
  const chat = owner()
  const sent = chat
    ? await sendDocument(chat, pdf, file, `✅ <b>${esc(q.meta.quote_no)}</b> · ${esc(q.meta.customer)} · ${money(Number(q.amount))}\nForward this PDF to the customer on WhatsApp${q.meta.phone ? ` (${esc(q.meta.phone)})` : ''}.`)
    : null
  await patchQuote(q, { status: 'approved' }, { approved_at: new Date().toISOString(), pdf_sent: !!sent })
  return { kind: 'quote', quote_no: q.meta.quote_no, customer: q.meta.customer, total: Number(q.amount), pdf_sent: !!sent }
}

// Called by both Reject paths so the quote shows it was rejected.
export async function onQuoteRejected(row: ActionRow | null) {
  if (!row || row.agent_key !== 'quotation') return
  const [q] = await quoteBy(x => x.eq('id', Number(row.payload?.quote_id)))
  if (q && Number(q.meta.revision) === Number(row.payload?.revision) && q.status === 'pending approval') {
    await patchQuote(q, { status: 'rejected' })
  }
}

export function quotePdfFor(q: Rec): Buffer {
  return buildQuotePdf({
    quote_no: q.meta.quote_no, date: (q.meta.approved_at || new Date().toISOString()).slice(0, 10), customer: q.meta.customer,
    phone: q.meta.phone, address: q.meta.address, visit_date: q.meta.visit_date, lines: q.meta.lines || [],
    total: Number(q.amount), remark: q.meta.remark, revision: Number(q.meta.revision),
  })
}

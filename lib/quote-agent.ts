import 'server-only'
import { supabase } from './supabase'
import { logRun } from './runs'
import { sendMessage, editMessageReplyMarkup, answerCallbackQuery } from './telegram'
import { sendDocument, sendTracked } from './telegram-doc'
import { runAutopilot, propose, attachNotify, claim, type ActionRow } from './actions'
import { parseVisit, parseLines, totalOf, linesHtml, linesToText, money, HOW_TO_REPLY, type QuoteLine } from './quote-parse'
import { buildQuotePdf } from './quote-pdf'

// ============================================================
// Homicare Quotation agent
//  • Site visit booked on homicare.sb calendar → quote record "scheduled" (silent).
//  • 8am the day AFTER the visit → Telegram: [▶️ Do now] [⏰ Remind me tomorrow].
//    Repeats every 8am until someone taps Do now.
//  • Do now → message with owner name, phone, site address; sales REPLIES with items.
//  • Reply → DRAFT quotation PDF with [✅ Approve] [✏️ Modify] (also in the app).
//  • Approve → final PDF. Modify → items sent back to edit and reply again.
//  The robot never messages customers. For now everything goes to OWNER_CHAT_ID.
// ============================================================

export const QUOTE_SOURCE = 'agent:quotation'
const owner = () => (process.env.OWNER_CHAT_ID || '').trim()
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' })
const tomorrow = () => new Date(Date.parse(today() + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10)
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
const addMsg = (q: Rec, id: number | null) => (id ? { tg_msgs: [...(q.meta.tg_msgs || []), id] } : {})

function visitDetails(v: Rec) {
  const d = parseVisit(v.title, v.notes ?? '', String(v.meta?.location ?? ''))
  return { customer: d.name, phone: d.phone, address: d.address, visit_date: v.due_date, visit_time: v.meta?.time ?? '' }
}

const header = (q: Rec) =>
  `<b>${esc(q.meta.quote_no)}</b>\n` +
  `👤 Owner: <b>${esc(q.meta.customer)}</b>\n📞 Phone: ${esc(q.meta.phone || '—')}\n📍 Site: ${esc(q.meta.address || '—')}\n` +
  `📅 Site visit: ${esc(q.meta.visit_date || '')}${q.meta.visit_time ? ` ${esc(q.meta.visit_time)}` : ''}`

function docOf(q: Rec, draft: boolean) {
  return buildQuotePdf({
    quote_no: q.meta.quote_no, date: (q.meta.approved_at || new Date().toISOString()).slice(0, 10),
    customer: q.meta.customer, phone: q.meta.phone, address: q.meta.address, visit_date: q.meta.visit_date,
    scope: q.meta.scope, lines: (q.meta.lines || []) as QuoteLine[], total: Number(q.amount), remark: q.meta.remark,
    revision: Number(q.meta.revision), draft,
  })
}
const fileName = (q: Rec, draft: boolean) => `${draft ? 'DRAFT ' : ''}${q.meta.quote_no} ${q.meta.customer}.pdf`.replace(/[\\/:*?"<>|]/g, '')

// ---- 🟢 executor: create the quote record for a booked visit (runAutopilot = once only) ----
export async function createDraftQuote(p: any): Promise<any> {
  const base = `HQ${String(p.visit_date || today()).replace(/-/g, '').slice(2)}`
  const meta = { source: QUOTE_SOURCE, visit_key: p.visit_key, customer: p.customer, phone: p.phone, address: p.address,
    visit_date: p.visit_date, visit_time: p.visit_time, lines: [], revision: 0, tg_msgs: [] as number[] }
  const { data, error } = await supabase.from('records').insert({
    category: 'quote', company: 'homicare', status: 'scheduled', amount: 0, title: `${base} · ${p.customer}`,
    due_date: p.visit_date ?? null, notes: null, created_at: new Date().toISOString(), meta,
  }).select('id')
  if (error) throw new Error(`quote insert: ${error.message}`)
  const id = data![0].id as number
  const quote_no = `${base}-${id}`
  await supabase.from('records').update({ title: `${quote_no} · ${p.customer}`, meta: { ...meta, quote_no } }).eq('id', id)
  return { kind: 'quote_draft', record_id: id, quote_no, title: `${quote_no} · ${p.customer}` }
}

// ---- After every calendar sync: keep one quote per visit, silently ----
export async function runQuoteAgent(): Promise<{ created: number; updated: number; cancelled: number; reminded: number }> {
  const out = { created: 0, updated: 0, cancelled: 0, reminded: 0 }
  const { data, error } = await supabase.from('records').select('id,title,status,amount,due_date,notes,meta')
    .eq('category', 'lead').eq('meta->>source', 'calendar:homicare')
  if (error) throw new Error(error.message)
  const visits = (data ?? []) as Rec[]
  const quotes = await quoteBy(q => q.eq('meta->>source', QUOTE_SOURCE))
  const byVisit = new Map(quotes.map(q => [q.meta?.visit_key as string, q]))
  const now = today()

  for (const v of visits) {
    const key = v.meta?.sync_key as string
    const d = visitDetails(v)
    const q = byVisit.get(key)
    if (!q) {
      if (await runAutopilot('quote-draft', { idempotencyKey: `quote-draft:${key}`, visit_key: key, ...d })) out.created++
      continue
    }
    if (['scheduled', 'awaiting details'].includes(q.status)) {
      const changed = (['customer', 'phone', 'address', 'visit_date', 'visit_time'] as const).some(k => (q.meta[k] ?? '') !== (d[k] ?? ''))
      if (changed) { await patchQuote(q, { due_date: d.visit_date, title: `${q.meta.quote_no} · ${d.customer}` }, d); out.updated++ }
    }
  }
  // A future visit removed from the calendar → cancel (never delete). Past visits leave
  // the 60-day calendar window normally, so those are kept.
  const live = new Set(visits.map(v => v.meta?.sync_key))
  for (const q of quotes) {
    if (q.status !== 'scheduled' || live.has(q.meta.visit_key) || (q.meta.visit_date || '') < now) continue
    await patchQuote(q, { status: 'cancelled' }, { cancelled_at: new Date().toISOString() })
    out.cancelled++
  }
  if (out.created || out.updated || out.cancelled) await logRun('quotation', 'ok', out)
  return out
}

// ---- 8am: the day after the visit, ask "Do now / Remind me tomorrow" ----
export async function runQuoteMorning(): Promise<{ nudged: number }> {
  const chat = owner()
  if (!chat) return { nudged: 0 }
  const now = today()
  const due = (await quoteBy(q => q.eq('meta->>source', QUOTE_SOURCE).in('status', ['scheduled', 'awaiting details'])))
    .filter(q => q.meta.visit_date && q.meta.visit_date < now && q.meta.nudged_on !== now)
    .sort((a, b) => String(a.meta.visit_date).localeCompare(String(b.meta.visit_date)))
  let nudged = 0
  for (const q of due) {
    if (q.meta.nudge_msg) await editMessageReplyMarkup(chat, q.meta.nudge_msg) // old buttons off
    const days = Math.round((Date.parse(now) - Date.parse(q.meta.visit_date)) / 86400000)
    const msg = await sendTracked(chat,
      `🧾 <b>Quotation to prepare</b> — site visit ${days === 1 ? 'yesterday' : `${days} days ago`}\n\n${header(q)}`,
      { keyboard: [[{ text: '▶️ Do now', callback_data: `qdo:${q.id}` }, { text: '⏰ Remind me tomorrow', callback_data: `qsnz:${q.id}` }]] })
    await patchQuote(q, {}, { nudged_on: now, nudge_msg: msg })
    nudged++
  }
  if (nudged) await logRun('quotation', 'ok', { nudged })
  return { nudged }
}

// Ask sales for the items (force-reply so the phone opens the reply box).
async function askForDetails(q: Rec, chat: number | string, intro: string, prefill?: string) {
  const msg = await sendTracked(chat,
    `${intro}\n\n${header(q)}\n\n${HOW_TO_REPLY}` + (prefill ? `\n\n<b>Current items</b> (copy, edit, send back):\n<code>${esc(prefill)}</code>` : ''),
    { forceReply: true })
  await patchQuote(q, { status: 'awaiting details' }, addMsg(q, msg))
}

// ---- Button taps: qdo (Do now), qsnz (Remind me tomorrow), qmod (Modify) ----
export async function handleQuoteButton(cb: any): Promise<boolean> {
  const [verb, idStr] = String(cb.data || '').split(':')
  if (!['qdo', 'qsnz', 'qmod'].includes(verb)) return false
  const chat = cb.message?.chat?.id
  const mid = cb.message?.message_id
  const [q] = await quoteBy(x => x.eq('id', Number(idStr)))
  if (!q) { await answerCallbackQuery(cb.id, 'Quotation not found.'); return true }

  if (verb === 'qsnz') {
    await answerCallbackQuery(cb.id, 'OK — tomorrow 8am ⏰')
    if (chat && mid) await editMessageReplyMarkup(chat, mid)
    await patchQuote(q, {}, { snoozed_to: tomorrow() })
    if (chat) await sendMessage(chat, `⏰ OK, I'll remind you again tomorrow 8am about <b>${esc(q.meta.quote_no)}</b> (${esc(q.meta.customer)}).`)
    return true
  }

  if (verb === 'qdo') {
    if (['approved', 'cancelled', 'pending approval'].includes(q.status)) {
      await answerCallbackQuery(cb.id, `Already ${q.status}.`)
      if (chat && mid) await editMessageReplyMarkup(chat, mid)
      return true
    }
    await answerCallbackQuery(cb.id, 'Reply with the quotation details 👇')
    if (chat && mid) await editMessageReplyMarkup(chat, mid)
    await askForDetails(q, chat, '📋 <b>Quotation details needed</b>')
    return true
  }

  // qmod — Modify the draft: cancel the waiting approval, send the items back to edit.
  if (q.status !== 'pending approval') {
    await answerCallbackQuery(cb.id, `It's ${q.status} — can't modify.`)
    if (chat && mid) await editMessageReplyMarkup(chat, mid)
    return true
  }
  if (q.meta.action_id) {
    const old = await claim(Number(q.meta.action_id), cb.from?.id ?? null, 'rejected')
    if (old?.notify_chat_id && old.notify_message_id) await editMessageReplyMarkup(old.notify_chat_id, old.notify_message_id)
  }
  if (chat && mid) await editMessageReplyMarkup(chat, mid)
  await answerCallbackQuery(cb.id, 'Edit the items and reply 👇')
  await askForDetails(q, chat, '✏️ <b>Modify quotation</b>', linesToText(q.meta.lines || [], q.meta.scope, q.meta.remark))
  return true
}

// ---- A reply with items → DRAFT PDF with Approve / Modify ----
export async function handleQuoteReply(msg: any): Promise<boolean> {
  const replyTo = msg?.reply_to_message?.message_id
  if (!replyTo) return false
  const [q] = await quoteBy(x => x.contains('meta', { tg_msgs: [replyTo] }))
  if (!q) return false
  const chatId = msg.chat.id

  if (['approved', 'cancelled'].includes(q.status)) {
    await sendMessage(chatId, `${esc(q.meta.quote_no)} is already <b>${q.status}</b>.`)
    return true
  }
  const { lines, unread, remark, scope } = parseLines(String(msg.text || ''))
  if (!lines.length) {
    await sendMessage(chatId, `🤔 I couldn't read any items. ${HOW_TO_REPLY}`)
    return true
  }
  // A newer draft replaces any older one still waiting.
  if (q.meta.action_id && q.status === 'pending approval') {
    const old = await claim(Number(q.meta.action_id), null, 'rejected')
    if (old?.notify_chat_id && old.notify_message_id) await editMessageReplyMarkup(old.notify_chat_id, old.notify_message_id)
  }
  const total = totalOf(lines)
  const revision = Number(q.meta.revision || 0) + 1
  await patchQuote(q, { status: 'pending approval', amount: total }, {
    lines, revision, remark: remark || q.meta.remark || '', scope: scope.length ? scope : q.meta.scope || undefined,
  })

  const note = `Quotation ${q.meta.quote_no} · ${q.meta.customer} · ${money(total)} (${lines.length} item${lines.length === 1 ? '' : 's'})${revision > 1 ? ` · rev ${revision}` : ''}`
  const row = await propose({
    // Keyed on the Telegram message: a retry of the same reply is ignored, every new reply gets its own draft.
    agentKey: 'quotation', idempotencyKey: `quote:${q.id}:m${msg.message_id ?? Date.now()}`,
    payload: { quote_id: q.id, revision, quote_no: q.meta.quote_no, customer: q.meta.customer, total, note },
    expiresInH: 24 * 14,
  })
  if (!row) {
    await sendMessage(chatId, `⚠️ ${esc(q.meta.quote_no)}: this reply was already handled. Send the items again as a new reply if you changed something.`)
    return true
  }
  const caption =
    `📝 <b>DRAFT quotation</b>${revision > 1 ? ` (revision ${revision})` : ''} — ${esc(q.meta.customer)}\n` +
    `${linesHtml(lines)}\n<b>Sub total ${money(total)}</b> · 50% deposit ${money(Math.round(total * 50) / 100)}` +
    (unread.length ? `\n⚠️ Skipped: ${unread.map(esc).join(' | ')}` : '')
  const sent = await sendDocument(chatId, docOf(q, true), fileName(q, true), caption.slice(0, 1000), [[
    { text: '✅ Approve', callback_data: `apr:${row.id}` },
    { text: '✏️ Modify', callback_data: `qmod:${q.id}` },
  ]])
  if (sent) await attachNotify(row.id, chatId, sent)
  await patchQuote(q, {}, { action_id: row.id, ...addMsg(q, sent) })
  return true
}

// ---- ✅ executor: approved → final PDF to Telegram ----
export async function approveQuote(p: any): Promise<any> {
  const [q] = await quoteBy(x => x.eq('id', Number(p.quote_id)))
  if (!q) throw new Error('quotation not found')
  if (Number(q.meta.revision) !== Number(p.revision)) throw new Error(`a newer revision (${q.meta.revision}) exists — approve that one`)
  await patchQuote(q, { status: 'approved' }, { approved_at: new Date().toISOString() })
  const chat = owner()
  const sent = chat
    ? await sendDocument(chat, docOf(q, false), fileName(q, false),
        `✅ <b>Approved</b> · ${esc(q.meta.quote_no)} · ${esc(q.meta.customer)} · ${money(Number(q.amount))}\nForward this PDF to the customer on WhatsApp${q.meta.phone ? ` (${esc(q.meta.phone)})` : ''}.`)
    : null
  await patchQuote(q, {}, { pdf_sent: !!sent })
  return { kind: 'quote', quote_no: q.meta.quote_no, customer: q.meta.customer, total: Number(q.amount), pdf_sent: !!sent }
}

// Called by both Reject paths (app Approvals tab / old Telegram buttons).
export async function onQuoteRejected(row: ActionRow | null) {
  if (!row || row.agent_key !== 'quotation') return
  const [q] = await quoteBy(x => x.eq('id', Number(row.payload?.quote_id)))
  if (q && Number(q.meta.revision) === Number(row.payload?.revision) && q.status === 'pending approval') {
    await patchQuote(q, { status: 'rejected' })
  }
}

export function quotePdfFor(q: Rec): Buffer {
  return docOf(q, q.status !== 'approved')
}

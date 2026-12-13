// Send a file (e.g. a quotation PDF) to a Telegram chat. Returns the message id, or null.
export async function sendDocument(chatId: string | number, bytes: Buffer, filename: string, caption = '', keyboard?: { text: string; callback_data: string }[][]): Promise<number | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (!token) { console.warn('[CFO] TELEGRAM_BOT_TOKEN not set — skipping sendDocument.'); return null }
  const form = new FormData()
  form.append('chat_id', String(chatId))
  if (caption) { form.append('caption', caption); form.append('parse_mode', 'HTML') }
  if (keyboard) form.append('reply_markup', JSON.stringify({ inline_keyboard: keyboard }))
  form.append('document', new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), filename)
  const res = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: 'POST', body: form })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.ok) { console.error('[CFO] sendDocument failed:', body.description || res.status); return null }
  return body.result?.message_id ?? null
}

// sendMessage that RETURNS the message id (so a reply to it can be matched later).
// force_reply pops the reply box open on the phone, so sales just types and sends.
export async function sendTracked(chatId: string | number, text: string, opts: { keyboard?: { text: string; callback_data: string }[][]; forceReply?: boolean } = {}): Promise<number | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (!token) return null
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true,
      ...(opts.keyboard ? { reply_markup: { inline_keyboard: opts.keyboard } } : opts.forceReply ? { reply_markup: { force_reply: true, input_field_placeholder: 'Items: Hall 450 sqft @ 8.5 …' } } : {}),
    }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.ok) { console.error('[CFO] sendTracked failed:', body.description || res.status); return null }
  return body.result?.message_id ?? null
}

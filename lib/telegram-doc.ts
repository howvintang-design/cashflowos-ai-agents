// Send a file (e.g. a quotation PDF) to a Telegram chat. Returns the message id, or null.
export async function sendDocument(chatId: string | number, bytes: Buffer, filename: string, caption = ''): Promise<number | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (!token) { console.warn('[CFO] TELEGRAM_BOT_TOKEN not set — skipping sendDocument.'); return null }
  const form = new FormData()
  form.append('chat_id', String(chatId))
  if (caption) { form.append('caption', caption); form.append('parse_mode', 'HTML') }
  form.append('document', new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), filename)
  const res = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: 'POST', body: form })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.ok) { console.error('[CFO] sendDocument failed:', body.description || res.status); return null }
  return body.result?.message_id ?? null
}

// sendMessage that RETURNS the message id (so a reply to it can be matched later).
export async function sendTracked(chatId: string | number, text: string): Promise<number | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (!token) return null
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.ok) { console.error('[CFO] sendTracked failed:', body.description || res.status); return null }
  return body.result?.message_id ?? null
}

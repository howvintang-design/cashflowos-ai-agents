import { getCurrentUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { supabase } from '@/lib/supabase'
import { quotePdfFor } from '@/lib/quote-agent'

// Open a quotation as PDF from the app (logged-in staff with the Approvals tab).
export const dynamic = 'force-dynamic'

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user || !can(user, 'approvals', 'view')) return new Response('forbidden', { status: 403 })
  const { id } = await ctx.params
  const { data } = await supabase.from('records').select('id,title,status,amount,due_date,notes,meta').eq('category', 'quote').eq('id', Number(id))
  const q = data?.[0]
  if (!q) return new Response('not found', { status: 404 })
  const pdf = quotePdfFor(q as any)
  const name = `${q.meta.quote_no} ${q.meta.customer}.pdf`.replace(/[\\/:*?"<>|]/g, '')
  return new Response(new Uint8Array(pdf), {
    headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${name}"`, 'cache-control': 'no-store' },
  })
}

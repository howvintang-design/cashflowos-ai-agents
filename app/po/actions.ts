'use server'

// 🔒 "No PO needed" on an upcoming project, and undo. Needs EDIT on the Tasks tab.
// Saved as its own row (category 'po_skip'): the job rows belong to the sheet sync,
// which would overwrite anything stored on them. Matching rule: lib/po.ts.
import { revalidatePath } from 'next/cache'
import { supabase } from '@/lib/supabase'
import { getCurrentUser } from '@/lib/auth'
import { can, companiesOf } from '@/lib/permissions'
import { getRecords } from '@/lib/records'
import { PO_SKIP, skipFor } from '@/lib/po'

export async function setPoNeededAction(jobId: number, needed: boolean): Promise<{ ok: boolean; error?: string }> {
  const u = await getCurrentUser()
  if (!u || u.must_change_password) return { ok: false, error: 'Please log in again.' }
  if (!can(u, 'tasks', 'edit') || !(companiesOf(u) as string[]).includes('homicare')) return { ok: false, error: 'You need Edit access to Tasks for this.' }

  const rows = await getRecords()
  const job = rows.find(r => r.id === Number(jobId) && r.category === 'task' && r.meta?.source === 'sheet:timeline')
  if (!job) return { ok: false, error: 'That project has changed. Refresh the page and try again.' }
  const skips = rows.filter(r => r.category === PO_SKIP && skipFor(r, job))

  if (needed && skips.length) {
    const { error } = await supabase.from('records').delete().in('id', skips.map(r => r.id)).eq('category', PO_SKIP)
    if (error) return { ok: false, error: 'Could not save. Try again.' }
  } else if (!needed && !skips.length) {
    const { error } = await supabase.from('records').insert({
      category: PO_SKIP, title: job.title, status: 'not needed', amount: 0, due_date: null, notes: null, company: 'homicare',
      meta: { source: 'app:po', start: job.meta.start, created_by: u.username },
    })
    if (error) return { ok: false, error: 'Could not save. Try again.' }
  }
  revalidatePath('/', 'layout')
  return { ok: true }
}

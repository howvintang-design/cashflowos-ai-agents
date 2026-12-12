'use server'
import { revalidatePath } from 'next/cache'
import { requireOwner } from '@/lib/auth'
import { syncSheets, type SyncReport } from '@/lib/sheet-sync'

// "Sync now" button. Owner only — it rewrites every sheet-synced record.
export async function syncNowAction(): Promise<SyncReport> {
  await requireOwner()
  const report = await syncSheets('button')
  revalidatePath('/', 'layout')
  return report
}

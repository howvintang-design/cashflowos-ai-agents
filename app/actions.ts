'use server'

// Small app-wide server actions: log out, and the company switcher.
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { SESSION_COOKIE } from '@/lib/session-token'
import { COMPANY_COOKIE, getCurrentUser } from '@/lib/auth'
import { companiesOf } from '@/lib/permissions'

export async function logoutAction() {
  const jar = await cookies()
  jar.delete(SESSION_COOKIE)
  redirect('/login')
}

export async function setCompanyAction(form: FormData) {
  const u = await getCurrentUser()
  if (!u) redirect('/login')
  const v = String(form.get('company') ?? 'all')
  const ok = v === 'all' || (companiesOf(u) as string[]).includes(v)
  const jar = await cookies()
  jar.set(COMPANY_COOKIE, ok ? v : 'all', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 365 * 86_400 })
  revalidatePath('/', 'layout')
}

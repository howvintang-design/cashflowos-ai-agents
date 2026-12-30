import './globals.css'
import type { Metadata, Viewport } from 'next'
import Link from 'next/link'
import Nav from './_components/Nav'
import BottomNav from './_components/BottomNav'
import ConnStatus from './_components/ConnStatus'
import Avatar from './_components/Avatar'
import { getPendingCount } from '@/lib/records'
import { getCurrentUser, photoUrls } from '@/lib/auth'
import { can, companiesOf, COMPANIES, TAB_LIST } from '@/lib/permissions'
import { supabase } from '@/lib/supabase'
import { logoutAction } from './actions'
import Icon from './_components/Icon'
import Backdrop from './_components/Backdrop'
import SkySwitch from './_components/SkySwitch'
import { cookies } from 'next/headers'
import { asSky, mytHour, skyAt, SKY_COOKIE } from '@/lib/sky'


export const metadata: Metadata = {
  title: 'HOMICARE',
  description: 'Your Money Robot — one AI HQ for the whole business.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'HOMICARE', statusBarStyle: 'default' },
}

// theme-color drives the phone status-bar tint when installed to the home screen.
export const viewport: Viewport = {
  themeColor: '#1B1C20',
  width: 'device-width',
  initialScale: 1,
}

async function signupCount(): Promise<number> {
  const { count } = await supabase.from('app_users').select('id', { count: 'exact', head: true }).eq('status', 'pending')
  return count ?? 0
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()
  // Light for the time of day in Malaysia, unless this person picked one.
  const sky = asSky((await cookies()).get(SKY_COOKIE)?.value) ?? skyAt(mytHour())

  // Not logged in (the login page): no sidebar, no bottom bar.
  if (!user) {
    return (
      <html lang="en" data-sky={sky} suppressHydrationWarning>
        <body><Backdrop />{children}</body>
      </html>
    )
  }

  const allowed = TAB_LIST.filter(t => can(user, t.key)).map(t => t.href)
  const [pending, signups, photos] = await Promise.all([
    can(user, 'approvals') ? getPendingCount() : Promise.resolve(0),
    user.is_owner ? signupCount() : Promise.resolve(0),
    photoUrls([user.photo_path]),
  ])
  const myCompanies = COMPANIES.filter(c => (companiesOf(user) as string[]).includes(c.key))

  return (
    <html lang="en" data-sky={sky} suppressHydrationWarning>
      <body>
        <Backdrop />
        <div className="app">
          {/* Desktop sidebar — hidden on phones (BottomNav takes over ≤768px). */}
          <aside className="side">
            <div className="brand"><img src="/brand/homicare-logo.png" alt="HOMICARE" className="brand-logo" /></div>
            <Nav pendingCount={pending} allowed={allowed} isOwner={user.is_owner} signupCount={signups} />
          </aside>
          <main className="main">
            <header className="topbar">
              <img src="/brand/homicare-logo.png" alt="HOMICARE" className="topbar-logo" />
              <span className="topbar-co">{myCompanies[0]?.label ?? ''}</span>
              <div className="topbar-right">
                <SkySwitch className="desk" />
                {can(user, 'approvals') ? (
                  <Link href="/approvals" className="topbar-ico" aria-label={`Approvals${pending ? `, ${pending} waiting` : ''}`}>
                    <Icon name="approvals" size={21} />
                    {pending ? <span className="dot-badge">{pending}</span> : null}
                  </Link>
                ) : null}
                <Link href="/account" className="me-link">
                  <span className="me-name">{user.display_name}<small>{user.is_owner ? 'Owner' : 'Staff'}</small></span>
                  <span className="me-av">
                    <Avatar name={user.display_name} url={user.photo_path ? photos[user.photo_path] : undefined} size={38} />
                    <i className="online" />
                  </span>
                </Link>
                <form action={logoutAction}>
                  <button className="topbar-ico" type="submit" aria-label="Log out" title="Log out"><Icon name="logout" size={20} /></button>
                </form>
              </div>
            </header>
            <ConnStatus />
            {children}
          </main>
        </div>
        {/* Phone bottom bar — hidden on desktop. */}
        <BottomNav allowed={allowed} isOwner={user.is_owner} />
      </body>
    </html>
  )
}

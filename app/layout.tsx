import './globals.css'
import type { Metadata, Viewport } from 'next'
import Link from 'next/link'
import Nav from './_components/Nav'
import BottomNav from './_components/BottomNav'
import ConnStatus from './_components/ConnStatus'
import Avatar from './_components/Avatar'
import CompanySwitch from './_components/CompanySwitch'
import { getPendingCount } from '@/lib/records'
import { getCurrentUser, photoUrls, selectedCompany } from '@/lib/auth'
import { can, companiesOf, COMPANIES, TAB_LIST } from '@/lib/permissions'
import { supabase } from '@/lib/supabase'
import { logoutAction } from './actions'

export const metadata: Metadata = {
  title: 'HOMICARE',
  description: 'Your Money Robot — one AI HQ for the whole business.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'HOMICARE', statusBarStyle: 'default' },
}

// theme-color drives the phone status-bar tint when installed to the home screen.
export const viewport: Viewport = {
  themeColor: '#FAF7F2',
  width: 'device-width',
  initialScale: 1,
}

async function signupCount(): Promise<number> {
  const { count } = await supabase.from('app_users').select('id', { count: 'exact', head: true }).eq('status', 'pending')
  return count ?? 0
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()

  // Not logged in (the login page): no sidebar, no bottom bar.
  if (!user) {
    return (
      <html lang="en">
        <body>{children}</body>
      </html>
    )
  }

  const allowed = TAB_LIST.filter(t => can(user, t.key)).map(t => t.href)
  const [pending, signups, photos, pick] = await Promise.all([
    can(user, 'approvals') ? getPendingCount() : Promise.resolve(0),
    user.is_owner ? signupCount() : Promise.resolve(0),
    photoUrls([user.photo_path]),
    selectedCompany(user),
  ])
  const myCompanies = COMPANIES.filter(c => (companiesOf(user) as string[]).includes(c.key))

  return (
    <html lang="en">
      <body>
        <div className="app">
          {/* Desktop sidebar — hidden on phones (BottomNav takes over ≤768px). */}
          <aside className="side">
            <div className="brand"><img src="/brand/homicare-logo.png" alt="HOMICARE" className="brand-logo" /></div>
            {myCompanies.length > 1 ? <CompanySwitch value={pick} companies={[...myCompanies]} /> : null}
            <Nav pendingCount={pending} allowed={allowed} isOwner={user.is_owner} signupCount={signups} />
            <div className="me">
              <Link href="/account" className="me-link">
                <Avatar name={user.display_name} url={user.photo_path ? photos[user.photo_path] : undefined} size={30} />
                <span className="me-name">{user.display_name}<small>My account</small></span>
              </Link>
              <form action={logoutAction}><button className="linkbtn faint" type="submit">Log out</button></form>
            </div>
          </aside>
          <main className="main">
            {myCompanies.length > 1 ? <div className="mobile-only"><CompanySwitch value={pick} companies={[...myCompanies]} /></div> : null}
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

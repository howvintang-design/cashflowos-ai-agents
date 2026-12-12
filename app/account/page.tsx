import { redirect } from 'next/navigation'
import { getCurrentUser, photoUrls } from '@/lib/auth'
import { COMPANIES, TAB_LIST, levelOf, companiesOf } from '@/lib/permissions'
import Avatar from '@/app/_components/Avatar'
import AccountForms from './AccountForms'

export const dynamic = 'force-dynamic'

export default async function Account({ searchParams }: { searchParams: Promise<{ force?: string }> }) {
  const u = await getCurrentUser()
  if (!u) redirect('/login')
  const { force } = await searchParams
  const photos = await photoUrls([u.photo_path])
  const mine = companiesOf(u) as string[]

  return (
    <>
      <h1 className="ph">My account</h1>
      <p className="cap">Your photo, your password, and what you can see.</p>

      {u.must_change_password || force ? (
        <div className="banner warn">🔑 Your password was reset. Choose your own new password below before you carry on.</div>
      ) : null}

      <div className="agent-card acct-head">
        <Avatar name={u.display_name} url={u.photo_path ? photos[u.photo_path] : undefined} size={64} />
        <div>
          <p className="ac-name" style={{ margin: 0 }}>{u.display_name}{u.is_owner ? <span className="pill approved">Owner</span> : null}</p>
          <p className="ac-role">@{u.username} · {COMPANIES.filter(c => mine.includes(c.key)).map(c => c.label).join(' + ') || 'No company yet'}</p>
        </div>
      </div>

      <AccountForms mustChange={u.must_change_password} />

      {!u.is_owner ? (
        <>
          <p className="rowlabel" style={{ marginTop: 24 }}>What you can open</p>
          <div className="chips">
            {TAB_LIST.map(t => {
              const l = levelOf(u, t.key)
              return l === 'none' ? null : <span key={t.key} className={`chip ${l}`}>{t.label} · {l === 'edit' ? 'can edit' : 'view only'}</span>
            })}
          </div>
        </>
      ) : null}
    </>
  )
}

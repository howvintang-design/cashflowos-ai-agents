import { requireOwner, photoUrls, type DbUser } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import UserCard, { type CardUser } from './UserCard'

export const dynamic = 'force-dynamic'

// 🛡️ Admin · Users — owner only. Card grid of everyone who can log in.
export default async function Admin() {
  await requireOwner()
  const { data } = await supabase.from('app_users').select('*').order('created_at', { ascending: true })
  const users = (data ?? []) as DbUser[]
  const photos = await photoUrls(users.map(u => u.photo_path))

  const card = (u: DbUser): CardUser => ({
    id: u.id, username: u.username, display_name: u.display_name, status: u.status, is_owner: u.is_owner,
    perms: u.perms ?? {}, companies: u.companies ?? [], must_change_password: u.must_change_password,
    photo: u.photo_path ? photos[u.photo_path] : undefined,
    last_login_at: u.last_login_at, created_at: u.created_at,
  })

  const pending = users.filter(u => u.status === 'pending')
  const active = users.filter(u => u.status === 'active')
  const disabled = users.filter(u => u.status === 'disabled')

  return (
    <>
      <h1 className="ph">Admin · Users 🛡️</h1>
      <p className="cap">
        Staff sign up on the login page (&quot;Request an account&quot;). Approve them here and tick what they can open.
      </p>

      {pending.length ? (
        <>
          <p className="rowlabel">Waiting for approval ({pending.length})</p>
          <div className="ugrid">{pending.map(u => <UserCard key={u.id} user={card(u)} />)}</div>
        </>
      ) : null}

      <p className="rowlabel" style={{ marginTop: pending.length ? 24 : 0 }}>Active ({active.length})</p>
      <div className="ugrid">{active.map(u => <UserCard key={u.id} user={card(u)} />)}</div>

      {disabled.length ? (
        <>
          <p className="rowlabel" style={{ marginTop: 24 }}>Disabled ({disabled.length})</p>
          <div className="ugrid">{disabled.map(u => <UserCard key={u.id} user={card(u)} />)}</div>
        </>
      ) : null}
    </>
  )
}

'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import MoreSheet, { type MoreTab } from './MoreSheet'
import Icon, { TAB_ICON } from './Icon'

// 👉 The phone bottom bar (shown ≤768px). Four thumb-size primary tabs + a
//    "More" button that opens the slide-up sheet with everything else, so all
//    sections stay reachable on a phone. Keep this in sync with Nav.tsx.
const PRIMARY = [
  { href: '/', label: 'Dashboard', ico: '🏠' },
  { href: '/payment', label: 'Payment', ico: '💰' },
  { href: '/tasks', label: 'Tasks', ico: '✅' },
  { href: '/approvals', label: 'Approvals', ico: '🙋' },
]

// Everything not on the bottom bar lives in the More sheet.
const MORE: MoreTab[] = [
  { href: '/calendar', label: 'Calendar', ico: '📅' },
  { href: '/machineries', label: 'Machineries', ico: '🛠️' },
  { href: '/material', label: 'Material', ico: '🪣' },
  { href: '/content', label: 'Content', ico: '📣' },
  { href: '/employees', label: 'AI Employees', ico: '🤖' },
  { href: '/vault', label: 'Vault', ico: '🗄️' },
]

export default function BottomNav({ allowed, isOwner }: { allowed?: string[]; isOwner?: boolean }) {
  const path = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)
  const ok = (href: string) => !allowed || allowed.includes(href)
  const primary = PRIMARY.filter(t => ok(t.href))
  const more: MoreTab[] = [...MORE.filter(t => ok(t.href)), { href: '/account', label: 'My account', ico: '👤' }]
  if (isOwner) more.push({ href: '/admin', label: 'Admin · Users', ico: '🛡️' })
  const moreActive = more.some(t => t.href === path)
  return (
    <>
      <nav className="bottomnav">
        {primary.map(t => (
          <Link
            key={t.href}
            href={t.href}
            className={path === t.href ? 'active' : ''}
            onClick={() => setMoreOpen(false)}
          >
            <span className="ico" aria-hidden="true"><Icon name={TAB_ICON[t.href]} size={22} /></span>
            {t.label}
          </Link>
        ))}
        <button
          type="button"
          className={`bn-more${moreActive ? ' active' : ''}`}
          onClick={() => setMoreOpen(v => !v)}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
        >
          <span className="ico" aria-hidden="true"><Icon name="more" size={22} /></span>
          More
        </button>
      </nav>
      <MoreSheet tabs={more} open={moreOpen} onClose={() => setMoreOpen(false)} />
    </>
  )
}

'use client'
import { useTransition } from 'react'
import { setCompanyAction } from '@/app/actions'

// "Show: All · Homicare · CMP" — filters every tab to one company.
export default function CompanySwitch({ value, companies }: { value: string; companies: { key: string; label: string }[] }) {
  const [busy, start] = useTransition()
  const opts = [{ key: 'all', label: 'All' }, ...companies]
  const pickIt = (k: string) => start(async () => {
    const f = new FormData(); f.set('company', k)
    await setCompanyAction(f)
  })
  return (
    <div className="coswitch" role="group" aria-label="Company">
      {opts.map(o => (
        <button key={o.key} type="button" disabled={busy}
          className={value === o.key ? 'on' : ''} onClick={() => pickIt(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

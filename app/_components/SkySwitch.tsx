'use client'
import { useEffect, useState } from 'react'
import Icon from './Icon'
import { asSky, mytHour, skyAt, SKIES, SKY_COOKIE, SKY_LABEL, type Sky } from '@/lib/sky'

// Pick the background: Auto (follows the time) or one of the four skies.
// Remembered on this phone / computer only.
export default function SkySwitch({ className = '' }: { className?: string }) {
  const [pick, setPick] = useState<Sky | null>(null)
  useEffect(() => { setPick(asSky(document.cookie.match(new RegExp(`(?:^|; )${SKY_COOKIE}=([a-z]+)`))?.[1])) }, [])

  function choose(s: Sky | null) {
    setPick(s)
    document.cookie = `${SKY_COOKIE}=${s ?? ''}; path=/; samesite=lax; max-age=${s ? 31536000 : 0}`
    document.documentElement.dataset.sky = s ?? skyAt(mytHour())
  }

  return (
    <div className={`skysw ${className}`} role="group" aria-label="Background">
      <button type="button" className={pick === null ? 'on' : ''} aria-pressed={pick === null} title="Follow the time of day" onClick={() => choose(null)}>Auto</button>
      {SKIES.map(s => (
        <button type="button" key={s} className={pick === s ? 'on' : ''} aria-pressed={pick === s} aria-label={SKY_LABEL[s]} title={SKY_LABEL[s]} onClick={() => choose(s)}>
          <Icon name={s} size={17} />
        </button>
      ))}
    </div>
  )
}

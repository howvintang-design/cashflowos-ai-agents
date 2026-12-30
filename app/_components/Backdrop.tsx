'use client'
import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { asSky, mytHour, skyAt, SKY_COOKIE } from '@/lib/sky'
import type { World } from './world'

// The moving background on every page (the 3D world itself is in world.ts).
// Only decoration: it never takes a tap. If a phone can't show 3D, the plain
// colour from globals.css stays. "Reduce motion" gets a still picture.
export default function Backdrop() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const world = useRef<World | null>(null)
  const path = usePathname()
  const pathNow = useRef(path)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const html = document.documentElement
    let gone = false
    // Keep up with the time of day while the page stays open.
    const tick = () => {
      const picked = asSky(document.cookie.match(new RegExp(`(?:^|; )${SKY_COOKIE}=([a-z]+)`))?.[1])
      const next = picked ?? skyAt(mytHour())
      if (html.dataset.sky !== next) html.dataset.sky = next
    }
    tick()
    const clock = setInterval(tick, 60000)
    const now = () => asSky(html.dataset.sky) ?? 'day'
    const watch = new MutationObserver(() => world.current?.setSky(now()))
    watch.observe(html, { attributes: true, attributeFilter: ['data-sky'] })

    // The 3D engine loads after the page, so the numbers are never kept waiting.
    import('./world').then(({ createWorld }) => {
      if (gone || !canvas.current) return
      world.current = createWorld(canvas.current, now(), pathNow.current, matchMedia('(prefers-reduced-motion: reduce)').matches)
      setReady(true)
    }).catch(e => console.warn('Background not shown:', e))

    return () => { gone = true; clearInterval(clock); watch.disconnect(); world.current?.dispose(); world.current = null }
  }, [])

  useEffect(() => { pathNow.current = path; world.current?.goTo(path) }, [path])

  return <div className="sky" aria-hidden="true"><canvas ref={canvas} className={ready ? 'on' : ''} /></div>
}

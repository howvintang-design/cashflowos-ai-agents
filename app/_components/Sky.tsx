'use client'
import { useEffect, useState } from 'react'
import Balloon, { type BalloonTone } from './Balloon'
import { asSky, mytHour, skyAt, SKY_COOKIE } from '@/lib/sky'

// The moving background on every page: sky, sun / moon, clouds, balloons, hills and
// houses. Only decoration: it never takes a tap, and stays still for people who
// switched on "reduce motion" on their phone (see globals.css).
const FLEET: { tone: BalloonTone; left: string; top: string; w: number; sway: number; bob: number; delay: number }[] = [
  { tone: 'brand', left: '76%', top: '13%', w: 132, sway: 46, bob: 9, delay: 0 },
  { tone: 'orange', left: '28%', top: '30%', w: 74, sway: 60, bob: 8, delay: -14 },
  { tone: 'cream', left: '50%', top: '6%', w: 48, sway: 70, bob: 7, delay: -30 },
  { tone: 'plum', left: '91%', top: '47%', w: 62, sway: 54, bob: 10, delay: -22 },
  { tone: 'brand', left: '8%', top: '52%', w: 54, sway: 64, bob: 8, delay: -40 },
  { tone: 'orange', left: '45%', top: '44%', w: 34, sway: 80, bob: 6, delay: -8 },
]
const CLOUDS = [
  { top: '8%', w: 340, s: 150, d: -20 }, { top: '20%', w: 220, s: 190, d: -120 }, { top: '33%', w: 420, s: 230, d: -70 },
  { top: '45%', w: 260, s: 170, d: -150 }, { top: '14%', w: 180, s: 210, d: -180 },
]
const TONES: BalloonTone[] = ['brand', 'orange', 'cream', 'plum']
// Fixed "random" spots, so the server and the browser draw the same thing.
const STARS = Array.from({ length: 60 }, (_, i) => ({ x: (i * 61.8) % 100, y: (i * 37.7) % 58, r: 1 + (i % 3) * 0.6, d: (i % 7) * -0.9 }))
const FLOCK = Array.from({ length: 30 }, (_, i) => ({ x: (i * 38.2) % 98, w: 34 + ((i * 29) % 90), d: ((i * 17) % 14) / 10, t: 2.4 + ((i * 13) % 12) / 10 }))

const Cloud = () => (
  <svg viewBox="0 0 200 80" aria-hidden="true"><path d="M20 76a19 19 0 0 1-2-38 27 27 0 0 1 45-17 37 37 0 0 1 68 4 25 25 0 0 1 39 17 17 17 0 0 1 9 34Z" /></svg>
)

// A row of terrace houses. The windows light up at sunset and at night.
const HOUSES = [440, 512, 584, 656, 900, 972, 1044, 1116]
const WALLS = ['#FFF1DC', '#FBDCC4', '#E6F1EE', '#FFE3A8']

export default function Sky() {
  const [flock, setFlock] = useState(false)

  useEffect(() => {
    // Keep up with the time of day while the page stays open.
    const tick = () => {
      const picked = asSky(document.cookie.match(new RegExp(`(?:^|; )${SKY_COOKIE}=([a-z]+)`))?.[1])
      document.documentElement.dataset.sky = picked ?? skyAt(mytHour())
    }
    tick()
    const clock = setInterval(tick, 60000)
    // Balloons fly up once each time the app is opened.
    let end: ReturnType<typeof setTimeout> | undefined
    let seen = true
    try { seen = !!sessionStorage.getItem('flown'); sessionStorage.setItem('flown', '1') } catch { /* private mode: skip it */ }
    if (!seen && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setFlock(true)
      end = setTimeout(() => setFlock(false), 5200)
    }
    return () => { clearInterval(clock); if (end) clearTimeout(end) }
  }, [])

  return (
    <>
      <div className="sky" aria-hidden="true">
        <i className="sky-l dawn" /><i className="sky-l day" /><i className="sky-l dusk" /><i className="sky-l night" />
        <div className="sky-stars">{STARS.map((s, i) => <i key={i} style={{ left: `${s.x.toFixed(1)}%`, top: `${s.y.toFixed(1)}%`, width: s.r, height: s.r, animationDelay: `${s.d.toFixed(1)}s` }} />)}</div>
        <i className="sky-sun" /><i className="sky-moon" />
        {CLOUDS.map((c, i) => <div key={i} className="sky-cloud" style={{ top: c.top, width: c.w, animationDuration: `${c.s}s`, animationDelay: `${c.d}s` }}><Cloud /></div>)}
        <svg className="sky-land" viewBox="0 0 1600 520" preserveAspectRatio="xMidYMax slice">
          <path className="l1" d="M0 250 130 130l90 74L390 60l150 140 90-70 170 120 120-150 160 130 110-90 190 150 120-80 100 60v320H0Z" />
          <path className="l1s" d="m390 60 60 56-34 14-26-18-30 26-28-18Zm530 40 52 42-30 12-24-14-26 20-20-18ZM130 130l36 30-24 10-16-10-22 12-12-6Z" />
          <path className="l2" d="M0 300c160-70 300-60 460 0s330 60 520-10 420-60 620 20v210H0Z" />
          <path className="l3" d="M0 380c220-70 420-50 640-10s560 20 960-40v190H0Z" />
          <g className="trees">{[60, 96, 140, 300, 340, 1240, 1290, 1330, 1470, 1520].map((x, i) => <ellipse key={x} cx={x} cy={376 - (i % 3) * 6 - (x > 1200 ? 14 : 0)} rx={13 + (i % 3) * 3} ry={24 + (i % 3) * 5} />)}</g>
          <g>
            {HOUSES.map((x, i) => (
              <g key={x} transform={`translate(${x} ${i < 4 ? 352 : 358})`}>
                <path className="wall" d="M2 26h68v44H2Z" fill={WALLS[i % 4]} />
                <path className="roof" d="M-4 28 14 4h44l18 24Z" />
                <path className="win" d="M11 36h13v12H11ZM48 36h13v12H48Z" />
                <path className="door" d="M30 44h12v26H30Z" />
              </g>
            ))}
          </g>
          <path className="l4" d="M0 440c260-50 520-30 820-14s560-10 780-30v124H0Z" />
          <g className="rows">{Array.from({ length: 15 }, (_, i) => <path key={i} d={`M${800 + (i - 7) * 46} 428 L${800 + (i - 7) * 210} 520`} />)}</g>
        </svg>
        {FLEET.map((b, i) => (
          <div key={i} className="sky-fly" style={{ left: b.left, top: b.top, width: b.w, animationDuration: `${b.sway}s`, animationDelay: `${b.delay}s` }}>
            <div className="sky-bob" style={{ animationDuration: `${b.bob}s` }}><Balloon tone={b.tone} /></div>
          </div>
        ))}
      </div>
      {flock ? (
        <div className="flock" aria-hidden="true">
          {FLOCK.map((f, i) => <div key={i} style={{ left: `${f.x.toFixed(1)}%`, width: f.w, animationDuration: `${f.t}s`, animationDelay: `${f.d}s` }}><Balloon tone={TONES[i % 4]} /></div>)}
        </div>
      ) : null}
    </>
  )
}

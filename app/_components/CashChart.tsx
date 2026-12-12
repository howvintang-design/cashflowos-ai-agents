'use client'
import { useState } from 'react'

// Monthly Cash In (up) vs Cash Out (down) on ONE RM scale from a shared zero line.
// Hover a month for exact figures; the table below carries every number too.
export type MonthPoint = { label: string; cashIn: number; cashOut: number }

const IN = '#0E9AA0'
const OUT = '#F29A00'
const fmt = (n: number) => 'RM ' + Math.round(n).toLocaleString('en-MY')
const short = (n: number) => (n >= 1000 ? `${Math.round(n / 100) / 10}K` : `${Math.round(n)}`)

function niceMax(v: number) {
  if (v <= 0) return 1000
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  const m = v / p
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p
}

// A bar with a 4px rounded end away from the baseline, square at the baseline.
function bar(x: number, w: number, y0: number, y1: number) {
  const up = y1 < y0
  const h = Math.abs(y1 - y0)
  if (h < 0.5) return ''
  const r = Math.min(4, h, w / 2)
  if (up) return `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 + r} V${y0} Z`
  return `M${x},${y0} V${y1 - r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 - r} V${y0} Z`
}

export default function CashChart({ data }: { data: MonthPoint[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 560, H = 270, L = 46, R = 8, T = 14, B = 28
  const max = niceMax(Math.max(1, ...data.map(d => Math.max(d.cashIn, d.cashOut))))
  const plotH = H - T - B
  const zero = T + plotH / 2
  const y = (v: number) => zero - (v / max) * (plotH / 2)
  const band = (W - L - R) / data.length
  const bw = Math.min(22, band * 0.4)
  const ticks = [max, max / 2, 0, -max / 2, -max]

  return (
    <div className="chart-box">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cash in and cash out by month" onMouseLeave={() => setHover(null)}>
        {ticks.map(t => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'rgba(47,43,61,.22)' : 'rgba(47,43,61,.07)'} strokeWidth={1} />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#9A98A5">{t === 0 ? '0' : short(Math.abs(t))}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = L + band * i + band / 2
          return (
            <g key={d.label}>
              {hover === i ? <rect x={L + band * i + 2} y={T} width={band - 4} height={plotH} rx={6} fill="rgba(47,43,61,.04)" /> : null}
              <path d={bar(cx - bw / 2, bw, zero - 1, y(d.cashIn))} fill={IN} opacity={hover == null || hover === i ? 1 : 0.45} />
              <path d={bar(cx - bw / 2, bw, zero + 1, y(-d.cashOut))} fill={OUT} opacity={hover == null || hover === i ? 1 : 0.45} />
              <text x={cx} y={H - 8} textAnchor="middle" fontSize="12" fill="#6D6B77">{d.label}</text>
              {/* generous hover target: the whole month column */}
              <rect x={L + band * i} y={T} width={band} height={plotH + B} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
            </g>
          )
        })}
      </svg>
      {hover != null ? (
        <div className="chart-tip" style={{ left: `${((L + band * hover + band / 2) / W) * 100}%`, top: `${(y(data[hover].cashIn) / H) * 100}%` }}>
          <b>{data[hover].label}</b><br />
          In: {fmt(data[hover].cashIn)}<br />
          Out: {fmt(data[hover].cashOut)}<br />
          Net: {fmt(data[hover].cashIn - data[hover].cashOut)}
        </div>
      ) : null}
      <details className="chart-table">
        <summary>Show as table</summary>
        <table>
          <thead><tr><th>Month</th><th>Cash in</th><th>Cash out</th><th>Net</th></tr></thead>
          <tbody>
            {data.map(d => <tr key={d.label}><td>{d.label}</td><td>{fmt(d.cashIn)}</td><td>{fmt(d.cashOut)}</td><td>{fmt(d.cashIn - d.cashOut)}</td></tr>)}
          </tbody>
        </table>
      </details>
    </div>
  )
}

// A single-value progress ring (e.g. "closed rate").
export function Ring({ pct, size = 96 }: { pct: number; size?: number }) {
  const r = (size - 12) / 2
  const c = 2 * Math.PI * r
  const p = Math.max(0, Math.min(100, pct))
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${p}%`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(40,199,111,.16)" strokeWidth={10} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#28C76F" strokeWidth={10} strokeLinecap="round"
        strokeDasharray={`${(p / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize="17" fontWeight="600" fill="#2F2B3D">{p}%</text>
    </svg>
  )
}

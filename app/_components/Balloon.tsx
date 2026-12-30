// One hot air balloon in HOMICARE colours. Drawn as strips, light from the left.
const TONES = {
  brand: ['#0E9AA0', '#FFA904', '#FFF6E3', '#45D9DD'],
  orange: ['#E8662E', '#FFC24D', '#FFF6E3', '#FF8F3D'],
  cream: ['#F3E3C8', '#45D9DD', '#FFFDF7', '#E9D3AE'],
  plum: ['#7A4E9E', '#F27C8D', '#FFE9D2', '#A874C9'],
} as const
export type BalloonTone = keyof typeof TONES

export default function Balloon({ tone = 'brand', className }: { tone?: BalloonTone; className?: string }) {
  const [edge, mid, core, right] = TONES[tone]
  return (
    <svg className={className} viewBox="0 0 100 150" aria-hidden="true">
      <path d="M50 3C22 3 3 24 3 50c0 25 27 42 37 59h20c10-17 37-34 37-59C97 24 78 3 50 3Z" fill={edge} />
      <path d="M50 3c28 0 47 21 47 47 0 25-27 42-37 59H50Z" fill={right} />
      <path d="M50 3C31 6 21 26 21 50c0 24 15 43 23 59h12c8-16 23-35 23-59C79 26 69 6 50 3Z" fill={mid} />
      <path d="M50 3c-8 5-12 24-12 47 0 24 6 43 9 59h6c3-16 9-35 9-59 0-23-4-42-12-47Z" fill={core} />
      <path d="M50 3c28 0 47 21 47 47 0 25-27 42-37 59h-6c22-24 30-44 30-64C84 26 72 10 50 3Z" fill="#1B1440" opacity=".16" />
      <path d="M20 26c5-8 12-13 19-15-8 6-13 14-16 24-3 2-6-3-3-9Z" fill="#fff" opacity=".45" />
      <path d="M41 110 44 130M59 110 56 130M50 110v20" stroke="#5B4636" strokeWidth="1.4" fill="none" />
      <path d="M40 107h20v4H40Z" fill="#5B4636" />
      <path d="M42 129h16l-2 14a3 3 0 0 1-3 2.5h-6a3 3 0 0 1-3-2.5Z" fill="#9A6A3C" />
      <path d="M41 128h18v4H41Z" fill="#6E4925" />
    </svg>
  )
}

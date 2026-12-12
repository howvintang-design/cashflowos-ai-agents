// A round profile photo, or the person's initials on a coloured circle.
const COLORS = ['#45D9DD', '#FFA904', '#D97757', '#4B7A5A', '#5A8CBE', '#9B6BC6']

export default function Avatar({ name, url, size = 40 }: { name: string; url?: string; size?: number }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('') || '?'
  const color = COLORS[[...name].reduce((s, ch) => s + ch.charCodeAt(0), 0) % COLORS.length]
  const style = { width: size, height: size, fontSize: Math.round(size * 0.38) }
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="avatar" src={url} alt={name} style={style} />
  }
  return <span className="avatar" style={{ ...style, background: color }} aria-label={name}>{initials}</span>
}

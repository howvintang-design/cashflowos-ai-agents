// The light in the 3D world behind every page. It follows Malaysia time unless the person
// picked one (cookie "sky"). Plain functions: used on the server and in the browser.
export const SKIES = ['dawn', 'day', 'dusk', 'night'] as const
export type Sky = (typeof SKIES)[number]
export const SKY_COOKIE = 'sky'
export const SKY_LABEL: Record<Sky, string> = { dawn: 'Sunrise', day: 'Day', dusk: 'Sunset', night: 'Night' }

export const asSky = (v: unknown): Sky | null => (SKIES as readonly unknown[]).includes(v) ? (v as Sky) : null

export const mytHour = (now = new Date()) => new Date(now.getTime() + 8 * 3600000).getUTCHours()

export function skyAt(hour: number): Sky {
  if (hour >= 6 && hour < 9) return 'dawn'
  if (hour >= 9 && hour < 17) return 'day'
  if (hour >= 17 && hour < 20) return 'dusk'
  return 'night'
}

export const greeting = (hour: number) =>
  hour >= 5 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 18 ? 'Good afternoon' : 'Good evening'

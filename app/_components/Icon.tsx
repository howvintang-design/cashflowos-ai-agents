// Simple line icons (24×24, stroke = currentColor). Drawn for HOMICARE.
const P: Record<string, React.ReactNode> = {
  home: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h5v-6h4v6h5V9.5" /></>,
  cashin: <><circle cx="12" cy="12" r="9" /><path d="M12 7v10" /><path d="m8 13 4 4 4-4" /></>,
  cashout: <><circle cx="12" cy="12" r="9" /><path d="M12 17V7" /><path d="m8 11 4-4 4 4" /></>,
  leads: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" /></>,
  customers: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" /><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4" /><path d="M18 14.8c2 .7 3.2 2.4 3.5 5.2" /></>,
  content: <><path d="M3 10v4a1 1 0 0 0 1 1h3l6 4V5L7 9H4a1 1 0 0 0-1 1Z" /><path d="M17 8.5a5 5 0 0 1 0 7" /><path d="M19.5 6a8.5 8.5 0 0 1 0 12" /></>,
  tasks: <><rect x="3.5" y="3.5" width="17" height="17" rx="3" /><path d="m8 12 3 3 5-6" /></>,
  approvals: <><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z" /><path d="M10 20a2 2 0 0 0 4 0" /></>,
  bot: <><rect x="4" y="8" width="16" height="12" rx="3" /><path d="M12 4v4" /><circle cx="12" cy="3.5" r="1" /><circle cx="9" cy="14" r="1.2" /><circle cx="15" cy="14" r="1.2" /></>,
  vault: <><rect x="3" y="4" width="18" height="5" rx="1.5" /><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9" /><path d="M10 13h4" /></>,
  shield: <><path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6L12 3Z" /><path d="m9 12 2 2 4-4" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c.8-4.2 4-6.5 8-6.5s7.2 2.3 8 6.5" /></>,
  logout: <><path d="M9 21H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></>,
  trend: <><path d="m3 17 6-6 4 4 8-8" /><path d="M15 7h6v6" /></>,
  wallet: <><path d="M19 7V5a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V6" /><circle cx="16.5" cy="13.5" r="1.2" /></>,
  machine: <><path d="M2.5 16V7h11v9" /><path d="M13.5 10h4l4 3.5V16h-2" /><path d="M9 16h6" /><circle cx="6.5" cy="17" r="2.2" /><circle cx="17.3" cy="17" r="2.2" /></>,
  bucket: <><path d="M4.5 8h15l-1.6 11a2 2 0 0 1-2 1.7H8.1a2 2 0 0 1-2-1.7L4.5 8Z" /><path d="M5 8a7 5 0 0 1 14 0" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  dawn: <><path d="M3 18h18M6.5 18a5.5 5.5 0 0 1 11 0" /><path d="M12 3v5M9.5 5.5 12 3l2.5 2.5M4.5 11.5l1.5 1M19.5 11.5l-1.5 1" /></>,
  day: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M18.400 5.600 17 7M7 17l-1.400 1.400" /></>,
  dusk: <><path d="M3 18h18M6.5 18a5.5 5.5 0 0 1 11 0" /><path d="M12 8V3M9.5 5.5 12 8l2.5-2.5M4.5 11.5l1.5 1M19.5 11.5l-1.5 1" /></>,
  night: <><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  more: <><circle cx="5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="19" cy="12" r="1.3" /></>,
}

export type IconName = keyof typeof P

export default function Icon({ name, size = 20, className }: { name: string; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name] ?? P.more}
    </svg>
  )
}

// Which icon each tab uses (sidebar, bottom bar, More sheet).
export const TAB_ICON: Record<string, string> = {
  '/': 'home', '/calendar': 'calendar', '/payment': 'cashin', '/machineries': 'machine', '/material': 'bucket', '/cash-out': 'cashout',
  '/content': 'content', '/tasks': 'tasks', '/approvals': 'approvals', '/employees': 'bot', '/vault': 'vault',
  '/admin': 'shield', '/account': 'user',
}

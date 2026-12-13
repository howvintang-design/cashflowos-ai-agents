import { NextResponse, type NextRequest } from 'next/server'
import { SESSION_COOKIE, verifySession } from './lib/session-token'

// 🔒 The front door. Every page needs a genuine, unexpired login cookie (signed —
// see lib/session-token.ts). Pages then do the full check (account still active,
// which tabs/companies) in lib/auth.ts. No cookie or a fake one → /login.
export function proxy(req: NextRequest) {
  if (verifySession(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next()
  const url = req.nextUrl.clone()
  url.pathname = '/login'
  url.search = ''
  return NextResponse.redirect(url)
}

// Reachable WITHOUT a login:
//   • /login                  — log in / sign up / first-time owner setup (its server actions post here too)
//   • /api/telegram           — Telegram's webhook (has its own secret-header guard)
//   • /api/cron-daily         — the daily cron (has its own fail-closed Bearer guard)
//   • /manifest.webmanifest, /manifest.json — so Add-to-Home-Screen works
//   • /icons/*, /brand/*, /icon.png, /apple-icon.png, /favicon.ico, /_next/* — static assets
export const config = {
  matcher: [
    '/((?!login|api/telegram|api/cron-daily|api/sync-sheets|api/brief-8am|api/calendar-hook|manifest\\.webmanifest|manifest\\.json|icons|brand|apple-icon\\.png|icon\\.png|_next|favicon\\.ico).*)',
  ],
}

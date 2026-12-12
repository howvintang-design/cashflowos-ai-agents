import { redirect } from 'next/navigation'

// Cash Out / P&L lives in Bukku now, not in this app. The tab is hidden;
// anyone opening the old link goes back to the dashboard.
export default function CashOut() {
  redirect('/')
}

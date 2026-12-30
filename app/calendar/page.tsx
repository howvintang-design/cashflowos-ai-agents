// 👉 The Calendar tab: site visit appointments + the day each job starts.
// What counts and where it comes from: lib/schedule.ts.
import { tabContext } from '@/lib/page-context'
import { mytToday } from '@/lib/deals'
import { calendarItems } from '@/lib/schedule'
import CalendarView from '@/app/_components/CalendarView'

export const dynamic = 'force-dynamic'

export default async function Calendar() {
  const { rows } = await tabContext('calendar')
  const today = mytToday()
  return (
    <>
      <h1 className="ph">Calendar 📅</h1>
      <p className="cap">Site visit appointments from Google Calendar, and work start dates from the Daily Project Timeline.</p>
      <CalendarView items={calendarItems(rows, today)} today={today} />
    </>
  )
}

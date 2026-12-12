import 'server-only'
import { getRecords, type Rec } from './records'
import { getVisibleRecords, requireTab, selectedCompany, type DbUser } from './auth'
import { can, companiesOf, COMPANIES, type TabKey } from './permissions'

// Everything a tab page needs in one call: checks the person may open the tab,
// and returns only the records they may see (their companies + the sidebar switcher).
export async function tabContext(tab: TabKey): Promise<{
  user: DbUser
  rows: Rec[]
  canEdit: boolean
  companies: { key: string; label: string }[]
  defaultCompany: string | undefined
}> {
  const user = await requireTab(tab)
  const rows = await getVisibleRecords(await getRecords())
  const mine = companiesOf(user) as string[]
  const companies = COMPANIES.filter(c => mine.includes(c.key)).map(c => ({ key: c.key, label: c.label }))
  const pick = await selectedCompany(user)
  return {
    user,
    rows,
    canEdit: can(user, tab, 'edit') && companies.length > 0,
    companies,
    defaultCompany: pick === 'all' ? undefined : pick,
  }
}

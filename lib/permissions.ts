// 👉 The tabs and companies the Admin tab can hand out. Plain data — safe to
//    import from both server and client components.

export type Level = 'none' | 'view' | 'edit'

export const TAB_LIST = [
  { key: 'dashboard', href: '/', label: 'Dashboard' },
  { key: 'calendar', href: '/calendar', label: 'Calendar' },
  { key: 'payment', href: '/payment', label: 'Payment' },
  { key: 'content', href: '/content', label: 'Content' },
  { key: 'tasks', href: '/tasks', label: 'Tasks' },
  { key: 'machineries', href: '/machineries', label: 'Machineries' },
  { key: 'material', href: '/material', label: 'Material' },
  { key: 'approvals', href: '/approvals', label: 'Approvals' },
  { key: 'employees', href: '/employees', label: 'AI Employees' },
  { key: 'vault', href: '/vault', label: 'Vault' },
] as const

export type TabKey = (typeof TAB_LIST)[number]['key']

// Tabs where "Can edit" means something (they have Add / Edit forms).
// The others are view-only screens, so the Admin tab only offers None / View for them.
export const EDITABLE_TABS: TabKey[] = ['payment', 'content', 'tasks', 'material']

// This app is Homicare only. CMP (painting) gets its own, separate cashflow.
export const COMPANIES = [
  { key: 'homicare', label: 'Homicare' },  // spray granite
] as const
export type CompanyKey = (typeof COMPANIES)[number]['key']
export const companyLabel = (k: string | null | undefined) =>
  COMPANIES.find(c => c.key === k)?.label ?? 'Untagged'

// Which tab owns which record category (for Add/Edit permission checks).
export const CATEGORY_TAB: Record<string, TabKey> = {
  cash_in: 'payment',
  content: 'content',
  task: 'tasks',
}

export type PublicUser = {
  id: number
  username: string
  display_name: string
  is_owner: boolean
  perms: Record<string, Level>
  companies: string[]
}

export function levelOf(user: PublicUser | null, tab: TabKey): Level {
  if (!user) return 'none'
  if (user.is_owner) return EDITABLE_TABS.includes(tab) ? 'edit' : 'view'
  const l = user.perms?.[tab]
  if (l === 'edit' && !EDITABLE_TABS.includes(tab)) return 'view'
  return l === 'view' || l === 'edit' ? l : 'none'
}

export function can(user: PublicUser | null, tab: TabKey, need: 'view' | 'edit' = 'view'): boolean {
  const l = levelOf(user, tab)
  return need === 'view' ? l !== 'none' : l === 'edit'
}

// Companies this user may see. The owner sees all.
export function companiesOf(user: PublicUser | null): CompanyKey[] {
  if (!user) return []
  if (user.is_owner) return COMPANIES.map(c => c.key)
  return COMPANIES.map(c => c.key).filter(k => user.companies?.includes(k))
}

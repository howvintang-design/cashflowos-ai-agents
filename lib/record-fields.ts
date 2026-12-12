// 👉 The fields each tab's Add / Edit form shows. Plain data, safe for client + server.
//    `meta: true` = stored inside the record's meta bag instead of its own column.

export type Field = {
  name: string
  label: string
  type: 'text' | 'number' | 'date' | 'select' | 'textarea'
  options?: string[]
  meta?: boolean
  required?: boolean
}

export const RECORD_FIELDS: Record<string, Field[]> = {
  cash_in: [
    { name: 'title', label: 'What (e.g. Invoice #102)', type: 'text', required: true },
    { name: 'customer', label: 'From (customer)', type: 'text', meta: true },
    { name: 'amount', label: 'Amount (RM)', type: 'number', required: true },
    { name: 'status', label: 'Status', type: 'select', options: ['waiting', 'paid', 'pending', 'overdue'] },
    { name: 'due_date', label: 'Due date', type: 'date' },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
  cash_out: [
    { name: 'title', label: 'What (e.g. Paint — Nippon)', type: 'text', required: true },
    { name: 'merchant', label: 'Paid to', type: 'text', meta: true },
    { name: 'category', label: 'Category (e.g. material, salary)', type: 'text', meta: true },
    { name: 'amount', label: 'Amount (RM)', type: 'number', required: true },
    { name: 'status', label: 'Status', type: 'select', options: ['paid', 'unpaid', 'filed'] },
    { name: 'due_date', label: 'Date', type: 'date' },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
  lead: [
    { name: 'title', label: 'Lead name', type: 'text', required: true },
    { name: 'status', label: 'Stage', type: 'select', options: ['new', 'contacted', 'appointment', 'closed', 'lost', 'nurture'] },
    { name: 'potential', label: 'Potential (RM)', type: 'number', meta: true },
    { name: 'source', label: 'Source (FB, IG, referral…)', type: 'text', meta: true },
    { name: 'next', label: 'Next follow-up', type: 'text', meta: true },
    { name: 'due_date', label: 'Follow-up date', type: 'date' },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
  customer: [
    { name: 'title', label: 'Customer name', type: 'text', required: true },
    { name: 'owes', label: 'Owes (RM)', type: 'number', meta: true },
    { name: 'last_touch', label: 'Last touch', type: 'text', meta: true },
    { name: 'next', label: 'Next action', type: 'text', meta: true },
    { name: 'status', label: 'Status', type: 'select', options: ['active', 'inactive'] },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
  content: [
    { name: 'title', label: 'Title', type: 'text', required: true },
    { name: 'format', label: 'Format (reel, post, story…)', type: 'text', meta: true },
    { name: 'platform', label: 'Platform (FB, IG, TikTok…)', type: 'text', meta: true },
    { name: 'status', label: 'Status', type: 'select', options: ['draft', 'scheduled', 'posted'] },
    { name: 'due_date', label: 'Date', type: 'date' },
    { name: 'views', label: 'Views', type: 'number', meta: true },
  ],
  task: [
    { name: 'title', label: 'Task', type: 'text', required: true },
    { name: 'owner', label: 'Who', type: 'text', meta: true },
    { name: 'due_date', label: 'Due', type: 'date' },
    { name: 'status', label: 'Status', type: 'select', options: ['open', 'done', 'reversed'] },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
}

export const NUMERIC_META = new Set(['potential', 'owes', 'views'])

// 👉 The Material tab: cans in the store, and the Move in / Move out form.
// Stock = the HOMICARE INVENTORY SYSTEM sheet + every move entered here. Rules: lib/materials.ts.
import { m } from '@/lib/records'
import { tabContext } from '@/lib/page-context'
import { mytToday } from '@/lib/deals'
import { stockNow, isEmpty, itemNames, isAppMove, STORE } from '@/lib/materials'
import MaterialForm, { RemoveMove } from '@/app/_components/MaterialForm'

export const dynamic = 'force-dynamic'

export default async function Material() {
  const { user, rows: all, canEdit } = await tabContext('material')
  // Sheet stock + every move entered in the app (lib/materials.ts)
  const stockAll = stockNow(all)
  const stock = stockAll.filter(s => !isEmpty(s))
  const allMoves = all.filter(r => r.category === 'material_move')
  const moves = [...allMoves].sort((a, b) => (b.due_date ?? '').localeCompare(a.due_date ?? '') || b.created_at.localeCompare(a.created_at)).slice(0, 25)
  const staffNames = all.find(r => r.category === 'stock_items')?.meta?.staff
  const staff = [...new Set([...(Array.isArray(staffNames) ? staffNames : []), ...allMoves.map(r => r.meta?.staff)].filter(Boolean).map(String))]
  const places = [...new Set(all.filter(r => r.category === 'task' && r.meta?.source === 'sheet:timeline' && (r.status || '').toLowerCase() !== 'done')
    .sort((a, b) => String(a.meta?.start).localeCompare(String(b.meta?.start))).map(r => r.title))]

  return (
    <>
      <h1 className="ph">Material 🪣</h1>
      <p className="cap">Cans in the store now. Record every move here and the list updates by itself.</p>
      {canEdit ? (
        <div style={{ margin: '0 0 16px' }}>
          <MaterialForm items={itemNames(all)} stock={stockAll.filter(s => s.location === STORE).map(({ name, full, half, partial }) => ({ name, full, half, partial }))}
            places={places} staff={staff} me={user.display_name} today={mytToday()} />
        </div>
      ) : null}

      <div className="dgrid">
        <div className="c5">
          <table className="tbl">
            <thead><tr><th>Item</th><th>Where</th><th>Full</th><th>Half</th><th>Part</th></tr></thead>
            <tbody>
              {stock.length === 0 ? (
                <tr><td colSpan={5} style={{ color: 'var(--ink-faint)' }}>No stock yet.</td></tr>
              ) : stock.map(r => (
                <tr key={r.name + r.location}>
                  <td data-label="Item">{r.name}</td>
                  <td data-label="Where">{r.location}</td>
                  <td data-label="Full">{r.full}</td>
                  <td data-label="Half">{r.half}</td>
                  <td data-label="Part">{r.partial}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="c7">
          <table className="tbl">
            <thead><tr><th>Date</th><th>Item</th><th>Move</th><th>From → To</th><th>By</th></tr></thead>
            <tbody>
              {moves.length === 0 ? (
                <tr><td colSpan={5} style={{ color: 'var(--ink-faint)' }}>No moves yet.</td></tr>
              ) : moves.map(r => (
                <tr key={r.id}>
                  <td data-label="Date">{r.due_date ?? '—'}</td>
                  <td data-label="Item">{r.title}<br /><span className="rt-sub">{m(r, 'qty')}</span></td>
                  <td data-label="Move"><span className={`pill ${r.status === 'in' ? 'paid' : 'pending'}`}>{r.status === 'in' ? 'in' : 'out'}</span></td>
                  <td data-label="From → To">{m(r, 'from')} → {m(r, 'to')}{r.notes ? <><br /><span className="rt-sub">{r.notes}</span></> : null}</td>
                  <td data-label="By">{m(r, 'staff')}{canEdit && isAppMove(r) ? <><br /><RemoveMove id={r.id} label={`${r.title}, ${r.meta?.qty} ${r.status}`} /></> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

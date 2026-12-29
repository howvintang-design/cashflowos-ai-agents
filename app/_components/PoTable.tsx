import { dayText } from '@/lib/equipment'
import PoButton from './PoButton'
import { inDays, PO_REMIND_DAYS, type PoRow } from '@/lib/po'

// Upcoming projects and whether each one has its PO. Rules: lib/po.ts.
export default function PoTable({ list, canEdit }: { list: PoRow[]; canEdit: boolean }) {
  const made = list.filter(p => p.state === 'made').length
  const now = list.filter(p => p.state === 'make now').length
  return (
    <div className="card" id="po" style={{ marginBottom: 18 }}>
      <div className="card-h"><h2>Upcoming projects: PO</h2>
        <span className="sub">{list.length} project{list.length === 1 ? '' : 's'} · {made} PO made · {now} to make now</span>
      </div>
      <p className="rt-sub" style={{ margin: '0 0 10px' }}>
        Make the PO {PO_REMIND_DAYS} days before the start, then type its number in &quot;PO no.&quot; on the timeline sheet. If a project doesn&apos;t need one, {canEdit ? <>tap <b>No PO needed</b> and the reminder stops.</> : <>type &quot;no need&quot; there.</>}
      </p>
      {list.length === 0 ? <p className="l">No upcoming project on the timeline.</p> : (
        <table className="tbl" style={{ boxShadow: 'none' }}>
          <thead><tr><th>Project</th><th>Starts</th><th>Make PO by</th><th>PO</th>{canEdit ? <th></th> : null}</tr></thead>
          <tbody>
            {list.map(p => (
              <tr key={p.r.id}>
                <td data-label="Project">{p.r.title}<br /><span className="rt-sub">{String(p.r.meta?.owner || 'no team')}</span></td>
                <td data-label="Starts" style={{ whiteSpace: 'nowrap' }}>{dayText(p.start)}<br /><span className="rt-sub">{inDays(p.days)}</span></td>
                <td data-label="Make PO by" style={{ whiteSpace: 'nowrap' }}>{p.state === 'make now' || p.state === 'later' ? dayText(p.makeBy) : '—'}</td>
                <td data-label="PO">
                  {p.state === 'made' ? <><span className="pill paid">✓ PO made</span><br /><span className="rt-sub">{p.po}{p.note ? ` · ${p.note}` : ''}</span></>
                    : p.state === 'not needed' ? <span className="pill">Not needed</span>
                    : p.state === 'make now' ? <span className="pill overdue">⚠ No PO, make now</span>
                    : <span className="pill pending">No PO yet</span>}
                </td>
                {canEdit ? (
                  <td data-label="">
                    {p.state === 'make now' || p.state === 'later' || (p.state === 'not needed' && p.skipped)
                      ? <PoButton id={p.r.id} project={p.r.title} skipped={p.skipped} /> : null}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

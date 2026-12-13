import { m, rm, type Rec } from '@/lib/records'
import Empty from '@/app/_components/Empty'
import RecordForm from '@/app/_components/RecordForm'
import { tabContext } from '@/lib/page-context'
import { companyLabel } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

// The Customers tab = everyone who's already bought. Each is a `records` row with
// category='customer'. We show what matters after the sale: how much they OWE,
// when we LAST TOUCHED them, and the NEXT ACTION. The table collapses to stacked
// cards on phones (the .tbl mobile rules + data-label attributes in globals.css).

// How much a customer owes: prefer meta.owes, else the amount on the row.
function owes(r: Rec): number {
  const o = r.meta?.owes
  return Number(o ?? r.amount ?? 0)
}

export default async function Customers() {
  const { rows: rows, canEdit, companies, defaultCompany } = await tabContext('customers')
  const customers = rows.filter(r => r.category === 'customer')

  // Sort the ones who owe money to the top — that's what needs a nudge.
  customers.sort((a, b) => owes(b) - owes(a))

  return (
    <>
      <div className="ph-row"><h1 className="ph">Customers 🤝</h1>{canEdit ? <RecordForm category="customer" companies={companies} defaultCompany={defaultCompany} /> : null}</div>
      <p className="cap">Customers who still owe money, or whose job is in progress on the Daily Project Timeline.</p>

      {customers.length === 0 ? (
        <Empty label="customers" />
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Owes</th>
              <th>Last touch</th>
              <th>Next action</th>
              <th>Company</th>
              {canEdit ? <th></th> : null}
            </tr>
          </thead>
          <tbody>
            {customers.map(r => {
              const owed = owes(r)
              return (
                <tr key={r.id}>
                  <td data-label="Customer">{r.title}</td>
                  <td data-label="Owes">
                    {owed > 0 ? (
                      <span className="pill overdue">{rm(owed)}</span>
                    ) : (
                      <span className="pill paid">Nothing</span>
                    )}
                  </td>
                  <td data-label="Last touch">{m(r, 'last_touch')}</td>
                  <td data-label="Next action">{m(r, 'next')}</td>
                  <td data-label="Company">{companyLabel((r as any).company)}</td>
                  {canEdit ? <td data-label="">{canEdit ? <RecordForm category="customer" companies={companies} record={r} /> : null}</td> : null}
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </>
  )
}

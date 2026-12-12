import Link from 'next/link'

export default function NoAccess() {
  return (
    <>
      <h1 className="ph">No access 🔒</h1>
      <p className="cap">You don&apos;t have permission for that page. Ask How Vin if you need it.</p>
      <Link className="btn ghost" href="/account">Go to my account</Link>
    </>
  )
}

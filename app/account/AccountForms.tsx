'use client'
import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { changePasswordAction, uploadPhotoAction } from './actions'

// Shrink a picked photo to a 256×256 centre-cropped JPEG in the browser (keeps uploads tiny).
async function toSmallJpeg(file: File): Promise<string> {
  const img = await createImageBitmap(file)
  const side = Math.min(img.width, img.height)
  const c = document.createElement('canvas')
  c.width = c.height = 256
  c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256)
  return c.toDataURL('image/jpeg', 0.85)
}

export default function AccountForms({ mustChange }: { mustChange: boolean }) {
  const [pwError, setPwError] = useState('')
  const [pwOk, setPwOk] = useState('')
  const [photoMsg, setPhotoMsg] = useState('')
  const [busy, start] = useTransition()
  const fileRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  function changePw(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPwError(''); setPwOk('')
    const form = new FormData(e.currentTarget)
    const el = e.currentTarget
    start(async () => {
      const r = await changePasswordAction(form)
      if (!r.ok) { setPwError(r.error || 'Could not save.'); return }
      el.reset()
      if (mustChange && r.go) { window.location.href = r.go; return }
      setPwOk('Password changed ✅')
    })
  }

  function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f) return
    setPhotoMsg('Uploading…')
    start(async () => {
      try {
        const r = await uploadPhotoAction(await toSmallJpeg(f))
        setPhotoMsg(r.ok ? 'Photo updated ✅' : (r.error || 'Upload failed.'))
        if (r.ok) router.refresh()
      } catch {
        setPhotoMsg('That file could not be read as a photo.')
      }
    })
  }

  return (
    <div className="acct-grid">
      {!mustChange ? (
        <div className="agent-card">
          <p className="rowlabel">Profile photo</p>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
          <button className="btn ghost" type="button" disabled={busy} onClick={() => fileRef.current?.click()}>📷 Choose photo</button>
          {photoMsg ? <p className="cap" style={{ margin: '10px 0 0' }}>{photoMsg}</p> : null}
        </div>
      ) : null}

      <form className="agent-card" onSubmit={changePw}>
        <p className="rowlabel">{mustChange ? 'Choose your new password' : 'Change password'}</p>
        <input className="login-input" name="current" type="password" required autoComplete="current-password"
          placeholder={mustChange ? 'Temporary password from How Vin' : 'Current password'} />
        <input className="login-input mt8" name="password" type="password" required autoComplete="new-password" placeholder="New password (8+ characters)" />
        <input className="login-input mt8" name="confirm" type="password" required autoComplete="new-password" placeholder="Type the new password again" />
        {pwError ? <p className="login-error">{pwError}</p> : null}
        {pwOk ? <p className="login-ok">{pwOk}</p> : null}
        <button className="btn" type="submit" disabled={busy} style={{ marginTop: 12 }}>{busy ? 'Saving…' : 'Save password'}</button>
      </form>
    </div>
  )
}

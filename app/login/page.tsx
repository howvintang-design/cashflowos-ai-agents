'use client'
import { useState } from 'react'
import { loginAction, signupAction, ownerSetupAction, type AuthResult } from './actions'

// The front door: log in, request an account, or (once) set up the owner password.
type Mode = 'login' | 'signup' | 'setup'

export default function Login() {
  const [mode, setMode] = useState<Mode>('login')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true); setError(''); setMessage('')
    const form = new FormData(e.currentTarget)
    try {
      const fn = mode === 'login' ? loginAction : mode === 'signup' ? signupAction : ownerSetupAction
      const r: AuthResult = await fn(form)
      if (r.ok && r.go) { window.location.href = r.go; return }
      if (r.ok && r.message) { setMessage(r.message); (e.target as HTMLFormElement).reset(); return }
      setError(r.error || 'Something went wrong. Try again.')
    } catch {
      setError('Could not reach the server. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const switchTo = (m: Mode) => { setMode(m); setError(''); setMessage('') }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit} key={mode}>
        <div className="brand" style={{ marginBottom: 8 }}>
          <img src="/brand/homicare-logo.png" alt="HOMICARE" className="brand-logo" />
        </div>

        {mode === 'login' && (
          <>
            <h1 className="ph" style={{ fontSize: 18 }}>Log in</h1>
            <p className="cap" style={{ margin: '4px 0 16px' }}>Use the username and password you signed up with.</p>
            <input className="login-input" name="username" placeholder="Username" autoComplete="username" autoCapitalize="none" autoFocus required />
            <input className="login-input mt8" name="password" type="password" placeholder="Password" autoComplete="current-password" required />
          </>
        )}

        {mode === 'signup' && (
          <>
            <h1 className="ph" style={{ fontSize: 18 }}>Request an account</h1>
            <p className="cap" style={{ margin: '4px 0 16px' }}>How Vin approves new accounts and chooses what you can see.</p>
            <input className="login-input" name="display_name" placeholder="Your name (e.g. Aina)" maxLength={40} autoFocus required />
            <input className="login-input mt8" name="username" placeholder="Username (e.g. aina)" autoComplete="username" autoCapitalize="none" required />
            <input className="login-input mt8" name="password" type="password" placeholder="Password (8+ characters)" autoComplete="new-password" required />
            <input className="login-input mt8" name="confirm" type="password" placeholder="Type the password again" autoComplete="new-password" required />
          </>
        )}

        {mode === 'setup' && (
          <>
            <h1 className="ph" style={{ fontSize: 18 }}>First-time owner setup</h1>
            <p className="cap" style={{ margin: '4px 0 16px' }}>
              For <b>Howvin</b> only, once. Prove it&apos;s you with the old app passcode, then choose your new password.
            </p>
            <input className="login-input" name="passcode" type="password" placeholder="Old app passcode" autoFocus required />
            <input className="login-input mt8" name="password" type="password" placeholder="New password (8+ characters)" autoComplete="new-password" required />
            <input className="login-input mt8" name="confirm" type="password" placeholder="Type the new password again" autoComplete="new-password" required />
          </>
        )}

        {error ? <p className="login-error">{error}</p> : null}
        {message ? <p className="login-ok">{message}</p> : null}

        <button className="btn" type="submit" disabled={busy} style={{ width: '100%', marginTop: 12 }}>
          {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : mode === 'signup' ? 'Send request' : 'Save my password'}
        </button>

        <div className="login-links">
          {mode !== 'login' && <button type="button" className="linkbtn" onClick={() => switchTo('login')}>← Back to log in</button>}
          {mode === 'login' && <button type="button" className="linkbtn" onClick={() => switchTo('signup')}>New staff? Request an account</button>}
          {mode === 'login' && <button type="button" className="linkbtn faint" onClick={() => switchTo('setup')}>First-time owner setup</button>}
        </div>
        {mode === 'login' && <p className="cap" style={{ margin: '10px 0 0', fontSize: 12 }}>Forgot your password? Ask How Vin to reset it.</p>}
      </form>
    </div>
  )
}

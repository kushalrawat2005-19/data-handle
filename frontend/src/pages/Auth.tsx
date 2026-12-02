import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  firebaseConfigured,
  missingFirebaseKeys,
  refreshEmailVerified,
  sendPasswordReset,
  sendVerificationEmail,
  signInWithEmail,
  signUpWithEmail,
} from '../lib/firebase'
import { useStore } from '../lib/store'

type Mode = 'login' | 'register' | 'forgot'

export default function Auth() {
  const { signIn, toast } = useStore()
  const navigate = useNavigate()
  const [mode, setMode] = useState<Mode>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // After a Firebase sign-up a verification email is sent (firebase.ts).
  // The app never blocks on verification, but shows this state plainly.
  const [needsVerification, setNeedsVerification] = useState(false)
  const [verificationSent, setVerificationSent] = useState(false)

  const resendVerification = async () => {
    setError('')
    try {
      await sendVerificationEmail()
      setVerificationSent(true)
      toast('success', 'Verification email re-sent — check your inbox.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not re-send the verification email.')
    }
  }

  const refreshVerification = async () => {
    const verified = await refreshEmailVerified()
    if (verified) {
      setNeedsVerification(false)
      toast('success', 'Email verified — thank you!')
    } else {
      toast('info', 'Not verified yet — click the link in the email, then try again.')
    }
  }

  const demoSignIn = () => {
    const displayName = name.trim() || email.split('@')[0] || 'Demo User'
    signIn({ id: `demo-${Date.now()}`, name: displayName, email: email.trim() || 'demo@datahandle.local', mode: 'demo' })
    toast('success', 'Signed in with Demo Mode (local account).')
    navigate('/')
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSent(false)

    if (mode === 'forgot') {
      if (!email.trim()) {
        setError('Enter your email address.')
        return
      }
      if (!firebaseConfigured) {
        // Demo Mode: no email is ever sent. Say so plainly.
        setError('Password reset is not available in Demo Mode — no email is sent. Use Demo Mode to continue, or configure Firebase first.')
        return
      }
      setBusy(true)
      try {
        await sendPasswordReset(email.trim())
        setSent(true)
        toast('success', 'Password reset email sent — check your inbox.')
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not send reset email.')
      } finally {
        setBusy(false)
      }
      return
    }

    if (!email.trim() || !password) {
      setError('Email and password are required.')
      return
    }
    if (mode === 'register' && !name.trim()) {
      setError('Please enter your name.')
      return
    }

    if (firebaseConfigured) {
      setBusy(true)
      try {
        const fbUser =
          mode === 'register'
            ? await signUpWithEmail(name.trim(), email.trim(), password)
            : await signInWithEmail(email.trim(), password)
        signIn({ id: fbUser.uid, name: fbUser.displayName, email: fbUser.email, mode: 'firebase' })
        if (mode === 'register' && !fbUser.emailVerified) {
          setNeedsVerification(true)
          toast('success', 'Account created — a verification email was sent. Check your inbox.')
        } else if (!fbUser.emailVerified) {
          setNeedsVerification(true)
          toast('success', 'Signed in with Firebase. Your email is not verified yet — see below.')
        } else {
          toast('success', mode === 'register' ? 'Account created — welcome!' : 'Signed in with Firebase.')
        }
        navigate('/')
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Sign-in failed.')
      } finally {
        setBusy(false)
      }
      return
    }
    demoSignIn()
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-blue-600 text-base font-bold text-white">DH</div>
          <h1 className="text-xl font-bold text-slate-900">DATA HANDLE</h1>
          <p className="text-sm text-slate-500">Desktop Analytics Platform</p>
        </div>

        <div className="mb-4 flex rounded-lg bg-slate-100 p-1">
          {(['login', 'register', 'forgot'] as Mode[]).map((m) => (
            <button
              key={m}
              onClick={() => {
                setMode(m)
                setSent(false)
                setError('')
              }}
              className={`flex-1 rounded-md py-1.5 text-sm font-medium capitalize ${mode === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
            >
              {m === 'forgot' ? 'Forgot?' : m}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Name</label>
              <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" placeholder="Your name" />
            </div>
          )}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" placeholder="you@example.com" />
          </div>
          {mode !== 'forgot' && (
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Password</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" placeholder="••••••••" />
            </div>
          )}
          {error && (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>
          )}
          <button type="submit" disabled={busy} className="w-full rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {busy
              ? 'Please wait…'
              : mode === 'login'
                ? 'Sign in'
                : mode === 'register'
                  ? 'Create account'
                  : 'Send reset link'}
          </button>
        </form>

        {sent && mode === 'forgot' && firebaseConfigured && (
          <p className="mt-3 rounded-lg bg-green-50 p-3 text-sm text-green-800">
            Reset email sent to {email.trim()}. Check your inbox (and spam folder) for the link.
          </p>
        )}

        {needsVerification && firebaseConfigured && (
          <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            <p className="font-medium">Verify your email</p>
            <p className="mt-1">
              A verification email was sent to {email.trim()}. Click the link in it to verify
              your account. Nothing is blocked while you wait — you can keep using the app.
            </p>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={resendVerification} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700">
                Re-send email
              </button>
              <button type="button" onClick={refreshVerification} className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100">
                I verified — check now
              </button>
            </div>
            {verificationSent && <p className="mt-2 text-xs">Verification email re-sent.</p>}
          </div>
        )}

        <div className="mt-5 border-t border-slate-200 pt-4">
          {firebaseConfigured ? (
            <p className="text-center text-sm text-slate-600">
              Firebase is configured. Sign in above with your Firebase account.
            </p>
          ) : (
            <>
              <p className="text-center text-xs text-slate-500">
                Firebase is not configured in this build
                {missingFirebaseKeys.length > 0 ? ` (missing: ${missingFirebaseKeys.join(', ')})` : ''} — use Demo Mode.
              </p>
              <button onClick={demoSignIn} className="mt-3 w-full rounded-lg border border-blue-600 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50">
                Continue in Demo Mode
              </button>
              <p className="mt-2 text-center text-xs text-slate-400">
                Demo Mode creates a local account stored in your browser only. No data leaves your machine.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { firebaseStatus, refreshEmailVerified, sendVerificationEmail } from '../lib/firebase'
import {
  CLOUD_SYNC_CONSENT_TEXT,
  disableCloudSync,
  enableCloudSync,
  isCloudSyncEnabled,
} from '../lib/cloudSync'
import { checkHealth } from '../lib/api'
import { downloadFile } from '../components/DatasetPicker'
import { useStore } from '../lib/store'

export default function Settings() {
  const { user, toast } = useStore()
  const [backend, setBackend] = useState<string>('Checking…')
  const [storageUsage, setStorageUsage] = useState('Unknown')
  const [cloudSync, setCloudSync] = useState(isCloudSyncEnabled())
  const [consentChecked, setConsentChecked] = useState(false)
  const [emailVerified, setEmailVerified] = useState<boolean | null>(null)

  const toggleCloudSync = () => {
    if (cloudSync) {
      disableCloudSync()
      setCloudSync(false)
      toast('info', 'Cloud sync turned off. Already-synced data stays in Firebase until deleted there.')
      return
    }
    if (!consentChecked) {
      toast('error', 'Tick the consent box first — cloud sync needs your explicit consent.')
      return
    }
    if (enableCloudSync(true)) {
      setCloudSync(true)
      toast('success', 'Cloud sync enabled — project/dataset metadata will sync to your Firebase project.')
    } else {
      toast('error', 'Cloud sync needs Firebase configured and a signed-in Firebase user.')
    }
  }

  const resendVerification = async () => {
    try {
      await sendVerificationEmail()
      toast('success', 'Verification email re-sent — check your inbox.')
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Could not re-send the verification email.')
    }
  }

  const checkVerification = async () => {
    const v = await refreshEmailVerified()
    setEmailVerified(v)
    toast(v ? 'success' : 'info', v ? 'Email verified.' : 'Not verified yet — click the link in the email first.')
  }

  useEffect(() => {
    checkHealth().then((h) => setBackend(h ? `Online${h.version ? ` · v${h.version}` : ''}` : 'Offline'))
    if (user?.mode === 'firebase') {
      refreshEmailVerified().then(setEmailVerified).catch(() => setEmailVerified(null))
    }
    try {
      let bytes = 0
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k) bytes += (localStorage.getItem(k) || '').length * 2
      }
      setStorageUsage(`≈ ${(bytes / 1024).toFixed(1)} KB in local storage (${localStorage.length} keys)`)
    } catch {
      setStorageUsage('Could not measure')
    }
  }, [])

  const exportBackup = () => {
    const backup: Record<string, unknown> = {}
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith('dh_')) {
        try {
          backup[k] = JSON.parse(localStorage.getItem(k) || 'null')
        } catch {
          backup[k] = localStorage.getItem(k)
        }
      }
    }
    downloadFile('data-handle-backup.json', JSON.stringify(backup, null, 2), 'application/json')
    toast('success', 'Backup downloaded (projects, dashboards, activity, SQL history).')
  }

  const clearLocal = () => {
    if (!window.confirm('Clear all local DATA HANDLE data (projects, dashboards, activity, SQL history)? This cannot be undone.')) return
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith('dh_')) keys.push(k)
    }
    keys.forEach((k) => localStorage.removeItem(k))
    toast('success', 'Local data cleared.')
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Profile</h2>
        <p className="text-sm text-slate-700">Name: <span className="font-medium">{user?.name || '—'}</span></p>
        <p className="mt-1 text-sm text-slate-700">Email: <span className="font-medium">{user?.email || '—'}</span></p>
        <p className="mt-1 text-sm text-slate-700">Sign-in mode: <span className="font-medium">{user?.mode === 'firebase' ? 'Firebase' : 'Demo Mode (local)'}</span></p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Appearance</h2>
        <p className="text-sm text-slate-600">
          DATA HANDLE ships with a single light professional theme (white / soft grey, blue accent).
          There is no dark mode — this keeps charts, exports and print output consistent.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Connections</h2>
        <p className="text-sm text-slate-700">Backend (FastAPI): <span className="font-medium">{backend}</span></p>
        <p className="mt-1 text-sm text-slate-700">
          Auth mode:{' '}
          <span className="font-medium">
            {user?.mode === 'firebase'
              ? `Firebase (signed in as ${user.email})`
              : firebaseStatus.configured
                ? 'Firebase (configured, not signed in)'
                : 'Demo Mode (local account)'}
          </span>
        </p>
        <p className="mt-1 text-sm text-slate-700">
          Firebase:{' '}
          <span className="font-medium">
            {firebaseStatus.configured
              ? `Configured (project: ${firebaseStatus.projectId})`
              : `Not configured — Demo Mode. Missing: ${firebaseStatus.missingKeys.join(', ') || 'none'}`}
          </span>
        </p>
        <p className="mt-1 text-xs text-slate-500">
          To enable Firebase, copy <code>frontend/.env.example</code> to <code>frontend/.env</code> and fill in the
          VITE_FIREBASE_* values from the Firebase Console, then rebuild.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Email verification</h2>
        {user?.mode === 'firebase' ? (
          <>
            <p className="text-sm text-slate-700">
              Status:{' '}
              <span className="font-medium">
                {emailVerified === null ? 'Checking…' : emailVerified ? 'Verified' : 'Not verified yet'}
              </span>
            </p>
            {emailVerified === false && (
              <div className="mt-3 flex gap-2">
                <button onClick={resendVerification} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">
                  Re-send verification email
                </button>
                <button onClick={checkVerification} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                  I verified — check now
                </button>
              </div>
            )}
            <p className="mt-2 text-xs text-slate-500">Verification never blocks use of the app; it only confirms the email is yours.</p>
          </>
        ) : (
          <p className="text-sm text-slate-600">Email verification applies to Firebase accounts only. Demo Mode has no email — nothing is sent.</p>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Cloud sync (Firestore)</h2>
        {firebaseStatus.configured && user?.mode === 'firebase' ? (
          <>
            <p className="text-sm text-slate-700">
              Status: <span className="font-medium">{cloudSync ? 'Enabled' : 'Off (default)'}</span>
            </p>
            <p className="mt-1 text-sm text-slate-600">{CLOUD_SYNC_CONSENT_TEXT}</p>
            {!cloudSync && (
              <label className="mt-3 flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={consentChecked} onChange={(e) => setConsentChecked(e.target.checked)} className="mt-0.5" />
                <span>I understand and consent to syncing my project/dataset metadata to my Firebase project.</span>
              </label>
            )}
            <button onClick={toggleCloudSync} className="mt-3 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">
              {cloudSync ? 'Turn cloud sync off' : 'Turn cloud sync on'}
            </button>
          </>
        ) : (
          <p className="text-sm text-slate-600">
            Cloud sync needs a Firebase project configured and a Firebase sign-in. It is off by
            default and stays off in Demo Mode — your data never leaves this machine unless you
            explicitly enable it.
          </p>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Local storage &amp; backup</h2>
        <p className="text-sm text-slate-700">{storageUsage}</p>
        <div className="mt-3 flex gap-2">
          <button onClick={exportBackup} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">
            Download backup (JSON)
          </button>
          <button onClick={clearLocal} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50">
            Clear local data
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">About</h2>
        <p className="text-sm text-slate-700">DATA HANDLE — Desktop Analytics Platform</p>
        <p className="mt-1 text-sm text-slate-500">Version 2.0.0 · React + TypeScript + Vite + Tailwind CSS · FastAPI backend · Electron shell</p>
        <p className="mt-1 text-sm text-slate-500">Your data stays on your machine: the backend runs locally on 127.0.0.1:8000 unless you enable cloud sync (off by default) or point the web app at a hosted backend via VITE_API_URL.</p>
      </div>
    </div>
  )
}

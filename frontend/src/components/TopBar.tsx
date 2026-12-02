import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { LogOut, User as UserIcon, Wifi, WifiOff } from 'lucide-react'
import { checkHealth } from '../lib/api'
import { useStore } from '../lib/store'

export default function TopBar({ title, subtitle }: { title: string; subtitle?: string }) {
  const { user, signOut } = useStore()
  const [online, setOnline] = useState<boolean | null>(null)

  useEffect(() => {
    let alive = true
    checkHealth().then((h) => {
      if (alive) setOnline(h !== null)
    })
    const t = window.setInterval(() => {
      checkHealth().then((h) => {
        if (alive) setOnline(h !== null)
      })
    }, 30000)
    return () => {
      alive = false
      window.clearInterval(t)
    }
  }, [])

  return (
    <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-3">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
            online === null
              ? 'bg-slate-100 text-slate-500'
              : online
                ? 'bg-green-50 text-green-700'
                : 'bg-amber-50 text-amber-700'
          }`}
          title={online ? 'Backend reachable' : 'Backend not reachable — demo/offline mode'}
        >
          {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          {online === null ? 'Checking…' : online ? 'Backend online' : 'Offline · Demo Mode'}
        </span>
        {user ? (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
              <UserIcon className="h-3.5 w-3.5" />
              {user.name} {user.mode === 'demo' && '(Demo)'}
            </span>
            <button
              onClick={signOut}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          </div>
        ) : (
          <Link
            to="/login"
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            Sign in
          </Link>
        )}
      </div>
    </header>
  )
}

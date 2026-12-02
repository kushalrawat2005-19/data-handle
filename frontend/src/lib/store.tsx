import { createContext, useContext, useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { firebaseConfigured, signOutFirebase, subscribeToAuth } from './firebase'

export interface AppUser {
  id: string
  name: string
  email: string
  mode: 'demo' | 'firebase'
}

export interface Toast {
  id: number
  kind: 'success' | 'error' | 'info'
  message: string
}

export interface ActivityItem {
  id: number
  text: string
  at: string
}

const USER_KEY = 'dh_user'
const DATASET_KEY = 'dh_current_dataset'
const ACTIVITY_KEY = 'dh_activity'

function loadUser(): AppUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY)
    return raw ? (JSON.parse(raw) as AppUser) : null
  } catch {
    return null
  }
}

function loadActivity(): ActivityItem[] {
  try {
    const raw = localStorage.getItem(ACTIVITY_KEY)
    return raw ? (JSON.parse(raw) as ActivityItem[]) : []
  } catch {
    return []
  }
}

interface StoreValue {
  user: AppUser | null
  signIn: (user: AppUser) => void
  signOut: () => void
  currentDatasetId: string | null
  setCurrentDatasetId: (id: string | null) => void
  toasts: Toast[]
  toast: (kind: Toast['kind'], message: string) => void
  dismissToast: (id: number) => void
  activity: ActivityItem[]
  logActivity: (text: string) => void
  authReady: boolean
}

const StoreCtx = createContext<StoreValue | null>(null)

let toastId = 0
let activityId = 0

export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(loadUser)
  const [currentDatasetId, setCurrentDatasetIdState] = useState<string | null>(() =>
    localStorage.getItem(DATASET_KEY),
  )
  const [toasts, setToasts] = useState<Toast[]>([])
  const [activity, setActivity] = useState<ActivityItem[]>(loadActivity)
  const [authReady, setAuthReady] = useState(!firebaseConfigured)

  const signIn = useCallback((u: AppUser) => {
    localStorage.setItem(USER_KEY, JSON.stringify(u))
    setUser(u)
  }, [])

  const signOut = useCallback(() => {
    // When signed in via Firebase, sign out of Firebase too (async; ignore errors).
    if (user?.mode === 'firebase') void signOutFirebase()
    localStorage.removeItem(USER_KEY)
    setUser(null)
  }, [user])

  // Restore a real Firebase session on refresh when Firebase is configured.
  useEffect(() => {
    if (!firebaseConfigured) return
    return subscribeToAuth((fbUser) => {
      if (fbUser) {
        const u: AppUser = {
          id: fbUser.uid,
          name: fbUser.displayName || fbUser.email?.split('@')[0] || 'User',
          email: fbUser.email || '',
          mode: 'firebase',
        }
        localStorage.setItem(USER_KEY, JSON.stringify(u))
        setUser(u)
      } else {
        // Firebase says signed out — clear any stale firebase session locally.
        setUser((prev) => {
          if (prev?.mode === 'firebase') {
            localStorage.removeItem(USER_KEY)
            return null
          }
          return prev
        })
      }
      setAuthReady(true)
    })
  }, [])

  const setCurrentDatasetId = useCallback((id: string | null) => {
    if (id) localStorage.setItem(DATASET_KEY, id)
    else localStorage.removeItem(DATASET_KEY)
    setCurrentDatasetIdState(id)
  }, [])

  const dismissToast = useCallback((id: number) => {
    setToasts((t) => t.filter((x) => x.id !== id))
  }, [])

  const toast = useCallback(
    (kind: Toast['kind'], message: string) => {
      const id = ++toastId
      setToasts((t) => [...t, { id, kind, message }])
      window.setTimeout(() => dismissToast(id), 4500)
    },
    [dismissToast],
  )

  const logActivity = useCallback((text: string) => {
    setActivity((prev) => {
      const item: ActivityItem = { id: ++activityId + Date.now(), text, at: new Date().toISOString() }
      const next = [item, ...prev].slice(0, 50)
      try {
        localStorage.setItem(ACTIVITY_KEY, JSON.stringify(next))
      } catch {
        /* storage full — ignore */
      }
      return next
    })
  }, [])

  useEffect(() => {
    // Keep activity ids unique across reloads
    activityId = Date.now() % 100000
  }, [])

  const value = useMemo(
    () => ({
      user,
      signIn,
      signOut,
      currentDatasetId,
      setCurrentDatasetId,
      toasts,
      toast,
      dismissToast,
      activity,
      logActivity,
      authReady,
    }),
    [user, signIn, signOut, currentDatasetId, setCurrentDatasetId, toasts, toast, dismissToast, activity, logActivity, authReady],
  )

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreCtx)
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>')
  return ctx
}

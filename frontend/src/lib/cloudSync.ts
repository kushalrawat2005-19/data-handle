// DATA HANDLE — cloud sync consent + toggle (v2.0.0).
// Cloud sync is OFF by default. Nothing is written to Firestore until the
// user explicitly enables it in Settings AND confirms the consent dialog.
// Disabling it again stops all future syncs (already-synced documents stay
// in Firestore until the user deletes them from the Firebase Console).
// Demo Mode can never enable sync: it requires a Firebase user.

import { firebaseConfigured } from './firebase'

const KEY = 'dh_cloud_sync_enabled'

export function isCloudSyncEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) === '1' && firebaseConfigured
  } catch {
    return false
  }
}

/** Enable sync. `consented` must come from an explicit user confirmation. */
export function enableCloudSync(consented: boolean): boolean {
  if (!consented) return false
  if (!firebaseConfigured) return false
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    return false
  }
  return true
}

export function disableCloudSync(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

/** Throw unless sync is enabled — guards every firestore.ts call site. */
export function requireCloudSync(): void {
  if (!isCloudSyncEnabled()) {
    throw new Error(
      'Cloud sync is off. Enable it in Settings (with explicit consent) to sync to Firestore.',
    )
  }
}

export const CLOUD_SYNC_CONSENT_TEXT =
  'Cloud sync stores project metadata, dashboard layouts, dataset metadata ' +
  '(name, row count, column names — never file contents or raw rows), ' +
  'analysis history and ML model metadata in your Firebase project, ' +
  'visible only to your account. Turn it off any time in Settings.'

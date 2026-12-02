// DATA HANDLE — optional Cloud Storage uploads (v2.0.0).
// Reports/backups ONLY, only after an explicit per-upload consent from the
// user, and only under users/{uid}/... (rules in firebase/storage.rules
// enforce owner-only access and a 50 MB cap). Dataset files are never
// uploaded by this module. Every call throws when Firebase is not
// configured; the 50 MB cap is also enforced client-side before uploading.

import { getStorage, ref, uploadBytesResumable } from 'firebase/storage'
import { getApps, initializeApp } from 'firebase/app'
import { firebaseConfigured, firebaseConfig } from './firebase'

export const MAX_STORAGE_UPLOAD_BYTES = 50 * 1024 * 1024

function storage() {
  if (!firebaseConfigured) throw new Error('Firebase is not configured — Storage upload is unavailable.')
  const existing = getApps().find((a) => a.name === 'dh-storage')
  const app = existing ?? initializeApp(firebaseConfig, 'dh-storage')
  return getStorage(app)
}

export interface UploadProgress {
  bytesTransferred: number
  totalBytes: number
  percent: number
}

/**
 * Upload a report/backup file to users/{uid}/reports/{filename} (or
 * users/{uid}/backups/{filename} when kind is 'backup').
 * `consented` must be true — the caller must have asked the user for this
 * specific upload. `onProgress` receives resumable-upload progress.
 * Returns the storage path (not a public URL — files are private).
 */
export async function uploadToCloud(
  uid: string,
  file: File,
  opts: { kind: 'report' | 'backup'; consented: boolean; onProgress?: (p: UploadProgress) => void },
): Promise<string> {
  if (!opts.consented) throw new Error('Upload cancelled: per-upload consent was not given.')
  if (!uid) throw new Error('Upload requires a signed-in Firebase user.')
  if (file.size > MAX_STORAGE_UPLOAD_BYTES) {
    throw new Error(`File exceeds the 50 MB Cloud Storage limit (${(file.size / 1024 / 1024).toFixed(1)} MB).`)
  }
  const safeName = file.name.replace(/[^A-Za-z0-9._-]+/g, '_') || 'file'
  const path = `users/${uid}/${opts.kind === 'report' ? 'reports' : 'backups'}/${Date.now()}-${safeName}`
  const task = uploadBytesResumable(ref(storage(), path), file)
  return new Promise<string>((resolve, reject) => {
    task.on(
      'state_changed',
      (snap) => {
        opts.onProgress?.({
          bytesTransferred: snap.bytesTransferred,
          totalBytes: snap.totalBytes,
          percent: snap.totalBytes ? Math.round((snap.bytesTransferred / snap.totalBytes) * 100) : 0,
        })
      },
      (err) => reject(new Error(`Cloud Storage upload failed: ${err.message}`)),
      () => resolve(path),
    )
  })
}

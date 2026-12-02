// DATA HANDLE — real Firebase Auth, gated on environment variables.
// NEVER hardcode keys here. If any VITE_FIREBASE_* variable is missing,
// firebaseConfigured is false and auth falls back to Demo Mode (localStorage).
// Copy frontend/.env.example to frontend/.env and fill in the values from
// the Firebase Console to enable real sign-in.

import { initializeApp } from 'firebase/app'
import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
} from 'firebase/auth'
import type { Auth, User } from 'firebase/auth'

const env = import.meta.env

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || '',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: env.VITE_FIREBASE_APP_ID || '',
}

const requiredKeys = [
  'apiKey',
  'authDomain',
  'projectId',
  'storageBucket',
  'messagingSenderId',
  'appId',
] as const

export const firebaseConfigured: boolean = requiredKeys.every(
  (k) => firebaseConfig[k].trim().length > 0,
)

export const missingFirebaseKeys: string[] = requiredKeys.filter(
  (k) => !firebaseConfig[k].trim(),
)

/** Which Firebase services are available in this build. */
export const firebaseStatus = {
  configured: firebaseConfigured,
  missingKeys: missingFirebaseKeys,
  projectId: firebaseConfig.projectId || null,
  mode: firebaseConfigured ? ('firebase' as const) : ('demo' as const),
}

let auth: Auth | null = null
if (firebaseConfigured) {
  const app = initializeApp(firebaseConfig)
  auth = getAuth(app)
}

export { auth }

/** Subscribe to Firebase auth state. No-op (returns a no-op unsubscribe) when not configured. */
export function subscribeToAuth(cb: (user: User | null) => void): () => void {
  if (!auth) return () => undefined
  return onAuthStateChanged(auth, cb)
}

/** Map Firebase Auth error codes to plain-English messages. Never surface the raw code alone. */
export function friendlyAuthError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code || ''
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.'
    case 'auth/wrong-password':
      return 'The password is incorrect. Please try again.'
    case 'auth/user-not-found':
      return 'No account found for this email. Check the address or create an account.'
    case 'auth/invalid-email':
      return 'That email address does not look valid.'
    case 'auth/weak-password':
      return 'Password is too weak — use at least 6 characters.'
    case 'auth/network-request-failed':
      return 'Network error — check your internet connection and try again.'
    case 'auth/too-many-requests':
      return 'Too many sign-in attempts. Please wait a while and try again.'
    case 'auth/invalid-credential':
      return 'Email or password is incorrect. Please try again.'
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact support.'
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled for this project. Enable it in the Firebase Console.'
    default: {
      const msg = (err as Error | null)?.message
      return msg ? msg : 'Sign-in failed. Please try again.'
    }
  }
}

export interface FirebaseAuthUser {
  uid: string
  email: string
  displayName: string
  /** True once the user has clicked the verification link in their inbox. */
  emailVerified: boolean
}

function toAuthUser(user: User): FirebaseAuthUser {
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || user.email?.split('@')[0] || 'User',
    emailVerified: user.emailVerified,
  }
}

export async function signUpWithEmail(name: string, email: string, password: string): Promise<FirebaseAuthUser> {
  if (!auth) throw new Error('Firebase is not configured — use Demo Mode.')
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password)
    if (name.trim()) await updateProfile(cred.user, { displayName: name.trim() })
    // v2.0.0: send the verification email at sign-up. The app never blocks
    // on verification (Demo Mode has no email at all), but Auth/Settings
    // show the unverified state until the user clicks the link.
    try {
      await sendEmailVerification(cred.user)
    } catch {
      /* verification email is best-effort — account creation already succeeded */
    }
    return toAuthUser(cred.user)
  } catch (e) {
    throw new Error(friendlyAuthError(e))
  }
}

/** Re-send the verification email to the currently signed-in user. */
export async function sendVerificationEmail(): Promise<void> {
  if (!auth?.currentUser) throw new Error('No Firebase user is signed in.')
  try {
    await sendEmailVerification(auth.currentUser)
  } catch (e) {
    throw new Error(friendlyAuthError(e))
  }
}

/** Reload the Firebase user and report the current email-verified state. */
export async function refreshEmailVerified(): Promise<boolean> {
  if (!auth?.currentUser) return false
  await auth.currentUser.reload()
  return auth.currentUser.emailVerified
}

export async function signInWithEmail(email: string, password: string): Promise<FirebaseAuthUser> {
  if (!auth) throw new Error('Firebase is not configured — use Demo Mode.')
  try {
    const cred = await signInWithEmailAndPassword(auth, email, password)
    return toAuthUser(cred.user)
  } catch (e) {
    throw new Error(friendlyAuthError(e))
  }
}

export async function signOutFirebase(): Promise<void> {
  if (!auth) return
  try {
    await firebaseSignOut(auth)
  } catch {
    /* ignore — session is being cleared locally anyway */
  }
}

export async function sendPasswordReset(email: string): Promise<void> {
  if (!auth) throw new Error('Firebase is not configured — use Demo Mode.')
  try {
    await sendPasswordResetEmail(auth, email)
  } catch (e) {
    throw new Error(friendlyAuthError(e))
  }
}

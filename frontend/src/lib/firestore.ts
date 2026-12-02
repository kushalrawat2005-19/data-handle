// DATA HANDLE — Firestore cloud sync (v2.0.0).
// User-scoped only: every document lives under users/{uid}/... and the
// rules in firebase/firestore.rules enforce owner == request.auth.uid.
// Only METADATA is ever synced — dataset file contents, raw rows and
// model binaries never leave the machine through this module.
// Every function throws when Firebase is not configured; callers must
// check firebaseConfigured first and respect the cloud-sync toggle
// (src/lib/cloudSync.ts, default OFF) before calling anything here.

import { getFirestore } from 'firebase/firestore'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore'
import { firebaseConfigured, firebaseConfig } from './firebase'
import { getApps, initializeApp } from 'firebase/app'

/** One named secondary app, created once (initializeApp throws if the name exists). */
function app() {
  const existing = getApps().find((a) => a.name === 'dh-firestore')
  return existing ?? initializeApp(firebaseConfig, 'dh-firestore')
}

function db() {
  if (!firebaseConfigured) throw new Error('Firebase is not configured — cloud sync is unavailable.')
  return getFirestore(app())
}

function userDoc(uid: string, coll: string, id: string) {
  return doc(db(), 'users', uid, coll, id)
}

export interface CloudProjectMeta {
  id: string
  name: string
  description?: string
  dataset_id?: string | null
  updated_at?: unknown
}

export interface CloudDatasetMeta {
  id: string
  name: string
  rows: number
  columns: string[]
  source?: string
  updated_at?: unknown
}

export interface CloudModelMeta {
  model_id: string
  task?: string
  model?: string
  target?: string | null
  features?: string[]
  updated_at?: unknown
}

export interface AnalysisHistoryEntry {
  id: string
  kind: string // e.g. 'eda' | 'ml_train' | 'report' | 'sql'
  dataset_id?: string | null
  summary: string
  created_at?: unknown
}

/** Save/load the user's profile document (users/{uid}). */
export async function saveUserProfile(uid: string, profile: { name: string; email: string }) {
  await setDoc(doc(db(), 'users', uid), { ...profile, updated_at: serverTimestamp() }, { merge: true })
}

export async function loadUserProfile(uid: string): Promise<Record<string, unknown> | null> {
  const snap = await getDoc(doc(db(), 'users', uid))
  return snap.exists() ? (snap.data() as Record<string, unknown>) : null
}

/** Project metadata (never the dataset file). */
export async function saveProjectMeta(uid: string, project: CloudProjectMeta) {
  await setDoc(userDoc(uid, 'projects', project.id), { ...project, owner: uid, updated_at: serverTimestamp() }, { merge: true })
}

export async function listProjectMeta(uid: string): Promise<CloudProjectMeta[]> {
  const snap = await getDocs(collection(db(), 'users', uid, 'projects'))
  return snap.docs.map((d) => d.data() as CloudProjectMeta)
}

export async function deleteProjectMeta(uid: string, projectId: string) {
  await deleteDoc(userDoc(uid, 'projects', projectId))
}

/** Dataset METADATA only (name/rows/columns) — never file contents. */
export async function saveDatasetMeta(uid: string, meta: CloudDatasetMeta) {
  await setDoc(userDoc(uid, 'datasets', meta.id), { ...meta, owner: uid, updated_at: serverTimestamp() }, { merge: true })
}

export async function listDatasetMeta(uid: string): Promise<CloudDatasetMeta[]> {
  const snap = await getDocs(collection(db(), 'users', uid, 'datasets'))
  return snap.docs.map((d) => d.data() as CloudDatasetMeta)
}

/** Dashboards (layout + chart config, no raw data). */
export async function saveDashboard(uid: string, id: string, data: Record<string, unknown>) {
  await setDoc(userDoc(uid, 'dashboards', id), { ...data, owner: uid, updated_at: serverTimestamp() }, { merge: true })
}

export async function listDashboards(uid: string): Promise<Record<string, unknown>[]> {
  const snap = await getDocs(collection(db(), 'users', uid, 'dashboards'))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

/** Analysis history (EDA/ML/report summaries). */
export async function saveAnalysisHistory(uid: string, entry: AnalysisHistoryEntry) {
  await setDoc(userDoc(uid, 'history', entry.id), { ...entry, owner: uid, created_at: serverTimestamp() }, { merge: true })
}

export async function listAnalysisHistory(uid: string): Promise<AnalysisHistoryEntry[]> {
  const snap = await getDocs(collection(db(), 'users', uid, 'history'))
  return snap.docs.map((d) => d.data() as AnalysisHistoryEntry)
}

/** ML model METADATA only (metrics, features) — never the .joblib binary. */
export async function saveModelMeta(uid: string, meta: CloudModelMeta) {
  await setDoc(userDoc(uid, 'models', meta.model_id), { ...meta, owner: uid, updated_at: serverTimestamp() }, { merge: true })
}

export async function listModelMeta(uid: string): Promise<CloudModelMeta[]> {
  const snap = await getDocs(collection(db(), 'users', uid, 'models'))
  return snap.docs.map((d) => d.data() as CloudModelMeta)
}

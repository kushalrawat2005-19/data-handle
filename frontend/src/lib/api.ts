// DATA HANDLE — typed API client for the local FastAPI backend.
// Backend runs at http://127.0.0.1:8000 (spawned by Electron in production).
// Every call handles "backend down" gracefully: callers get a friendly
// ApiError and can fall back to demo/offline UI instead of crashing.
//
// Types below mirror backend/app/main.py + models.py + engines.py EXACTLY.
// Do not add fields the backend does not return; do not call endpoints
// the backend does not define (see the throwing stubs at the bottom).

export const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined) || 'http://127.0.0.1:8000'

export class ApiError extends Error {
  status?: number
  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export function isBackendDown(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.message.includes('Backend is not reachable') || err.status === 0)
  )
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(init.headers || {}) },
    })
  } catch {
    throw new ApiError(
      'Backend is not reachable at ' + API_BASE + '. Start the backend (python backend/run.py) or use Demo Mode.',
      0,
    )
  }
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      detail = body.detail || body.message || detail
    } catch {
      /* keep statusText */
    }
    throw new ApiError(`Request failed (${res.status}): ${detail}`, res.status)
  }
  // 204 / empty body
  const text = await res.text()
  return (text ? JSON.parse(text) : null) as T
}

/* ---------- Types (mirror backend/app/engines.py + storage.py) ---------- */

export interface Dataset {
  id: string
  name: string
  rows: number
  columns: string[]
  source?: string
  format?: string
  created_at?: string
}

export interface ColumnDetail {
  dtype: string
  missing: number
  missing_pct: number
  unique: number
  mean?: number | null
  median?: number | null
  mode?: number | string | null
  variance?: number | null
  std?: number | null
  min?: number | null
  max?: number | null
  skewness?: number | null
  kurtosis?: number | null
  q1?: number | null
  q3?: number | null
  top_values?: { value: string; count: number }[]
  distribution?: { bin: string; count: number }[]
}

export interface ProfileResponse {
  rows: number
  columns: number
  column_names: string[]
  dtypes: Record<string, string>
  duplicate_rows: number
  total_missing: number
  columns_detail: Record<string, ColumnDetail>
  correlation: Record<string, Record<string, number>>
}

export interface PreviewResponse {
  rows: Record<string, unknown>[]
  columns: string[]
  total_rows: number
}

export type CleanStrategy =
  | 'drop_duplicates'
  | 'fill_mean'
  | 'fill_median'
  | 'fill_mode'
  | 'fill_zero'
  | 'drop_nulls'
  | 'remove_outliers_iqr'
  | 'normalize'
  | 'standardize'
  | 'convert_types'

export interface CleanResult {
  strategy: CleanStrategy
  before: { rows: number; missing: number; duplicates: number }
  after: { rows: number; missing: number; duplicates: number }
  detail: Record<string, unknown>
  rows: number
  columns: string[]
}

export interface EdaResponse {
  profile: ProfileResponse
  insights: string[]
  recommendations: string[]
}

export type ChartType = 'bar' | 'line' | 'pie' | 'scatter' | 'histogram' | 'box' | 'heatmap'

export interface VisualizeRequest {
  chart_type: ChartType
  x?: string
  y?: string
  group_by?: string
  bins?: number
}

export interface VisualizeResponse {
  chart_type: ChartType
  x?: string | string[]
  y?: string | string[]
  group_by?: string | null
  labels?: string[]
  // flat for bar/line/pie, 2-D matrix for heatmap (backend reuses the key)
  values?: (number | null)[] | number[][]
  points?: { x: number | null; y: number | null }[]
  bins?: number[]
  counts?: number[]
  series?: { group: string; min: number | null; q1: number | null; median: number | null; q3: number | null; max: number | null }[]
  [key: string]: unknown
}

export type MlTask = 'classification' | 'regression' | 'clustering'
export type MlModelName = 'logistic' | 'linear' | 'tree' | 'forest' | 'kmeans'

export interface TrainRequest {
  dataset_id: string
  target?: string
  features?: string[]
  task: MlTask
  model: MlModelName
  test_size?: number
}

export interface TrainResult {
  task: MlTask
  model: MlModelName
  model_id: string
  target?: string | null
  features: string[]
  // classification (flat, NOT nested under `metrics`)
  accuracy?: number
  precision?: number
  recall?: number
  f1?: number
  confusion_matrix?: number[][]
  confusion_labels?: string[]
  // regression (flat)
  r2?: number
  mae?: number
  rmse?: number
  feature_importances?: { feature: string; importance: number }[]
  // clustering
  cluster_sizes?: Record<string, number>
  inertia?: number
  [key: string]: unknown
}

export interface MlModel {
  model_id: string
  task?: MlTask
  model?: MlModelName
  features?: string[]
  target?: string | null
  classes?: string[]
  [key: string]: unknown
}

export interface Project {
  id: string
  name: string
  description?: string
  dataset_id?: string | null
  created_at?: string
}

export interface ForecastResponse {
  date_col: string
  value_col: string
  periods: number
  method?: string
  slope_per_day: number
  intercept?: number
  r2: number
  fitted: { date: string; actual: number; fitted: number }[]
  forecast: { date: string; forecast: number }[]
}

export interface AnomalyResponse {
  columns: string[]
  n_anomalies: number
  anomaly_rate: number
  anomaly_rows: Record<string, unknown>[]
}

export interface SegmentResponse {
  features: string[]
  n_clusters: number
  sizes: Record<string, number>
  centroids: Record<string, number>[]
  inertia: number
  labels: number[]
}

export interface InsightsResponse {
  insights: string[]
  recommendations: string[]
  chart_suggestions: { chart: string; x?: string; y?: string; reason: string }[]
  answer?: string
  column?: string
}

export interface SqlResponse {
  columns: string[]
  rows: unknown[][]
  row_count: number
}

export interface ReportResponse {
  filename: string
  format: string
  path: string
  download_url: string
  note?: string
}

/* ---------- Health ---------- */

export async function checkHealth(): Promise<{ status: string; version?: string } | null> {
  try {
    return await request('/health')
  } catch {
    return null
  }
}

/* ---------- Datasets ---------- */

export async function listDatasets(): Promise<Dataset[]> {
  const res = await request<{ datasets: Dataset[] }>('/datasets')
  return res.datasets
}

export async function uploadDataset(file: File): Promise<Dataset> {
  const form = new FormData()
  form.append('file', file)
  return request<Dataset>('/upload', { method: 'POST', body: form })
}

export async function uploadCsvText(filename: string, csvText: string): Promise<Dataset> {
  const form = new FormData()
  form.append('file', new File([csvText], filename, { type: 'text/csv' }))
  return request<Dataset>('/upload', { method: 'POST', body: form })
}

export const previewDataset = (id: string, limit = 50) =>
  request<PreviewResponse>(`/datasets/${id}/preview?limit=${limit}`)

export const profileDataset = (id: string) =>
  request<ProfileResponse>(`/datasets/${id}/profile`)

/* ---------- Cleaning ---------- */

export const cleanDataset = (id: string, body: { strategy: CleanStrategy }) =>
  request<CleanResult>(`/datasets/${id}/clean`, {
    method: 'POST',
    body: JSON.stringify(body),
  })

export const undoClean = (id: string) =>
  request<{ status: string; rows: number }>(`/datasets/${id}/undo`, { method: 'POST' })

/* ---------- EDA / Visualize ---------- */

export const getEda = (id: string, target?: string) =>
  request<EdaResponse>(`/datasets/${id}/eda`, {
    method: 'POST',
    body: JSON.stringify(target ? { target } : {}),
  })

export const visualize = (datasetId: string, req: VisualizeRequest) =>
  request<VisualizeResponse>(`/datasets/${datasetId}/visualize`, {
    method: 'POST',
    body: JSON.stringify(req),
  })

/* ---------- ML ---------- */

export const trainModel = (req: TrainRequest) =>
  request<TrainResult>('/ml/train', {
    method: 'POST',
    body: JSON.stringify(req),
  })

export async function listModels(): Promise<MlModel[]> {
  const res = await request<{ models: MlModel[] }>('/ml/models')
  return res.models
}

export const predict = (modelId: string, rows: Record<string, unknown>[]) =>
  request<{ model_id: string; predictions: unknown[] }>('/ml/predict', {
    method: 'POST',
    body: JSON.stringify({ model_id: modelId, rows }),
  })

/* ---------- Predictive analytics ---------- */

export const forecast = (datasetId: string, dateCol: string, valueCol: string, periods = 12) =>
  request<ForecastResponse>('/predict/forecast', {
    method: 'POST',
    body: JSON.stringify({ dataset_id: datasetId, date_col: dateCol, value_col: valueCol, periods }),
  })

export const detectAnomalies = (datasetId: string, columns: string[] = [], contamination = 0.05) =>
  request<AnomalyResponse>('/predict/anomaly', {
    method: 'POST',
    body: JSON.stringify({ dataset_id: datasetId, columns, contamination }),
  })

export const segment = (datasetId: string, features: string[], nClusters = 3) =>
  request<SegmentResponse>('/predict/segment', {
    method: 'POST',
    body: JSON.stringify({ dataset_id: datasetId, features, n_clusters: nClusters }),
  })

/* ---------- Insights ---------- */

export const getInsights = (datasetId: string, target?: string) =>
  request<InsightsResponse>('/insights', {
    method: 'POST',
    body: JSON.stringify({ dataset_id: datasetId, ...(target ? { target } : {}) }),
  })

export const askInsight = (datasetId: string, question: string) =>
  request<InsightsResponse>('/insights', {
    method: 'POST',
    body: JSON.stringify({ dataset_id: datasetId, question }),
  })

/* ---------- SQL ---------- */

export const runSql = (sql: string, datasetId?: string) =>
  request<SqlResponse>('/sql/query', {
    method: 'POST',
    body: JSON.stringify({ sql, ...(datasetId ? { dataset_id: datasetId } : {}) }),
  })

/* ---------- Reports ---------- */

export interface ReportRequest {
  dataset_id: string
  title?: string
  format: 'pdf' | 'excel' | 'csv'
}

export const generateReport = (req: ReportRequest) =>
  request<ReportResponse>('/reports', {
    method: 'POST',
    body: JSON.stringify(req),
  })

export function reportDownloadUrl(filename: string): string {
  return `${API_BASE}/reports/${filename}`
}

/* ---------- Projects ---------- */

export async function listProjects(): Promise<Project[]> {
  const res = await request<{ projects: Project[] }>('/projects')
  return res.projects
}

export const createProject = (name: string, description = '', datasetId?: string) =>
  request<Project>('/projects', {
    method: 'POST',
    body: JSON.stringify({ name, description, dataset_id: datasetId || null }),
  })

export const getProject = (id: string) => request<Project>(`/projects/${id}`)

export const deleteProject = (id: string) =>
  request<{ status: string; id: string }>(`/projects/${id}`, { method: 'DELETE' })

/* ---------- Jobs (v2.0.0 background jobs) ---------- */

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'

export interface Job {
  job_id: string
  kind: string
  status: JobStatus
  progress: number
  result?: Record<string, unknown> | null
  error?: string | null
  retries: number
  created_at?: string
  updated_at?: string
}

export const createJob = (kind: 'ml_train' | 'report', payload: Record<string, unknown>) =>
  request<{ job_id: string; status: JobStatus; kind: string }>('/jobs', {
    method: 'POST',
    body: JSON.stringify({ kind, payload }),
  })

export const getJob = (jobId: string) => request<Job>(`/jobs/${jobId}`)

export const listJobs = async (): Promise<Job[]> => {
  const res = await request<{ jobs: Job[] }>('/jobs')
  return res.jobs
}

export const cancelJob = (jobId: string) =>
  request<{ job_id: string; status: JobStatus }>(`/jobs/${jobId}/cancel`, { method: 'POST' })

/* ---------- Optional Firebase Admin verification ---------- */

export const verifyIdToken = (idToken: string) =>
  request<{ uid: string; email: string; email_verified: boolean }>('/auth/verify', {
    method: 'POST',
    body: JSON.stringify({ id_token: idToken }),
  })

export const authStatus = () =>
  request<{ firebase_admin: { available: boolean; reason?: string } }>('/auth/status')

/* ---------- Not supported by the backend ---------- */
// These endpoints do not exist in backend/app/main.py. They throw a clear
// error instead of calling a non-existent route.

export function getDataset(_id: string): never {
  throw new Error('GET /datasets/{id} is not supported by the backend — use listDatasets() instead.')
}

export function deleteDataset(_id: string): never {
  throw new Error('DELETE /datasets/{id} is not supported by the backend — datasets cannot be deleted via the API.')
}

export function getModel(_id: string): never {
  throw new Error('GET /ml/models/{id} is not supported by the backend — use listModels() instead.')
}

export function updateProject(_id: string, _patch: Partial<Project>): never {
  throw new Error('PUT /projects/{id} is not supported by the backend — projects cannot be edited; delete and recreate instead.')
}

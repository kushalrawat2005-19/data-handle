import { useEffect, useState } from 'react'
import DatasetPicker from '../components/DatasetPicker'
import EmptyState from '../components/EmptyState'
import StatCard from '../components/StatCard'
import { cleanDataset, profileDataset, undoClean } from '../lib/api'
import type { CleanResult, CleanStrategy, ColumnDetail } from '../lib/api'
import { useStore } from '../lib/store'

const STRATEGIES: { value: CleanStrategy; label: string }[] = [
  { value: 'drop_duplicates', label: 'Remove duplicate rows' },
  { value: 'fill_mean', label: 'Fill missing values with mean' },
  { value: 'fill_median', label: 'Fill missing values with median' },
  { value: 'fill_mode', label: 'Fill missing values with mode' },
  { value: 'fill_zero', label: 'Fill missing values with zero' },
  { value: 'drop_nulls', label: 'Drop rows with missing values' },
  { value: 'remove_outliers_iqr', label: 'Remove outliers (IQR rule)' },
  { value: 'normalize', label: 'Normalize numeric columns (0–1)' },
  { value: 'standardize', label: 'Standardize numeric columns (z-score)' },
  { value: 'convert_types', label: 'Convert column types automatically' },
]

interface ColumnProfileRow extends ColumnDetail {
  name: string
}

export default function DataCleaning() {
  const { currentDatasetId, toast, logActivity } = useStore()
  const [profile, setProfile] = useState<ColumnProfileRow[]>([])
  const [totalRows, setTotalRows] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [running, setRunning] = useState(false)
  const [strategy, setStrategy] = useState<CleanStrategy>('fill_median')
  const [lastResult, setLastResult] = useState<CleanResult | null>(null)
  const [canUndo, setCanUndo] = useState(false)

  const loadProfile = () => {
    if (!currentDatasetId) return
    setLoading(true)
    profileDataset(currentDatasetId)
      .then((p) => {
        // Backend returns columns_detail as a dict keyed by column name.
        setProfile(Object.entries(p.columns_detail).map(([name, detail]) => ({ name, ...detail })))
        setTotalRows(p.rows)
      })
      .catch((e: Error) => toast('error', e.message))
      .finally(() => setLoading(false))
  }

  useEffect(loadProfile, [currentDatasetId]) // eslint-disable-line react-hooks/exhaustive-deps

  const totalMissing = profile.reduce((s, c) => s + (Number(c.missing) || 0), 0)

  const runClean = async () => {
    if (!currentDatasetId) return
    setRunning(true)
    try {
      // Backend accepts exactly one strategy per call.
      const res = await cleanDataset(currentDatasetId, { strategy })
      setLastResult(res)
      setCanUndo(true)
      toast('success', 'Cleaning applied.')
      logActivity(`Cleaned dataset (${STRATEGIES.find((s) => s.value === strategy)?.label})`)
      loadProfile()
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Cleaning failed.')
    } finally {
      setRunning(false)
    }
  }

  const runUndo = async () => {
    if (!currentDatasetId) return
    try {
      await undoClean(currentDatasetId)
      setCanUndo(false)
      setLastResult(null)
      toast('success', 'Last cleaning step undone.')
      logActivity('Undid last cleaning step')
      loadProfile()
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Undo failed.')
    }
  }

  if (!currentDatasetId) {
    return <EmptyState title="No dataset selected" description="Pick a dataset to clean it." />
  }

  return (
    <div className="space-y-4">
      <DatasetPicker />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Rows" value={totalRows != null ? totalRows.toLocaleString() : '—'} />
        <StatCard label="Columns" value={String(profile.length)} />
        <StatCard label="Missing values" value={totalMissing.toLocaleString()} />
        <StatCard label="Columns with missing" value={String(profile.filter((c) => (Number(c.missing) || 0) > 0).length)} />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Cleaning options</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Strategy (one per run)</label>
            <select value={strategy} onChange={(e) => setStrategy(e.target.value as CleanStrategy)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none">
              {STRATEGIES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-500">
              The backend applies a single strategy per call — run again with another strategy for a second step.
            </p>
          </div>
        </div>
        <div className="mt-4 flex gap-2">
          <button onClick={runClean} disabled={running || loading} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {running ? 'Cleaning…' : 'Apply cleaning'}
          </button>
          <button onClick={runUndo} disabled={!canUndo} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
            Undo last step
          </button>
        </div>
      </div>

      {lastResult && (
        <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
          <p className="font-semibold">Before / after — {STRATEGIES.find((s) => s.value === lastResult.strategy)?.label || lastResult.strategy}</p>
          <p>
            Rows: {lastResult.before.rows.toLocaleString()} → {lastResult.after.rows.toLocaleString()}
          </p>
          <p>
            Missing values: {lastResult.before.missing.toLocaleString()} → {lastResult.after.missing.toLocaleString()}
          </p>
          <p>
            Duplicate rows: {lastResult.before.duplicates.toLocaleString()} → {lastResult.after.duplicates.toLocaleString()}
          </p>
          {Object.keys(lastResult.detail).length > 0 && (
            <p className="mt-1 text-green-700">{JSON.stringify(lastResult.detail)}</p>
          )}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Column quality</h2>
        {loading ? (
          <p className="text-sm text-slate-500">Loading profile…</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2 font-medium text-slate-600">Column</th>
                <th className="px-3 py-2 font-medium text-slate-600">Type</th>
                <th className="px-3 py-2 font-medium text-slate-600">Missing</th>
                <th className="px-3 py-2 font-medium text-slate-600">Missing %</th>
                <th className="px-3 py-2 font-medium text-slate-600">Unique</th>
              </tr>
            </thead>
            <tbody>
              {profile.map((c) => (
                <tr key={c.name} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-medium text-slate-800">{c.name}</td>
                  <td className="px-3 py-2 text-slate-600">{c.dtype}</td>
                  <td className="px-3 py-2 text-slate-600">{c.missing}</td>
                  <td className="px-3 py-2 text-slate-600">{c.missing_pct}%</td>
                  <td className="px-3 py-2 text-slate-600">{c.unique}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

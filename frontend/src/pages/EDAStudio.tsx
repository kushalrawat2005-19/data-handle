import { useEffect, useState } from 'react'
import { Lightbulb, ListChecks } from 'lucide-react'
import DatasetPicker from '../components/DatasetPicker'
import EmptyState from '../components/EmptyState'
import StatCard from '../components/StatCard'
import Skeleton from '../components/Skeleton'
import { getEda } from '../lib/api'
import type { EdaResponse } from '../lib/api'
import { useStore } from '../lib/store'

function corrColor(v: number): string {
  const a = Math.abs(v)
  if (a >= 0.7) return 'bg-blue-600 text-white'
  if (a >= 0.4) return 'bg-blue-200 text-blue-900'
  if (a >= 0.2) return 'bg-blue-50 text-slate-700'
  return 'bg-white text-slate-500'
}

export default function EDAStudio() {
  const { currentDatasetId, toast } = useStore()
  const [eda, setEda] = useState<EdaResponse | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!currentDatasetId) {
      setEda(null)
      return
    }
    setLoading(true)
    getEda(currentDatasetId)
      .then(setEda)
      .catch((e: Error) => toast('error', e.message))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDatasetId])

  if (!currentDatasetId) {
    return <EmptyState title="No dataset selected" description="Pick a dataset to explore its statistics." />
  }

  const detail = eda?.profile.columns_detail || {}
  const detailEntries = Object.entries(detail)
  const corr = eda?.profile.correlation || {}
  const corrCols = Object.keys(corr)

  return (
    <div className="space-y-4">
      <DatasetPicker />
      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : !eda ? (
        <EmptyState title="No EDA results" description="The backend could not compute statistics for this dataset." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Rows" value={eda.profile.rows.toLocaleString()} />
            <StatCard label="Columns" value={String(eda.profile.columns)} />
            <StatCard label="Duplicate rows" value={String(eda.profile.duplicate_rows)} />
            <StatCard label="Total missing" value={String(eda.profile.total_missing)} />
          </div>

          {detailEntries.length > 0 && (
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {detailEntries.slice(0, 8).map(([name, d]) => (
                <StatCard
                  key={name}
                  label={name}
                  value={d.mean != null ? `Mean ${Number(d.mean).toFixed(2)}` : `${d.unique} unique`}
                  sub={
                    d.mean != null
                      ? `Min ${d.min} · Max ${d.max}${d.std != null ? ` · Std ${Number(d.std).toFixed(2)}` : ''}`
                      : d.missing > 0
                        ? `Missing: ${d.missing} (${d.missing_pct}%)`
                        : `Type: ${d.dtype}`
                  }
                />
              ))}
            </div>
          )}

          {corrCols.length > 1 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Correlation matrix</h2>
              <div className="overflow-x-auto">
                <table className="text-center text-xs">
                  <thead>
                    <tr>
                      <th className="px-2 py-1 text-left text-slate-500" />
                      {corrCols.map((c) => (
                        <th key={c} className="max-w-24 truncate px-2 py-1 font-medium text-slate-600">{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {corrCols.map((r) => (
                      <tr key={r}>
                        <td className="max-w-24 truncate px-2 py-1 text-left font-medium text-slate-700">{r}</td>
                        {corrCols.map((c) => {
                          const v = corr[r]?.[c]
                          return (
                            <td key={c} className={`px-2 py-1.5 ${v == null ? '' : corrColor(v)}`}>
                              {v == null ? '—' : v.toFixed(2)}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {eda.insights.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Lightbulb className="h-4 w-4 text-slate-500" /> Insights
              </h2>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                {eda.insights.map((ins, i) => (
                  <li key={i}>{ins}</li>
                ))}
              </ul>
            </div>
          )}

          {eda.recommendations.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
                <ListChecks className="h-4 w-4 text-slate-500" /> Recommendations
              </h2>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                {eda.recommendations.map((rec, i) => (
                  <li key={i}>{rec}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Column details</h2>
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-2 font-medium text-slate-600">Column</th>
                  <th className="px-3 py-2 font-medium text-slate-600">Type</th>
                  <th className="px-3 py-2 font-medium text-slate-600">Missing</th>
                  <th className="px-3 py-2 font-medium text-slate-600">Unique</th>
                  <th className="px-3 py-2 font-medium text-slate-600">Mean</th>
                  <th className="px-3 py-2 font-medium text-slate-600">Std</th>
                  <th className="px-3 py-2 font-medium text-slate-600">Min</th>
                  <th className="px-3 py-2 font-medium text-slate-600">Max</th>
                </tr>
              </thead>
              <tbody>
                {detailEntries.map(([name, d]) => (
                  <tr key={name} className="border-t border-slate-100">
                    <td className="px-3 py-2 font-medium text-slate-800">{name}</td>
                    <td className="px-3 py-2 text-slate-600">{d.dtype}</td>
                    <td className="px-3 py-2 text-slate-600">{d.missing} ({d.missing_pct}%)</td>
                    <td className="px-3 py-2 text-slate-600">{d.unique}</td>
                    <td className="px-3 py-2 text-slate-600">{d.mean != null ? Number(d.mean).toFixed(2) : '—'}</td>
                    <td className="px-3 py-2 text-slate-600">{d.std != null ? Number(d.std).toFixed(2) : '—'}</td>
                    <td className="px-3 py-2 text-slate-600">{d.min != null ? String(d.min) : '—'}</td>
                    <td className="px-3 py-2 text-slate-600">{d.max != null ? String(d.max) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

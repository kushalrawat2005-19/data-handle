import { useEffect, useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import DatasetPicker from '../components/DatasetPicker'
import ChartCard from '../components/ChartCard'
import DataTable from '../components/DataTable'
import EmptyState from '../components/EmptyState'
import { detectAnomalies, forecast, previewDataset, segment } from '../lib/api'
import type { AnomalyResponse, ForecastResponse, SegmentResponse } from '../lib/api'
import { useStore } from '../lib/store'

export default function PredictiveAnalytics() {
  const { currentDatasetId, toast, logActivity } = useStore()
  const [columns, setColumns] = useState<string[]>([])
  const [dateCol, setDateCol] = useState('')
  const [valueCol, setValueCol] = useState('')
  const [periods, setPeriods] = useState(12)
  const [forecastRes, setForecastRes] = useState<ForecastResponse | null>(null)
  const [anomalyRes, setAnomalyRes] = useState<AnomalyResponse | null>(null)
  const [segmentRes, setSegmentRes] = useState<SegmentResponse | null>(null)
  const [segCols, setSegCols] = useState<string[]>([])
  const [nClusters, setNClusters] = useState(3)
  const [busy, setBusy] = useState('')

  useEffect(() => {
    if (!currentDatasetId) return
    previewDataset(currentDatasetId, 1)
      .then((p) => {
        setColumns(p.columns)
        setDateCol(p.columns[0] || '')
        setValueCol(p.columns[1] || p.columns[0] || '')
        setSegCols(p.columns.slice(0, 2))
      })
      .catch((e: Error) => toast('error', e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDatasetId])

  const runForecast = async () => {
    if (!currentDatasetId) return
    setBusy('forecast')
    try {
      const res = await forecast(currentDatasetId, dateCol, valueCol, periods)
      setForecastRes(res)
      toast('success', `Forecast generated (${res.forecast.length} periods).`)
      logActivity(`Ran forecast on ${valueCol} (${periods} periods)`)
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Forecast failed.')
    } finally {
      setBusy('')
    }
  }

  const runAnomaly = async () => {
    if (!currentDatasetId) return
    setBusy('anomaly')
    try {
      const res = await detectAnomalies(currentDatasetId)
      setAnomalyRes(res)
      toast('success', `Anomaly detection complete — ${res.n_anomalies} anomalies.`)
      logActivity('Ran anomaly detection')
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Anomaly detection failed.')
    } finally {
      setBusy('')
    }
  }

  const runSegment = async () => {
    if (!currentDatasetId) return
    setBusy('segment')
    try {
      const res = await segment(currentDatasetId, segCols, nClusters)
      setSegmentRes(res)
      toast('success', 'Segmentation complete.')
      logActivity(`Segmented data into ${nClusters} clusters`)
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Segmentation failed.')
    } finally {
      setBusy('')
    }
  }

  // Chart data: fitted history (actual vs fitted) + forecast points on the same axis.
  const forecastChartData = forecastRes
    ? [
        ...forecastRes.fitted.map((f) => ({ date: f.date, actual: f.actual, fitted: f.fitted })),
        ...forecastRes.forecast.map((f) => ({ date: f.date, forecast: f.forecast })),
      ]
    : []

  const anomalyRows = anomalyRes?.anomaly_rows || []
  const anomalyCols = anomalyRows.length > 0 ? Object.keys(anomalyRows[0]) : []

  return (
    <div className="space-y-4">
      <DatasetPicker />
      {!currentDatasetId ? (
        <EmptyState title="No dataset selected" description="Pick a dataset to run forecasts, anomaly detection and segmentation." />
      ) : (
        <>
          <ChartCard title="Forecast" subtitle="Linear-trend + seasonal-naive forecast from the backend">
            <div className="mb-3 flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Date column</label>
                <select value={dateCol} onChange={(e) => setDateCol(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none">
                  {columns.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Value column</label>
                <select value={valueCol} onChange={(e) => setValueCol(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none">
                  {columns.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Periods</label>
                <input type="number" min={1} max={60} value={periods} onChange={(e) => setPeriods(Number(e.target.value))} className="w-20 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" />
              </div>
              <button onClick={runForecast} disabled={busy === 'forecast'} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                {busy === 'forecast' ? 'Forecasting…' : 'Run forecast'}
              </button>
            </div>
            {forecastRes ? (
              <>
                <p className="mb-3 text-sm text-slate-600">
                  Method: {forecastRes.method || 'linear trend'} · Slope per day: {forecastRes.slope_per_day.toFixed(4)} · R²:{' '}
                  {forecastRes.r2.toFixed(4)}
                </p>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={forecastChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="actual" stroke="#2563eb" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="fitted" stroke="#16a34a" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="forecast" stroke="#dc2626" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-500">No forecast yet — run one above.</p>
            )}
          </ChartCard>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Anomaly detection</h2>
                <button onClick={runAnomaly} disabled={busy === 'anomaly'} className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                  {busy === 'anomaly' ? 'Detecting…' : 'Detect anomalies'}
                </button>
              </div>
              {!anomalyRes ? (
                <p className="mt-3 text-sm text-slate-500">No anomalies checked yet.</p>
              ) : (
                <div className="mt-3">
                  <p className="mb-2 text-sm text-slate-600">
                    {anomalyRes.n_anomalies} anomalies ({(anomalyRes.anomaly_rate * 100).toFixed(1)}% of rows)
                    {anomalyRes.columns.length > 0 ? ` · columns: ${anomalyRes.columns.join(', ')}` : ''}
                  </p>
                  {anomalyRows.length === 0 ? (
                    <p className="text-sm text-slate-500">No anomalous rows found.</p>
                  ) : (
                    <DataTable columns={anomalyCols} rows={anomalyRows} pageSize={5} />
                  )}
                </div>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Segmentation</h2>
                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-600">Clusters</label>
                  <input type="number" min={2} max={10} value={nClusters} onChange={(e) => setNClusters(Number(e.target.value))} className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
                  <button onClick={runSegment} disabled={busy === 'segment'} className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                    {busy === 'segment' ? 'Segmenting…' : 'Segment'}
                  </button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {columns.map((c) => (
                  <label key={c} className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium ${segCols.includes(c) ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-300 text-slate-600'}`}>
                    <input type="checkbox" className="hidden" checked={segCols.includes(c)} onChange={() => setSegCols((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]))} />
                    {c}
                  </label>
                ))}
              </div>
              {!segmentRes ? (
                <p className="mt-3 text-sm text-slate-500">No segments yet.</p>
              ) : (
                <div className="mt-3 space-y-3">
                  <p className="text-sm text-slate-600">
                    {segmentRes.n_clusters} clusters · Inertia: {segmentRes.inertia.toFixed(2)}
                  </p>
                  <div>
                    <p className="mb-1 text-sm font-medium text-slate-700">Cluster sizes</p>
                    <ul className="space-y-1 text-sm text-slate-700">
                      {Object.entries(segmentRes.sizes).map(([k, v]) => (
                        <li key={k} className="flex justify-between gap-4">
                          <span>Cluster {k}</span>
                          <span className="font-medium">{v} rows</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="mb-1 text-sm font-medium text-slate-700">Centroids</p>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50">
                          <tr>
                            <th className="px-3 py-2 font-medium text-slate-600">Cluster</th>
                            {segmentRes.features.map((f) => (
                              <th key={f} className="px-3 py-2 font-medium text-slate-600">{f}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {segmentRes.centroids.map((cent, i) => (
                            <tr key={i} className="border-t border-slate-100">
                              <td className="px-3 py-2 font-medium text-slate-800">{i}</td>
                              {segmentRes.features.map((f) => (
                                <td key={f} className="px-3 py-2 text-slate-600">
                                  {typeof cent[f] === 'number' ? cent[f].toFixed(2) : String(cent[f] ?? '—')}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

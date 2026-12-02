import { useEffect, useRef, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import DatasetPicker from '../components/DatasetPicker'
import ChartCard from '../components/ChartCard'
import EmptyState from '../components/EmptyState'
import { downloadFile, exportSvgToPng } from '../components/DatasetPicker'
import { previewDataset, visualize } from '../lib/api'
import type { ChartType, VisualizeResponse } from '../lib/api'
import { useStore } from '../lib/store'

const CHART_TYPES: ChartType[] = ['bar', 'line', 'pie', 'scatter', 'histogram', 'box', 'heatmap']
const COLORS = ['#2563eb', '#16a34a', '#dc2626', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#65a30d']

/* ---------------- Real Box Plot (SVG, from backend five-number summary) ---------------- */

function BoxPlotSvg({ series }: { series: NonNullable<VisualizeResponse['series']> }) {
  const W = 720
  const H = 380
  const margin = { top: 24, right: 24, bottom: 48, left: 64 }
  const plotW = W - margin.left - margin.right
  const plotH = H - margin.top - margin.bottom

  const all = series.flatMap((s) => [s.min, s.q1, s.median, s.q3, s.max]).filter((v): v is number => v != null)
  if (all.length === 0) return <p className="text-sm text-slate-500">No box plot data.</p>
  let lo = Math.min(...all)
  let hi = Math.max(...all)
  if (lo === hi) {
    lo -= 1
    hi += 1
  }
  const pad = (hi - lo) * 0.05
  lo -= pad
  hi += pad
  const y = (v: number) => margin.top + plotH - ((v - lo) / (hi - lo)) * plotH
  const slot = plotW / series.length
  const boxW = Math.min(64, slot * 0.5)

  // 5 y-axis ticks
  const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4)

  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="mx-auto max-w-full" role="img" aria-label="Box plot">
      {/* y grid + labels */}
      {ticks.map((t) => (
        <g key={t}>
          <line x1={margin.left} x2={W - margin.right} y1={y(t)} y2={y(t)} stroke="#e2e8f0" />
          <text x={margin.left - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#64748b">
            {Number(t.toFixed(2))}
          </text>
        </g>
      ))}
      {series.map((s, i) => {
        const cx = margin.left + slot * i + slot / 2
        if (s.min == null || s.q1 == null || s.median == null || s.q3 == null || s.max == null) return null
        return (
          <g key={s.group}>
            {/* whisker min–max */}
            <line x1={cx} x2={cx} y1={y(s.min)} y2={y(s.max)} stroke="#334155" strokeWidth={1.5} />
            {/* whisker caps */}
            <line x1={cx - boxW / 2} x2={cx + boxW / 2} y1={y(s.min)} y2={y(s.min)} stroke="#334155" strokeWidth={1.5} />
            <line x1={cx - boxW / 2} x2={cx + boxW / 2} y1={y(s.max)} y2={y(s.max)} stroke="#334155" strokeWidth={1.5} />
            {/* box Q1–Q3 */}
            <rect
              x={cx - boxW / 2}
              y={y(s.q3)}
              width={boxW}
              height={Math.max(1, y(s.q1) - y(s.q3))}
              fill="#dbeafe"
              stroke="#2563eb"
              strokeWidth={1.5}
            />
            {/* median */}
            <line x1={cx - boxW / 2} x2={cx + boxW / 2} y1={y(s.median)} y2={y(s.median)} stroke="#dc2626" strokeWidth={2} />
            {/* group label + values */}
            <text x={cx} y={H - 28} textAnchor="middle" fontSize={12} fill="#334155">{s.group}</text>
            <text x={cx} y={y(s.max) - 6} textAnchor="middle" fontSize={10} fill="#64748b">{s.max}</text>
            <text x={cx} y={y(s.min) + 14} textAnchor="middle" fontSize={10} fill="#64748b">{s.min}</text>
          </g>
        )
      })}
      <text x={margin.left - 48} y={margin.top + plotH / 2} textAnchor="middle" fontSize={11} fill="#64748b" transform={`rotate(-90 ${margin.left - 48} ${margin.top + plotH / 2})`}>
        value
      </text>
    </svg>
  )
}

/* ---------------- Real Heatmap (SVG grid, diverging blue-white-red) ---------------- */

function heatColor(v: number): { bg: string; fg: string } {
  // v in [-1, 1]: -1 deep red, 0 white, +1 deep blue
  const t = Math.max(-1, Math.min(1, v))
  if (t >= 0) {
    const r = Math.round(255 - 200 * t)
    const g = Math.round(255 - 150 * t)
    const b = 255
    return { bg: `rgb(${r},${g},${b})`, fg: t > 0.55 ? '#ffffff' : '#1e293b' }
  }
  const r = 255
  const g = Math.round(255 - 170 * -t)
  const b = Math.round(255 - 200 * -t)
  return { bg: `rgb(${r},${g},${b})`, fg: -t > 0.55 ? '#ffffff' : '#1e293b' }
}

function HeatmapSvg({ x, y, values }: { x: string[]; y: string[]; values: number[][] }) {
  const cell = 56
  const labelW = 110
  const labelH = 28
  const W = labelW + x.length * cell + 16
  const H = labelH + y.length * cell + 40
  return (
    <div className="overflow-x-auto">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="mx-auto" role="img" aria-label="Correlation heatmap">
        {x.map((col, j) => (
          <text key={col} x={labelW + j * cell + cell / 2} y={labelH - 8} textAnchor="middle" fontSize={11} fill="#334155">
            {col.length > 12 ? col.slice(0, 11) + '…' : col}
          </text>
        ))}
        {y.map((row, i) => (
          <g key={row}>
            <text x={labelW - 8} y={labelH + i * cell + cell / 2 + 4} textAnchor="end" fontSize={11} fill="#334155">
              {row.length > 14 ? row.slice(0, 13) + '…' : row}
            </text>
            {x.map((col, j) => {
              const v = values[i]?.[j]
              const { bg, fg } = v == null ? { bg: '#f1f5f9', fg: '#64748b' } : heatColor(v)
              return (
                <g key={col}>
                  <rect x={labelW + j * cell} y={labelH + i * cell} width={cell - 2} height={cell - 2} fill={bg} stroke="#e2e8f0" />
                  <text x={labelW + j * cell + cell / 2} y={labelH + i * cell + cell / 2 + 4} textAnchor="middle" fontSize={11} fill={fg}>
                    {v == null ? '—' : v.toFixed(2)}
                  </text>
                </g>
              )
            })}
          </g>
        ))}
        {/* legend */}
        <g transform={`translate(${labelW}, ${H - 24})`}>
          <text x={0} y={4} fontSize={11} fill="#64748b">-1</text>
          {[0, 1, 2, 3, 4].map((k) => (
            <rect key={k} x={24 + k * 24} y={-8} width={24} height={12} fill={heatColor(-1 + (k / 4) * 2).bg} stroke="#e2e8f0" />
          ))}
          <text x={24 + 5 * 24 + 6} y={4} fontSize={11} fill="#64748b">+1</text>
        </g>
      </svg>
    </div>
  )
}

/* ---------------- Page ---------------- */

export default function VisualizationStudio() {
  const { currentDatasetId, toast } = useStore()
  const [columns, setColumns] = useState<string[]>([])
  const [chartType, setChartType] = useState<ChartType>('bar')
  const [xCol, setXCol] = useState('')
  const [yCol, setYCol] = useState('')
  const [groupBy, setGroupBy] = useState('')
  const [bins, setBins] = useState(20)
  const [vis, setVis] = useState<VisualizeResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const chartRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!currentDatasetId) {
      setColumns([])
      setVis(null)
      return
    }
    previewDataset(currentDatasetId, 1)
      .then((p) => {
        setColumns(p.columns)
        setXCol(p.columns[0] || '')
        setYCol(p.columns[1] || p.columns[0] || '')
        setGroupBy('')
      })
      .catch((e: Error) => toast('error', e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDatasetId])

  const renderChart = async () => {
    if (!currentDatasetId || !xCol) return
    setLoading(true)
    try {
      const res = await visualize(currentDatasetId, {
        chart_type: chartType,
        x: xCol,
        y: chartType === 'box' || chartType === 'heatmap' || chartType === 'histogram' ? undefined : yCol || undefined,
        group_by: chartType === 'box' && groupBy ? groupBy : undefined,
        bins: chartType === 'histogram' ? bins : undefined,
      })
      setVis(res)
      const empty =
        (res.labels && res.labels.length === 0) ||
        (res.points && res.points.length === 0) ||
        (res.series && res.series.length === 0)
      if (empty) toast('info', 'Backend returned no chart data for this selection.')
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Could not render chart.')
    } finally {
      setLoading(false)
    }
  }

  // Derived rows for the recharts types (bar/line/pie/histogram/scatter).
  const barData: { label: string; value: number | null }[] =
    vis && (chartType === 'bar' || chartType === 'line' || chartType === 'pie')
      ? (vis.labels || []).map((l, i) => ({ label: l, value: (vis.values as (number | null)[] | undefined)?.[i] ?? null }))
      : vis && chartType === 'histogram'
        ? (vis.counts || []).map((c, i) => ({
            label: `${vis.bins?.[i] ?? ''}–${vis.bins?.[i + 1] ?? ''}`,
            value: c,
          }))
        : []
  const scatterData: { x: number | null; y: number | null }[] =
    vis && chartType === 'scatter' ? vis.points || [] : []

  const hasChart =
    vis !== null &&
    (barData.length > 0 ||
      scatterData.length > 0 ||
      (vis.series?.length ?? 0) > 0 ||
      (chartType === 'heatmap' && Array.isArray(vis.values) && (vis.values as number[][]).length > 0))

  const exportCsv = () => {
    if (!vis) return
    let csv = ''
    if (chartType === 'box' && vis.series) {
      csv = ['group,min,q1,median,q3,max', ...vis.series.map((s) => [s.group, s.min, s.q1, s.median, s.q3, s.max].join(','))].join('\n')
    } else if (chartType === 'heatmap' && Array.isArray(vis.values)) {
      const xs = (vis.x as string[]) || []
      const ys = (vis.y as string[]) || []
      const matrix = vis.values as number[][]
      csv = [
        ['row/column', ...xs].join(','),
        ...ys.map((r, i) => [r, ...matrix[i]].join(',')),
      ].join('\n')
    } else if (chartType === 'scatter') {
      csv = ['x,y', ...scatterData.map((p) => `${p.x ?? ''},${p.y ?? ''}`)].join('\n')
    } else {
      csv = ['label,value', ...barData.map((r) => `${r.label},${r.value ?? ''}`)].join('\n')
    }
    downloadFile(`chart-${chartType}.csv`, csv, 'text/csv')
    toast('success', 'Chart data exported as CSV.')
  }

  const exportPng = async () => {
    const svg = chartRef.current?.querySelector('svg')
    if (!svg) {
      toast('error', 'No chart to export yet — render a chart first.')
      return
    }
    const ok = await exportSvgToPng(svg, `chart-${chartType}.png`)
    toast(ok ? 'success' : 'error', ok ? 'Chart exported as PNG.' : 'PNG export failed.')
  }

  const showY = chartType === 'bar' || chartType === 'line' || chartType === 'pie' || chartType === 'scatter'

  return (
    <div className="space-y-4">
      <DatasetPicker />
      {!currentDatasetId ? (
        <EmptyState title="No dataset selected" description="Pick a dataset to build charts from it." />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Chart type</label>
              <select value={chartType} onChange={(e) => setChartType(e.target.value as ChartType)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none">
                {CHART_TYPES.map((t) => (
                  <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">X axis</label>
              <select value={xCol} onChange={(e) => setXCol(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none">
                {columns.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            {showY && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Y axis</label>
                <select value={yCol} onChange={(e) => setYCol(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none">
                  {columns.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            )}
            {chartType === 'box' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Group by (optional)</label>
                <select value={groupBy} onChange={(e) => setGroupBy(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none">
                  <option value="">No grouping (all data)</option>
                  {columns.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            )}
            {chartType === 'histogram' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Bins</label>
                <input type="number" min={2} max={100} value={bins} onChange={(e) => setBins(Number(e.target.value))} className="w-20 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" />
              </div>
            )}
            <button onClick={renderChart} disabled={loading} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
              {loading ? 'Rendering…' : 'Render chart'}
            </button>
          </div>

          <ChartCard
            title={`${chartType[0].toUpperCase() + chartType.slice(1)} chart`}
            subtitle={hasChart ? `${xCol}${showY && yCol ? ` vs ${yCol}` : ''}` : 'Render a chart to see it here'}
            actions={
              <div className="flex gap-2">
                <button onClick={exportCsv} disabled={!hasChart} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                  Export CSV
                </button>
                <button onClick={exportPng} disabled={!hasChart} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                  Export PNG
                </button>
              </div>
            }
          >
            <div ref={chartRef} className="w-full">
              {!hasChart ? (
                <EmptyState title="No chart yet" description="Choose X/Y columns and click Render chart." />
              ) : chartType === 'box' && vis?.series ? (
                <BoxPlotSvg series={vis.series} />
              ) : chartType === 'heatmap' && Array.isArray(vis?.values) ? (
                <HeatmapSvg x={(vis.x as string[]) || []} y={(vis.y as string[]) || []} values={vis.values as number[][]} />
              ) : (
                <div className="h-96 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    {chartType === 'bar' || chartType === 'histogram' ? (
                      <BarChart data={barData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                        <YAxis tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="value" fill="#2563eb" />
                      </BarChart>
                    ) : chartType === 'line' ? (
                      <LineChart data={barData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                        <YAxis tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Legend />
                        <Line type="monotone" dataKey="value" stroke="#2563eb" strokeWidth={2} />
                      </LineChart>
                    ) : chartType === 'pie' ? (
                      <PieChart>
                        <Tooltip />
                        <Legend />
                        <Pie data={barData} dataKey="value" nameKey="label" cx="50%" cy="50%" outerRadius={130} label>
                          {barData.map((_, i) => (
                            <Cell key={i} fill={COLORS[i % COLORS.length]} />
                          ))}
                        </Pie>
                      </PieChart>
                    ) : (
                      <ScatterChart>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="x" type="number" tick={{ fontSize: 12 }} />
                        <YAxis dataKey="y" type="number" tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Scatter data={scatterData} fill="#2563eb" />
                      </ScatterChart>
                    )}
                  </ResponsiveContainer>
                </div>
              )}
            </div>
            <p className="mt-2 text-xs text-slate-400">
              Box plots show the backend five-number summary (min, Q1, median, Q3, max) per group; heatmaps show the
              real correlation matrix from the backend, with the value in each cell.
            </p>
          </ChartCard>
        </>
      )}
    </div>
  )
}

import { useEffect, useState } from 'react'
import DataTable from '../components/DataTable'
import EmptyState from '../components/EmptyState'
import { listDatasets, runSql } from '../lib/api'
import type { Dataset } from '../lib/api'
import { useStore } from '../lib/store'

const HISTORY_KEY = 'dh_sql_history'
const DEFAULT_QUERY = 'SELECT * FROM dataset LIMIT 10'

function loadHistory(): string[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]') as string[]
  } catch {
    return []
  }
}

export default function SQLWorkspace() {
  const { currentDatasetId, toast, logActivity } = useStore()
  const [datasets, setDatasets] = useState<Dataset[]>([])
  const [query, setQuery] = useState(DEFAULT_QUERY)
  const [columns, setColumns] = useState<string[]>([])
  const [rows, setRows] = useState<Record<string, unknown>[]>([])
  const [running, setRunning] = useState(false)
  const [ran, setRan] = useState(false)
  const [history, setHistory] = useState<string[]>(loadHistory)
  const [error, setError] = useState('')

  useEffect(() => {
    listDatasets().then(setDatasets).catch(() => setDatasets([]))
  }, [])

  const run = async (q?: string) => {
    const sql = (q ?? query).trim()
    if (!sql) {
      toast('error', 'Write a query first.')
      return
    }
    setRunning(true)
    setError('')
    try {
      const res = await runSql(sql, currentDatasetId || undefined)
      const cols = res.columns || []
      setColumns(cols)
      // Backend returns rows as arrays (unknown[][]) — DataTable expects Record[].
      setRows(
        (res.rows || []).map((arr) => {
          const obj: Record<string, unknown> = {}
          cols.forEach((c, i) => {
            obj[c] = arr[i]
          })
          return obj
        }),
      )
      setRan(true)
      const next = [sql, ...history.filter((h) => h !== sql)].slice(0, 20)
      setHistory(next)
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
      logActivity(`Ran SQL query (${res.row_count ?? res.rows?.length ?? 0} rows)`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Query failed.')
      toast('error', e instanceof Error ? e.message : 'Query failed.')
    } finally {
      setRunning(false)
    }
  }

  const clearHistory = () => {
    setHistory([])
    localStorage.removeItem(HISTORY_KEY)
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="text-sm text-slate-600">Dataset:</span>
        <span className="text-sm font-medium text-slate-900">
          {datasets.find((d) => d.id === currentDatasetId)?.name || 'None selected — pick one in Data Explorer'}
        </span>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <label className="mb-1 block text-sm font-medium text-slate-700">SQL editor</label>
        <textarea
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          rows={5}
          spellCheck={false}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-500 focus:outline-none"
          placeholder="SELECT * FROM dataset LIMIT 10"
        />
        <div className="mt-3 flex gap-2">
          <button onClick={() => run()} disabled={running} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {running ? 'Running…' : 'Run query'}
          </button>
          <button onClick={() => setQuery(DEFAULT_QUERY)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Reset
          </button>
        </div>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </div>

      {ran && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Results ({rows.length} rows)</h2>
          {columns.length > 0 ? <DataTable columns={columns} rows={rows} /> : <p className="text-sm text-slate-500">Query ran but returned no columns.</p>}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Query history</h2>
          {history.length > 0 && (
            <button onClick={clearHistory} className="text-xs font-medium text-red-600 hover:underline">Clear history</button>
          )}
        </div>
        {history.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No queries run yet.</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {history.map((h, i) => (
              <li key={i}>
                <button onClick={() => { setQuery(h); run(h) }} className="w-full truncate rounded-lg bg-slate-50 px-3 py-2 text-left font-mono text-xs text-slate-700 hover:bg-slate-100" title={h}>
                  {h}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {!ran && <EmptyState title="No results yet" description="Write a query above and click Run query. Results appear here." />}
    </div>
  )
}

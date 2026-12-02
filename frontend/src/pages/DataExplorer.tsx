import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import DatasetPicker from '../components/DatasetPicker'
import DataTable from '../components/DataTable'
import EmptyState from '../components/EmptyState'
import Skeleton from '../components/Skeleton'
import { previewDataset, profileDataset } from '../lib/api'
import type { ColumnDetail } from '../lib/api'
import { useStore } from '../lib/store'

export interface ColumnProfileRow extends ColumnDetail {
  name: string
}

export default function DataExplorer() {
  const { currentDatasetId, toast } = useStore()
  const [columns, setColumns] = useState<string[]>([])
  const [rows, setRows] = useState<Record<string, unknown>[]>([])
  const [profile, setProfile] = useState<ColumnProfileRow[]>([])
  const [totalRows, setTotalRows] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!currentDatasetId) {
      setColumns([])
      setRows([])
      setProfile([])
      setTotalRows(null)
      return
    }
    setLoading(true)
    Promise.allSettled([previewDataset(currentDatasetId, 200), profileDataset(currentDatasetId)]).then(
      ([p, pr]) => {
        if (p.status === 'fulfilled') {
          setColumns(p.value.columns)
          setRows(p.value.rows)
          setTotalRows(p.value.total_rows ?? p.value.rows.length)
        } else {
          toast('error', p.reason instanceof Error ? p.reason.message : 'Could not load preview.')
        }
        if (pr.status === 'fulfilled') {
          // Backend returns columns_detail as a dict keyed by column name.
          setProfile(
            Object.entries(pr.value.columns_detail).map(([name, detail]) => ({ name, ...detail })),
          )
        }
        setLoading(false)
      },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDatasetId])

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <DatasetPicker />
        {totalRows != null && <span className="text-sm text-slate-500">{totalRows.toLocaleString()} rows total</span>}
      </div>

      {!currentDatasetId ? (
        <EmptyState
          title="No dataset selected"
          description="Pick a dataset above, or import one first."
          action={
            <Link to="/import" className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">
              Go to Data Import
            </Link>
          }
        />
      ) : loading ? (
        <div className="space-y-3">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <>
          {profile.length > 0 && (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {profile.map((c) => (
                <div key={c.name} className="rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-sm">
                  <p className="font-semibold text-slate-900">{c.name}</p>
                  <p className="text-slate-500">
                    Type: {c.dtype}
                    {` · Missing: ${c.missing}`}
                    {` · Unique: ${c.unique}`}
                  </p>
                  {c.mean != null && <p className="text-slate-500">Mean: {Number(c.mean).toFixed(2)}</p>}
                </div>
              ))}
            </div>
          )}
          {columns.length > 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <DataTable columns={columns} rows={rows} pageSize={10} />
              {rows.length >= 200 && (
                <p className="mt-2 text-xs text-slate-500">Showing the first 200 rows. Use SQL Workspace for full queries.</p>
              )}
            </div>
          ) : (
            <EmptyState title="No preview available" description="The backend returned no rows for this dataset." />
          )}
        </>
      )}
    </div>
  )
}

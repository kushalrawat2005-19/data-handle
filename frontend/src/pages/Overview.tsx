import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Brain, Database, FolderKanban, Upload } from 'lucide-react'
import StatCard from '../components/StatCard'
import EmptyState from '../components/EmptyState'
import { SkeletonCard } from '../components/Skeleton'
import { checkHealth, listDatasets, listModels, listProjects } from '../lib/api'
import type { Dataset, MlModel, Project } from '../lib/api'
import { useStore } from '../lib/store'

export default function Overview() {
  const { activity, user } = useStore()
  const [loading, setLoading] = useState(true)
  const [datasets, setDatasets] = useState<Dataset[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [models, setModels] = useState<MlModel[]>([])
  const [backendOk, setBackendOk] = useState(false)

  useEffect(() => {
    let alive = true
    Promise.allSettled([checkHealth(), listDatasets(), listProjects(), listModels()]).then(
      ([h, d, p, m]) => {
        if (!alive) return
        setBackendOk(h.status === 'fulfilled' && h.value !== null)
        if (d.status === 'fulfilled') setDatasets(d.value)
        if (p.status === 'fulfilled') setProjects(p.value)
        if (m.status === 'fulfilled') setModels(m.value)
        setLoading(false)
      },
    )
    return () => {
      alive = false
    }
  }, [])

  const totalRows = datasets.reduce((s, d) => s + (Number(d.rows) || 0), 0)

  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-600">
        Welcome back{user ? `, ${user.name}` : ''}.{' '}
        {backendOk ? 'Backend is connected.' : 'Backend is offline — showing local data only.'}
      </p>

      {loading ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard label="Datasets" value={String(datasets.length)} sub={`${totalRows.toLocaleString()} total rows`} icon={Database} />
          <StatCard label="Projects" value={String(projects.length)} sub="Across your workspace" icon={FolderKanban} />
          <StatCard label="ML Models" value={String(models.length)} sub="Trained models" icon={Brain} />
          <StatCard label="Activity" value={String(activity.length)} sub="Recent actions logged" icon={Upload} />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Recent datasets</h2>
          {datasets.length === 0 ? (
            <EmptyState
              title="No datasets yet"
              description="Import your first CSV or Excel file to start analysing."
              action={
                <Link to="/import" className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">
                  Import data
                </Link>
              }
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {datasets.slice(0, 5).map((d) => (
                <li key={d.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="font-medium text-slate-800">{d.name}</span>
                  <span className="text-slate-500">
                    {d.rows != null ? `${Number(d.rows).toLocaleString()} rows` : ''}{' '}
                    {d.created_at ? `· ${new Date(String(d.created_at)).toLocaleDateString()}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Recent activity</h2>
          {activity.length === 0 ? (
            <p className="text-sm text-slate-500">No activity yet — actions you take (uploads, training, reports) are logged here.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {activity.slice(0, 8).map((a) => (
                <li key={a.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="text-slate-700">{a.text}</span>
                  <span className="text-xs text-slate-400">{new Date(a.at).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

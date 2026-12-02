import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import EmptyState from '../components/EmptyState'
import StatCard from '../components/StatCard'
import { listDatasets, profileDataset } from '../lib/api'
import type { Dataset } from '../lib/api'
import { useStore } from '../lib/store'

interface Widget {
  id: string
  kind: 'kpi' | 'note'
  title: string
  value?: string
  text?: string
}

interface Dashboard {
  id: string
  name: string
  widgets: Widget[]
}

const KEY = 'dh_dashboards'

function loadDashboards(): Dashboard[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]') as Dashboard[]
  } catch {
    return []
  }
}

export default function DashboardBuilder() {
  const { toast } = useStore()
  const [dashboards, setDashboards] = useState<Dashboard[]>(loadDashboards)
  const [activeId, setActiveId] = useState<string | null>(dashboards[0]?.id || null)
  const [datasets, setDatasets] = useState<Dataset[]>([])
  const [newName, setNewName] = useState('')
  const [widgetTitle, setWidgetTitle] = useState('')
  const [widgetValue, setWidgetValue] = useState('')

  const active = dashboards.find((d) => d.id === activeId) || null

  useEffect(() => {
    listDatasets().then(setDatasets).catch(() => setDatasets([]))
  }, [])

  const persist = (list: Dashboard[]) => {
    setDashboards(list)
    localStorage.setItem(KEY, JSON.stringify(list))
  }

  const createDashboard = () => {
    if (!newName.trim()) {
      toast('error', 'Give the dashboard a name.')
      return
    }
    const d: Dashboard = { id: `db-${Date.now()}`, name: newName.trim(), widgets: [] }
    persist([d, ...dashboards])
    setActiveId(d.id)
    setNewName('')
    toast('success', 'Dashboard created.')
  }

  const deleteDashboard = (id: string) => {
    if (!window.confirm('Delete this dashboard?')) return
    const next = dashboards.filter((d) => d.id !== id)
    persist(next)
    setActiveId(next[0]?.id || null)
  }

  const updateActive = (widgets: Widget[]) => {
    if (!active) return
    persist(dashboards.map((d) => (d.id === active.id ? { ...d, widgets } : d)))
  }

  const addKpiFromDataset = async (ds: Dataset) => {
    if (!active) return
    let value = ds.rows != null ? `${Number(ds.rows).toLocaleString()} rows` : '—'
    try {
      const prof = await profileDataset(ds.id)
      const cols = Object.keys(prof.columns_detail).length
      value = `${Number(ds.rows || 0).toLocaleString()} rows · ${cols} cols`
    } catch {
      /* keep fallback value */
    }
    updateActive([...active.widgets, { id: `w-${Date.now()}`, kind: 'kpi', title: ds.name, value }])
    toast('success', 'KPI widget added.')
  }

  const addNote = () => {
    if (!active) return
    if (!widgetTitle.trim()) {
      toast('error', 'Give the widget a title.')
      return
    }
    updateActive([
      ...active.widgets,
      { id: `w-${Date.now()}`, kind: 'note', title: widgetTitle.trim(), text: widgetValue.trim() || undefined },
    ])
    setWidgetTitle('')
    setWidgetValue('')
  }

  const move = (id: string, dir: -1 | 1) => {
    if (!active) return
    const idx = active.widgets.findIndex((w) => w.id === id)
    const next = [...active.widgets]
    const swap = idx + dir
    if (swap < 0 || swap >= next.length) return
    ;[next[idx], next[swap]] = [next[swap], next[idx]]
    updateActive(next)
  }

  const removeWidget = (id: string) => {
    if (!active) return
    updateActive(active.widgets.filter((w) => w.id !== id))
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New dashboard name" className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" />
        <button onClick={createDashboard} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">
          <Plus className="h-4 w-4" /> Create dashboard
        </button>
        <div className="ml-auto flex gap-2">
          {dashboards.map((d) => (
            <button
              key={d.id}
              onClick={() => setActiveId(d.id)}
              className={`rounded-full px-3 py-1.5 text-sm font-medium ${d.id === activeId ? 'bg-blue-600 text-white' : 'border border-slate-300 bg-white text-slate-700'}`}
            >
              {d.name}
            </button>
          ))}
        </div>
      </div>

      {!active ? (
        <EmptyState title="No dashboards yet" description="Create a dashboard above, then add KPI and note widgets to it." />
      ) : (
        <>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">{active.name}</h2>
            <button onClick={() => deleteDashboard(active.id)} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50">
              <Trash2 className="h-4 w-4" /> Delete dashboard
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Add widgets</h3>
            <div className="flex flex-wrap items-center gap-2">
              <select
                defaultValue=""
                onChange={(e) => {
                  const ds = datasets.find((d) => d.id === e.target.value)
                  if (ds) addKpiFromDataset(ds)
                  e.target.value = ''
                }}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              >
                <option value="">Add KPI from dataset…</option>
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              <input value={widgetTitle} onChange={(e) => setWidgetTitle(e.target.value)} placeholder="Note title" className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" />
              <input value={widgetValue} onChange={(e) => setWidgetValue(e.target.value)} placeholder="Note text (optional)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" />
              <button onClick={addNote} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Add note widget</button>
            </div>
          </div>

          {active.widgets.length === 0 ? (
            <EmptyState title="Dashboard is empty" description="Add a KPI from a dataset or a note widget above." />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {active.widgets.map((w) => (
                <div key={w.id} className="relative">
                  {w.kind === 'kpi' ? (
                    <StatCard label={w.title} value={w.value || '—'} />
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                      <p className="text-sm font-medium text-slate-500">{w.title}</p>
                      <p className="mt-1 text-slate-800">{w.text || ''}</p>
                    </div>
                  )}
                  <div className="mt-1 flex gap-1">
                    <button onClick={() => move(w.id, -1)} className="rounded-lg border border-slate-200 p-1 text-slate-500 hover:bg-slate-50" aria-label="Move up"><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button onClick={() => move(w.id, 1)} className="rounded-lg border border-slate-200 p-1 text-slate-500 hover:bg-slate-50" aria-label="Move down"><ArrowDown className="h-3.5 w-3.5" /></button>
                    <button onClick={() => removeWidget(w.id)} className="rounded-lg border border-slate-200 p-1 text-slate-500 hover:bg-red-50 hover:text-red-600" aria-label="Delete widget"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-slate-500">Dashboards are saved in this app's local storage and persist across restarts.</p>
        </>
      )}
    </div>
  )
}

import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import EmptyState from '../components/EmptyState'
import Modal from '../components/Modal'
import { SkeletonCard } from '../components/Skeleton'
import { createProject, deleteProject, listProjects } from '../lib/api'
import type { Project } from '../lib/api'
import { useStore } from '../lib/store'

const LOCAL_KEY = 'dh_projects_local'

function loadLocal(): Project[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]') as Project[]
  } catch {
    return []
  }
}

export default function Projects() {
  const { toast, logActivity } = useStore()
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')

  const refresh = async () => {
    setLoading(true)
    try {
      setProjects(await listProjects())
      setOffline(false)
    } catch {
      setOffline(true)
      setProjects(loadLocal())
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const saveLocal = (list: Project[]) => {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(list))
  }

  const openCreate = () => {
    setName('')
    setDescription('')
    setModalOpen(true)
  }

  const handleSave = async () => {
    if (!name.trim()) {
      toast('error', 'Project name is required.')
      return
    }
    try {
      const created = offline
        ? { id: `local-${Date.now()}`, name: name.trim(), description: description.trim(), created_at: new Date().toISOString() }
        : await createProject(name.trim(), description.trim())
      const next = [created, ...projects]
      setProjects(next)
      if (offline) saveLocal(next)
      toast('success', 'Project created.')
      logActivity(`Created project "${created.name}"`)
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Could not save project.')
    }
    setModalOpen(false)
  }

  const handleDelete = async (p: Project) => {
    if (!window.confirm(`Delete project "${p.name}"? This cannot be undone.`)) return
    try {
      if (!offline) await deleteProject(p.id)
      const next = projects.filter((x) => x.id !== p.id)
      setProjects(next)
      if (offline) saveLocal(next)
      toast('success', 'Project deleted.')
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Could not delete project.')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600">
          {offline
            ? 'Backend offline — projects are stored locally and will not sync until the backend returns. Editing is not supported: the backend has no update endpoint.'
            : `${projects.length} project(s)`}
        </p>
        <button onClick={openCreate} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">
          <Plus className="h-4 w-4" /> New project
        </button>
      </div>
      <p className="text-xs text-slate-500">
        Projects cannot be edited — the backend provides no update endpoint. To change a project, delete it and create a new one.
      </p>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          title="No projects yet"
          description="Create a project to group datasets, models and reports together."
          action={
            <button onClick={openCreate} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">
              Create your first project
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between">
                <h3 className="font-semibold text-slate-900">{p.name}</h3>
                <button onClick={() => handleDelete(p)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={`Delete ${p.name}`}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-1 text-sm text-slate-500">{p.description || 'No description.'}</p>
              <p className="mt-3 text-xs text-slate-400">
                {p.created_at ? new Date(String(p.created_at)).toLocaleString() : 'Local project'}
              </p>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="New project">
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" placeholder="e.g. Sales Analysis 2026" />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Description</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" placeholder="What is this project about?" />
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
            <button onClick={handleSave} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">Save</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

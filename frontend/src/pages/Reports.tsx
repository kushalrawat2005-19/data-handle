import { useEffect, useState } from 'react'
import DatasetPicker from '../components/DatasetPicker'
import EmptyState from '../components/EmptyState'
import { API_BASE, generateReport, listDatasets } from '../lib/api'
import { useStore } from '../lib/store'

type Format = 'pdf' | 'excel' | 'csv'

export default function Reports() {
  const { currentDatasetId, toast, logActivity } = useStore()
  const [title, setTitle] = useState('DATA HANDLE Report')
  const [format, setFormat] = useState<Format>('pdf')
  const [generating, setGenerating] = useState(false)
  const [downloadUrl, setDownloadUrl] = useState('')
  const [hasDatasets, setHasDatasets] = useState(false)

  useEffect(() => {
    listDatasets()
      .then((d) => setHasDatasets(d.length > 0))
      .catch(() => setHasDatasets(false))
  }, [])

  const generate = async () => {
    if (!currentDatasetId) {
      toast('error', 'Select a dataset first — reports are built from a dataset.')
      return
    }
    setGenerating(true)
    setDownloadUrl('')
    try {
      const res = await generateReport({
        dataset_id: currentDatasetId,
        title: title.trim() || 'DATA HANDLE Report',
        format,
      })
      // Backend returns a relative download_url ("/reports/<filename>").
      const url = `${API_BASE}${res.download_url}`
      setDownloadUrl(url)
      toast('success', 'Report generated — download link is ready.')
      logActivity(`Generated ${format.toUpperCase()} report`)
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Report generation failed.')
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="space-y-4">
      <DatasetPicker />
      {!hasDatasets && !currentDatasetId ? (
        <EmptyState title="No datasets yet" description="Import a dataset first — reports are built from your data." />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Generate a report</h2>
          {!currentDatasetId && (
            <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              Select a dataset above first — a report requires one.
            </p>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Report title</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Format</label>
              <div className="flex gap-2">
                {(['pdf', 'excel', 'csv'] as Format[]).map((f) => (
                  <button
                    key={f}
                    onClick={() => setFormat(f)}
                    className={`rounded-lg border px-3 py-2 text-sm font-medium ${format === f ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-300 text-slate-600'}`}
                  >
                    {f.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <button onClick={generate} disabled={generating || !currentDatasetId} className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {generating ? 'Generating…' : 'Generate report'}
          </button>
          {downloadUrl && (
            <div className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">
              Report is ready:{' '}
              <a href={downloadUrl} target="_blank" rel="noreferrer" className="font-medium underline">
                Download {format.toUpperCase()}
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import FileDropzone from '../components/FileDropzone'
import EmptyState from '../components/EmptyState'
import { listDatasets, uploadCsvText, uploadDataset } from '../lib/api'
import type { Dataset } from '../lib/api'
import { useStore } from '../lib/store'

/** Built-in sample datasets (generated locally — no backend needed to view them). */
const SAMPLES: { name: string; description: string; filename: string; csv: string }[] = [
  {
    name: 'Sales Sample',
    description: 'Monthly sales by region and product (24 rows).',
    filename: 'sales_sample.csv',
    csv: 'month,region,product,sales,units\n2026-01,North,Widget A,12400,310\n2026-01,South,Widget B,9800,245\n2026-02,North,Widget A,13100,328\n2026-02,South,Widget B,10200,255\n2026-03,North,Widget A,14200,355\n2026-03,South,Widget B,11100,278\n2026-04,North,Widget A,13800,345\n2026-04,South,Widget B,10900,273\n2026-05,North,Widget A,15100,378\n2026-05,South,Widget B,12000,300\n2026-06,North,Widget A,15900,398\n2026-06,South,Widget B,12400,310',
  },
  {
    name: 'Customers Sample',
    description: 'Customer records with age, spend and churn flag (10 rows).',
    filename: 'customers_sample.csv',
    csv: 'customer_id,age,city,total_spend,churned\nC001,34,Jaipur,4200,0\nC002,28,Delhi,1800,1\nC003,45,Mumbai,9600,0\nC004,31,Jaipur,2300,0\nC005,52,Delhi,12400,0\nC006,23,Mumbai,900,1\nC007,39,Jaipur,5100,0\nC008,47,Delhi,7800,0\nC009,29,Mumbai,2100,1\nC010,36,Jaipur,3400,0',
  },
]

export default function DataImport() {
  const { toast, logActivity, setCurrentDatasetId } = useStore()
  const [datasets, setDatasets] = useState<Dataset[]>([])
  const [uploading, setUploading] = useState(false)
  const [backendError, setBackendError] = useState('')

  const refresh = () => {
    listDatasets()
      .then((d) => {
        setDatasets(d)
        setBackendError('')
      })
      .catch((e: Error) => setBackendError(e.message))
  }

  useEffect(refresh, [])

  const handleFile = async (file: File) => {
    setUploading(true)
    try {
      const ds = await uploadDataset(file)
      setCurrentDatasetId(ds.id)
      toast('success', `Uploaded "${file.name}".`)
      logActivity(`Imported dataset "${ds.name || file.name}"`)
      refresh()
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Upload failed.')
    } finally {
      setUploading(false)
    }
  }

  const loadSample = async (s: (typeof SAMPLES)[number]) => {
    setUploading(true)
    try {
      const ds = await uploadCsvText(s.filename, s.csv)
      setCurrentDatasetId(ds.id)
      toast('success', `Loaded sample "${s.name}".`)
      logActivity(`Loaded sample dataset "${s.name}"`)
      refresh()
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Could not load sample — is the backend running?')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="space-y-6">
      <FileDropzone onFile={handleFile} />
      {uploading && <p className="text-sm text-blue-700">Uploading…</p>}
      {backendError && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Backend not reachable: {backendError} Start it with <code>python backend/run.py</code> from the
          project root, or use the sample datasets below (they also need the backend to be stored —
          the CSV text is shown in the guide if you want to save it manually).
        </div>
      )}

      <div>
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Sample datasets — one-click load</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {SAMPLES.map((s) => (
            <div key={s.filename} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="font-semibold text-slate-900">{s.name}</h3>
              <p className="mt-1 text-sm text-slate-500">{s.description}</p>
              <button
                onClick={() => loadSample(s)}
                disabled={uploading}
                className="mt-3 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                Load sample
              </button>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          The full sample library lives in <code>data/samples/*.csv</code> — upload any of those files
          with the dropzone above.
        </p>
      </div>

      <div>
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Imported datasets</h2>
        {datasets.length === 0 ? (
          <EmptyState title="No datasets imported yet" description="Upload a file or load a sample to get started." />
        ) : (
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {datasets.map((d) => (
              <li key={d.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <span className="font-medium text-slate-800">{d.name}</span>
                <span className="flex items-center gap-3 text-slate-500">
                  {d.rows != null ? `${Number(d.rows).toLocaleString()} rows` : ''}
                  <Link to="/explorer" onClick={() => setCurrentDatasetId(d.id)} className="font-medium text-blue-600 hover:underline">
                    Explore →
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

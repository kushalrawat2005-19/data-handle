import { useEffect, useState } from 'react'
import DatasetPicker from '../components/DatasetPicker'
import EmptyState from '../components/EmptyState'
import { listModels, predict, previewDataset, trainModel } from '../lib/api'
import type { MlModel, MlModelName, MlTask, TrainResult } from '../lib/api'
import { useStore } from '../lib/store'

const MODEL_OPTIONS: Record<MlTask, { value: MlModelName; label: string }[]> = {
  classification: [
    { value: 'logistic', label: 'Logistic Regression' },
    { value: 'tree', label: 'Decision Tree' },
    { value: 'forest', label: 'Random Forest' },
  ],
  regression: [
    { value: 'linear', label: 'Linear Regression' },
    { value: 'tree', label: 'Decision Tree' },
    { value: 'forest', label: 'Random Forest' },
  ],
  clustering: [{ value: 'kmeans', label: 'K-Means' }],
}

export default function MLLab() {
  const { currentDatasetId, toast, logActivity } = useStore()
  const [columns, setColumns] = useState<string[]>([])
  const [task, setTask] = useState<MlTask>('classification')
  const [model, setModel] = useState<MlModelName>('logistic')
  const [target, setTarget] = useState('')
  const [features, setFeatures] = useState<string[]>([])
  const [training, setTraining] = useState(false)
  const [result, setResult] = useState<TrainResult | null>(null)
  const [models, setModels] = useState<MlModel[]>([])
  const [selectedModel, setSelectedModel] = useState('')
  const [predictInput, setPredictInput] = useState('')
  const [prediction, setPrediction] = useState<unknown[] | null>(null)

  useEffect(() => {
    listModels().then(setModels).catch(() => setModels([]))
  }, [])

  useEffect(() => {
    if (!currentDatasetId) {
      setColumns([])
      return
    }
    previewDataset(currentDatasetId, 1)
      .then((p) => {
        setColumns(p.columns)
        setTarget(p.columns[p.columns.length - 1] || '')
        setFeatures(p.columns.slice(0, -1))
      })
      .catch((e: Error) => toast('error', e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDatasetId])

  const toggleFeature = (c: string) =>
    setFeatures((f) => (f.includes(c) ? f.filter((x) => x !== c) : [...f, c]))

  const handleTrain = async () => {
    if (!currentDatasetId) return
    if (task !== 'clustering' && !target) {
      toast('error', 'Pick a target column.')
      return
    }
    if (features.length === 0) {
      toast('error', 'Pick at least one feature.')
      return
    }
    setTraining(true)
    setResult(null)
    try {
      const res = await trainModel({
        dataset_id: currentDatasetId,
        task,
        model,
        target: task === 'clustering' ? undefined : target,
        features,
        test_size: 0.2,
      })
      setResult(res)
      toast('success', 'Model trained.')
      logActivity(`Trained ${MODEL_OPTIONS[task].find((m) => m.value === model)?.label || model} (${task})`)
      const fresh = await listModels().catch(() => [])
      setModels(fresh)
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Training failed.')
    } finally {
      setTraining(false)
    }
  }

  const handlePredict = async () => {
    if (!selectedModel) {
      toast('error', 'Select a saved model first.')
      return
    }
    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(predictInput || '{}') as Record<string, unknown>
    } catch {
      toast('error', 'Prediction input must be valid JSON, e.g. {"age": 34, "income": 50000}.')
      return
    }
    try {
      // Backend expects rows: [one object per row to predict].
      const res = await predict(selectedModel, [parsed])
      setPrediction(res.predictions)
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Prediction failed.')
    }
  }

  // Flat metrics straight from the backend (no nested `metrics` object).
  const metrics: { label: string; value: number }[] = []
  if (result) {
    if (result.accuracy != null) metrics.push({ label: 'Accuracy', value: result.accuracy })
    if (result.precision != null) metrics.push({ label: 'Precision', value: result.precision })
    if (result.recall != null) metrics.push({ label: 'Recall', value: result.recall })
    if (result.f1 != null) metrics.push({ label: 'F1 score', value: result.f1 })
    if (result.r2 != null) metrics.push({ label: 'R²', value: result.r2 })
    if (result.mae != null) metrics.push({ label: 'MAE', value: result.mae })
    if (result.rmse != null) metrics.push({ label: 'RMSE', value: result.rmse })
    if (result.inertia != null) metrics.push({ label: 'Inertia', value: result.inertia })
  }

  return (
    <div className="space-y-4">
      <DatasetPicker />
      {!currentDatasetId ? (
        <EmptyState title="No dataset selected" description="Pick a dataset to train a model on it." />
      ) : (
        <>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Train a model</h2>
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Task</label>
                <select value={task} onChange={(e) => { const t = e.target.value as MlTask; setTask(t); setModel(MODEL_OPTIONS[t][0].value) }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none">
                  <option value="classification">Classification</option>
                  <option value="regression">Regression</option>
                  <option value="clustering">Clustering</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Model</label>
                <select value={model} onChange={(e) => setModel(e.target.value as MlModelName)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none">
                  {MODEL_OPTIONS[task].map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              </div>
              {task !== 'clustering' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Target column</label>
                  <select value={target} onChange={(e) => setTarget(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none">
                    {columns.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div className="mt-4">
              <p className="mb-2 text-xs font-medium text-slate-600">Features</p>
              <div className="flex flex-wrap gap-2">
                {columns.map((c) => (
                  <label key={c} className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium ${features.includes(c) ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-300 text-slate-600'}`}>
                    <input type="checkbox" className="hidden" checked={features.includes(c)} onChange={() => toggleFeature(c)} />
                    {c}
                  </label>
                ))}
              </div>
            </div>
            <button onClick={handleTrain} disabled={training} className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
              {training ? 'Training…' : 'Train model'}
            </button>
          </div>

          {result && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Training result</h2>
              <p className="text-sm text-slate-600">
                Model ID: <code>{result.model_id}</code> · Task: {result.task} · Model: {result.model}
                {result.target ? ` · Target: ${result.target}` : ''}
              </p>
              {result.cluster_sizes && (
                <p className="mt-2 text-sm text-slate-600">
                  Cluster sizes: {Object.entries(result.cluster_sizes).map(([k, v]) => `cluster ${k}: ${v}`).join(' · ')}
                </p>
              )}
              <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                {metrics.map((m) => (
                  <div key={m.label} className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">{m.label}</p>
                    <p className="text-lg font-bold text-slate-900">{m.value.toFixed(4)}</p>
                  </div>
                ))}
              </div>
              {result.confusion_matrix && result.confusion_labels && (
                <div className="mt-4">
                  <p className="mb-2 text-sm font-medium text-slate-700">Confusion matrix</p>
                  <table className="text-sm">
                    <thead>
                      <tr>
                        <th className="px-2 py-1 text-left text-slate-500" />
                        {result.confusion_labels.map((l) => (
                          <th key={l} className="px-4 py-1 text-center text-slate-500">{l}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {result.confusion_matrix.map((row, i) => (
                        <tr key={i}>
                          <th className="px-2 py-1 text-left text-slate-500">{result.confusion_labels?.[i]}</th>
                          {row.map((cell, j) => (
                            <td key={j} className={`border border-slate-200 px-4 py-2 text-center ${i === j ? 'bg-blue-50 font-semibold' : ''}`}>
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {result.feature_importances && result.feature_importances.length > 0 && (
                <div className="mt-4">
                  <p className="mb-2 text-sm font-medium text-slate-700">Feature importances</p>
                  <ul className="space-y-1 text-sm text-slate-700">
                    {result.feature_importances.map((fi) => (
                      <li key={fi.feature} className="flex justify-between gap-4">
                        <span>{fi.feature}</span>
                        <span className="font-medium">{fi.importance.toFixed(4)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Saved models</h2>
              {models.length === 0 ? (
                <p className="text-sm text-slate-500">No models saved yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {models.map((m) => (
                    <li key={m.model_id} className="flex items-center justify-between py-2 text-sm">
                      <span className="font-medium text-slate-800">{m.model || m.model_id}</span>
                      <span className="text-slate-500">{m.task || ''} {m.target ? `· ${m.target}` : ''} · <code>{m.model_id}</code></span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Predict</h2>
              <select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)} className="mb-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none">
                <option value="">Select a model…</option>
                {models.map((m) => (
                  <option key={m.model_id} value={m.model_id}>{m.model || m.model_id}{m.target ? ` (${m.target})` : ''}</option>
                ))}
              </select>
              <textarea value={predictInput} onChange={(e) => setPredictInput(e.target.value)} rows={3} placeholder='{"age": 34, "income": 50000}' className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-500 focus:outline-none" />
              <button onClick={handlePredict} className="mt-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">Predict</button>
              {prediction && (
                <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">
                  <p className="font-semibold text-slate-900">Prediction{ prediction.length > 1 ? 's' : ''}:</p>
                  <ul className="mt-1 list-disc pl-5 text-slate-700">
                    {prediction.map((p, i) => (
                      <li key={i}>{typeof p === 'object' ? JSON.stringify(p) : String(p)}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

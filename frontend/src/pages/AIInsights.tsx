import { useState } from 'react'
import { Lightbulb, ListChecks, Send, BarChart3 } from 'lucide-react'
import DatasetPicker from '../components/DatasetPicker'
import EmptyState from '../components/EmptyState'
import { askInsight, getInsights } from '../lib/api'
import type { InsightsResponse } from '../lib/api'
import { useStore } from '../lib/store'

export default function AIInsights() {
  const { currentDatasetId, toast, logActivity } = useStore()
  const [result, setResult] = useState<InsightsResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [asking, setAsking] = useState(false)
  const [generated, setGenerated] = useState(false)

  const generate = async () => {
    if (!currentDatasetId) return
    setLoading(true)
    try {
      const res = await getInsights(currentDatasetId)
      setResult(res)
      setGenerated(true)
      logActivity('Generated AI insights')
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Could not generate insights.')
    } finally {
      setLoading(false)
    }
  }

  const ask = async () => {
    if (!currentDatasetId || !question.trim()) return
    setAsking(true)
    try {
      // Same /insights endpoint, with a question — answer comes from res.answer.
      const res = await askInsight(currentDatasetId, question.trim())
      setAnswer(res.answer || 'No answer returned.')
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Could not answer the question.')
    } finally {
      setAsking(false)
    }
  }

  const insights = result?.insights || []
  const recommendations = result?.recommendations || []
  const suggestions = result?.chart_suggestions || []

  return (
    <div className="space-y-4">
      <DatasetPicker />
      {!currentDatasetId ? (
        <EmptyState title="No dataset selected" description="Pick a dataset to generate AI insights for it." />
      ) : (
        <>
          <div className="flex items-center gap-3">
            <button onClick={generate} disabled={loading} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
              {loading ? 'Generating…' : 'Generate insights'}
            </button>
            {generated && insights.length === 0 && <span className="text-sm text-slate-500">No insights returned.</span>}
          </div>

          {insights.length > 0 && (
            <div className="space-y-3">
              {insights.map((text, i) => (
                <div key={i} className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                  <div className="flex items-start gap-2">
                    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
                    <p className="text-sm text-slate-700">{text}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {recommendations.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
                <ListChecks className="h-4 w-4 text-slate-500" /> Recommendations
              </h2>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                {recommendations.map((rec, i) => (
                  <li key={i}>{rec}</li>
                ))}
              </ul>
            </div>
          )}

          {suggestions.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
                <BarChart3 className="h-4 w-4 text-slate-500" /> Suggested charts
              </h2>
              <ul className="space-y-2 text-sm text-slate-700">
                {suggestions.map((s, i) => (
                  <li key={i}>
                    <span className="font-medium capitalize">{s.chart}</span>
                    {s.x ? ` — x: ${s.x}` : ''}
                    {s.y ? `, y: ${s.y}` : ''} · {s.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Ask a question about this dataset</h2>
            <div className="flex gap-2">
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') ask()
                }}
                placeholder="e.g. What is the average sales value?"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
              <button onClick={ask} disabled={asking || !question.trim()} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                <Send className="h-4 w-4" /> {asking ? 'Asking…' : 'Ask'}
              </button>
            </div>
            {answer && (
              <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{answer}</div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

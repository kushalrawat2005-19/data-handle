import { useEffect, useState } from 'react'
import { listDatasets } from '../lib/api'
import type { Dataset } from '../lib/api'
import { useStore } from '../lib/store'

/** Dropdown of backend datasets, synced with the store's current dataset. */
export default function DatasetPicker({ onChange }: { onChange?: (d: Dataset | null) => void }) {
  const { currentDatasetId, setCurrentDatasetId } = useStore()
  const [datasets, setDatasets] = useState<Dataset[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    listDatasets()
      .then(setDatasets)
      .catch((e: Error) => setError(e.message))
  }, [])

  if (error) {
    return (
      <p className="text-sm text-amber-700">
        Could not load datasets — backend may be offline. Import data first or check the backend.
      </p>
    )
  }

  return (
    <select
      value={currentDatasetId || ''}
      onChange={(e) => {
        const id = e.target.value || null
        setCurrentDatasetId(id)
        onChange?.(datasets.find((d) => d.id === id) || null)
      }}
      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
    >
      <option value="">Select a dataset…</option>
      {datasets.map((d) => (
        <option key={d.id} value={d.id}>
          {d.name} {d.rows != null ? `(${Number(d.rows).toLocaleString()} rows)` : ''}
        </option>
      ))}
    </select>
  )
}

/** Parse a CSV text into {columns, rows} — used for offline/sample fallbacks. */
export function parseCsv(text: string): { columns: string[]; rows: Record<string, unknown>[] } {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim() !== '')
  if (lines.length === 0) return { columns: [], rows: [] }
  const split = (line: string) => line.split(',').map((s) => s.trim().replace(/^"|"$/g, ''))
  const columns = split(lines[0])
  const rows = lines.slice(1).map((line) => {
    const vals = split(line)
    const row: Record<string, unknown> = {}
    columns.forEach((c, i) => {
      const v = vals[i] ?? ''
      const n = Number(v)
      row[c] = v !== '' && !Number.isNaN(n) ? n : v
    })
    return row
  })
  return { columns, rows }
}

/** Download helper used by export buttons. */
export function downloadFile(filename: string, content: string | Blob, mime = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/** Serialise an SVG element to a PNG file download (real chart export). */
export async function exportSvgToPng(svgEl: SVGSVGElement | null, filename: string) {
  if (!svgEl) return false
  const clone = svgEl.cloneNode(true) as SVGSVGElement
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const svgText = new XMLSerializer().serializeToString(clone)
  const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(svgBlob)
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('Could not render chart image'))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = img.width || 800
    canvas.height = img.height || 400
    const ctx = canvas.getContext('2d')
    if (!ctx) return false
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0)
    await new Promise<void>((resolve) => canvas.toBlob((b) => {
      if (b) downloadFile(filename, b, 'image/png')
      resolve()
    }, 'image/png'))
    return true
  } finally {
    URL.revokeObjectURL(url)
  }
}

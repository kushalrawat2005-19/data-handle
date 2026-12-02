import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Sidebar from './components/Sidebar'
import TopBar from './components/TopBar'
import Toast from './components/Toast'
import { useStore } from './lib/store'
import Overview from './pages/Overview'
import Projects from './pages/Projects'
import DataImport from './pages/DataImport'
import DataExplorer from './pages/DataExplorer'
import DataCleaning from './pages/DataCleaning'
import EDAStudio from './pages/EDAStudio'
import VisualizationStudio from './pages/VisualizationStudio'
import MLLab from './pages/MLLab'
import PredictiveAnalytics from './pages/PredictiveAnalytics'
import AIInsights from './pages/AIInsights'
import DashboardBuilder from './pages/DashboardBuilder'
import SQLWorkspace from './pages/SQLWorkspace'
import Reports from './pages/Reports'
import Settings from './pages/Settings'
import Auth from './pages/Auth'

const TITLES: Record<string, { title: string; subtitle?: string }> = {
  '/': { title: 'Overview', subtitle: 'Your analytics at a glance' },
  '/projects': { title: 'Projects', subtitle: 'Organise datasets into projects' },
  '/import': { title: 'Data Import', subtitle: 'Upload CSV / Excel / JSON files' },
  '/explorer': { title: 'Data Explorer', subtitle: 'Browse, search and sort your data' },
  '/cleaning': { title: 'Data Cleaning', subtitle: 'Fix missing values, duplicates and outliers' },
  '/eda': { title: 'EDA Studio', subtitle: 'Statistics, distributions and correlations' },
  '/visualize': { title: 'Visualization Studio', subtitle: 'Build charts from any dataset' },
  '/ml': { title: 'ML Lab', subtitle: 'Train, evaluate and use models' },
  '/predict': { title: 'Predictive Analytics', subtitle: 'Forecasts, anomalies and segments' },
  '/insights': { title: 'AI Insights', subtitle: 'Automatic findings and Q&A' },
  '/dashboards': { title: 'Dashboard Builder', subtitle: 'Compose your own dashboards' },
  '/sql': { title: 'SQL Workspace', subtitle: 'Query datasets with SQL' },
  '/reports': { title: 'Reports', subtitle: 'Export PDF, Excel and CSV reports' },
  '/settings': { title: 'Settings', subtitle: 'Profile, storage and app info' },
}

function Shell() {
  const location = useLocation()
  const meta = TITLES[location.pathname] || { title: 'DATA HANDLE' }
  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar title={meta.title} subtitle={meta.subtitle} />
        <main className="flex-1 overflow-y-auto p-6">
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/projects" element={<Projects />} />
            <Route path="/import" element={<DataImport />} />
            <Route path="/explorer" element={<DataExplorer />} />
            <Route path="/cleaning" element={<DataCleaning />} />
            <Route path="/eda" element={<EDAStudio />} />
            <Route path="/visualize" element={<VisualizationStudio />} />
            <Route path="/ml" element={<MLLab />} />
            <Route path="/predict" element={<PredictiveAnalytics />} />
            <Route path="/insights" element={<AIInsights />} />
            <Route path="/dashboards" element={<DashboardBuilder />} />
            <Route path="/sql" element={<SQLWorkspace />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
      <Toast />
    </div>
  )
}

export default function App() {
  const { user, authReady } = useStore()
  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-sm text-slate-500">Restoring your session…</p>
      </div>
    )
  }
  return (
    <HashRouter>
      <Routes>
        <Route path="/login" element={<Auth />} />
        <Route
          path="/*"
          element={user ? <Shell /> : <Navigate to="/login" replace />}
        />
      </Routes>
    </HashRouter>
  )
}

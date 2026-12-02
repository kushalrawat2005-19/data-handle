import { NavLink } from 'react-router-dom'
import {
  BarChart3,
  Brain,
  Database,
  FileText,
  Home,
  LayoutDashboard,
  Lightbulb,
  LineChart,
  FolderKanban,
  Settings,
  Sparkles,
  Table2,
  TerminalSquare,
  Upload,
  Wand2,
} from 'lucide-react'

export const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: Home },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/import', label: 'Data Import', icon: Upload },
  { to: '/explorer', label: 'Data Explorer', icon: Table2 },
  { to: '/cleaning', label: 'Data Cleaning', icon: Wand2 },
  { to: '/eda', label: 'EDA Studio', icon: BarChart3 },
  { to: '/visualize', label: 'Visualization', icon: LineChart },
  { to: '/ml', label: 'ML Lab', icon: Brain },
  { to: '/predict', label: 'Predictive Analytics', icon: Sparkles },
  { to: '/insights', label: 'AI Insights', icon: Lightbulb },
  { to: '/dashboards', label: 'Dashboards', icon: LayoutDashboard },
  { to: '/sql', label: 'SQL Workspace', icon: TerminalSquare },
  { to: '/reports', label: 'Reports', icon: FileText },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export default function Sidebar() {
  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="flex items-center gap-2 px-5 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-lg font-bold text-white">
          DH
        </div>
        <div>
          <p className="text-sm font-bold leading-tight text-slate-900">DATA HANDLE</p>
          <p className="text-xs text-slate-500">Desktop Analytics</p>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
                isActive
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-slate-200 px-5 py-3 text-xs text-slate-400">
        v1.0.0 · Local-first
      </div>
    </aside>
  )
}

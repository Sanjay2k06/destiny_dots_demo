import { Navigate, NavLink } from 'react-router-dom'
import {
  FiBarChart2,
  FiClipboard,
  FiClock,
  FiCode,
  FiFileText,
  FiHome,
  FiPieChart,
  FiVideo,
} from 'react-icons/fi'
import { useAuth } from '../context/AuthContext'
import { isDestinyEmbed } from '../services/api'
import Loader from './Loader'
import Navbar from './Navbar'
import Sidebar from './Sidebar'
import { motion } from 'framer-motion'

export default function ProtectedRoute({ children }) {
  const { user, loading, ssoError } = useAuth()
  const embedded = isDestinyEmbed()

  if (loading) return <Loader label="Connecting your Interview Preparation workspace..." />
  if (!user) {
    if (embedded && ssoError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="surface-card max-w-md w-full p-6 text-center space-y-3">
            <h2 className="text-lg font-bold text-slate-900">Interview Prep Service Connecting</h2>
            <p className="text-sm text-slate-600">{ssoError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-primary text-xs px-4 py-2"
            >
              Retry Connection
            </button>
          </div>
        </div>
      )
    }
    return <Navigate to="/login" replace />
  }

  const embedLinks = [
    { to: '/dashboard', label: 'Overview', icon: FiHome },
    { to: '/resume', label: 'Resume & JD Match', icon: FiFileText },
    { to: '/interviews', label: 'AI Interviews', icon: FiVideo },
    { to: '/take-test', label: 'Aptitude & Tests', icon: FiClipboard },
    { to: '/coding', label: 'Coding Arena', icon: FiCode },
    { to: '/results', label: 'Results', icon: FiBarChart2 },
    { to: '/history', label: 'History', icon: FiClock },
    { to: '/analytics', label: 'Analytics', icon: FiPieChart },
  ]

  if (embedded) {
    return (
      <div className="min-h-screen flex flex-col">
        <div className="sticky top-0 z-30 glass border-b border-slate-200 px-2.5 sm:px-5 py-2">
          <div className="max-w-[1600px] mx-auto flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto no-scrollbar">
            {embedLinks.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl text-xs font-semibold transition border ${
                    isActive
                      ? 'bg-primary-100 text-primary-800 border-primary-200'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`
                }
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </NavLink>
            ))}
          </div>
        </div>
        <motion.main
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="flex-1 min-w-0 px-3 sm:px-5 lg:px-6 py-4 sm:py-5 overflow-x-hidden"
        >
          <div className="w-full max-w-[1600px] mx-auto min-w-0">{children}</div>
        </motion.main>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <div className="flex flex-1 min-w-0">
        <Sidebar />
        <motion.main
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="flex-1 min-w-0 px-4 sm:px-6 lg:px-10 py-6 sm:py-8 min-h-[calc(100vh-64px)] overflow-x-hidden"
        >
          <div className="w-full max-w-[1600px] mx-auto">{children}</div>
        </motion.main>
      </div>
    </div>
  )
}

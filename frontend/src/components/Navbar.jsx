import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { FiLogOut, FiUser, FiMenu, FiX, FiShield, FiMoon, FiSun } from 'react-icons/fi'

export default function Navbar() {
  const { user, logout, theme, setTheme } = useAuth()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const isAdmin = Boolean(user?.is_admin || user?.is_staff)
  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  const mobileLinks = [
    { to: '/dashboard', label: 'Dashboard' },
    { to: '/resume', label: 'Resume & RAG' },
    { to: '/interviews', label: 'AI Interviews' },
    { to: '/take-test', label: 'Aptitude & Tests' },
    { to: '/coding', label: 'Coding Arena' },
    { to: '/results', label: 'Results & Reports' },
    { to: '/history', label: 'History' },
    { to: '/analytics', label: 'Analytics' },
    { to: '/profile', label: 'Profile' },
    ...(isAdmin
      ? [
          { to: '/admin-console', label: 'Admin Console' },
          { to: '/admin-users', label: 'Users & Students' },
        ]
      : []),
  ]

  return (
    <header className="sticky top-0 z-40 glass border-b border-slate-200/90">
      <nav className="px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {user && (
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="md:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100"
              aria-label="Toggle navigation menu"
            >
              {menuOpen ? <FiX className="w-5 h-5" /> : <FiMenu className="w-5 h-5" />}
            </button>
          )}
          <Link to="/dashboard" className="flex items-center gap-3 group">
            <span className="w-9 h-9 rounded-xl bg-primary-600 text-white font-extrabold text-sm flex items-center justify-center shadow-sm">
              PF
            </span>
            <div className="leading-tight">
              <span className="text-base font-extrabold text-slate-900 block">PrepForge AI</span>
              <span className="text-[11px] text-slate-500 font-medium hidden sm:block">
                Interview Readiness &amp; Assessment Suite
              </span>
            </div>
          </Link>
        </div>

        {user && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
              aria-label="Toggle theme"
              className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-primary-300 hover:text-primary-700 transition"
            >
              {theme === 'dark' ? <FiSun className="w-4 h-4" /> : <FiMoon className="w-4 h-4" />}
            </button>
            {isAdmin && (
              <Link
                to="/admin-console"
                className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1.5 rounded-full hover:bg-amber-100 transition"
              >
                <FiShield className="w-3.5 h-3.5" /> Admin Console
              </Link>
            )}
            <Link
              to="/profile"
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 hover:border-primary-300 hover:text-primary-700 transition"
            >
              <FiUser className="w-4 h-4 text-slate-500" />
              <span className="hidden sm:inline font-semibold">{user.first_name || user.username}</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-transparent text-sm font-semibold text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition"
            >
              <FiLogOut className="w-4 h-4" /> <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        )}
      </nav>

      {user && menuOpen && (
        <div className="md:hidden bg-white border-t border-slate-200 px-4 py-3 flex flex-wrap gap-2">
          {mobileLinks.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                `px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                  isActive ? 'bg-primary-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </div>
      )}
    </header>
  )
}

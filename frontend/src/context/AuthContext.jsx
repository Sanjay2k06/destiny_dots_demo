import { createContext, useContext, useState, useEffect } from 'react'
import axios from 'axios'
import * as authService from '../services/authService'
import { isDestinyEmbed } from '../services/api'

const AuthContext = createContext(null)

function applyThemeClass(theme) {
  if (typeof document === 'undefined') return
  const resolved = theme === 'dark' ? 'dark' : 'light'
  document.documentElement.classList.toggle('dark', resolved === 'dark')
  localStorage.setItem('dd_prep_theme', resolved)
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [ssoError, setSsoError] = useState('')
  const [theme, setTheme] = useState(() => {
    if (typeof window === 'undefined') return 'light'
    const params = new URLSearchParams(window.location.search)
    return params.get('theme') || localStorage.getItem('dd_prep_theme') || 'light'
  })

  useEffect(() => {
    applyThemeClass(theme)
  }, [theme])

  useEffect(() => {
    const onMessage = (event) => {
      if (event.origin !== window.location.origin) return
      const payload = event.data
      if (!payload || typeof payload !== 'object') return
      if (payload.type === 'destiny-theme' && (payload.theme === 'dark' || payload.theme === 'light')) {
        setTheme(payload.theme)
      }
      if (payload.type === 'destiny-auth' && payload.access) {
        localStorage.setItem('access_token', payload.access)
        if (payload.refresh) localStorage.setItem('refresh_token', payload.refresh)
        if (payload.user) setUser(payload.user)
        setLoading(false)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    let active = true

    async function bootstrap() {
      const embedded = isDestinyEmbed()
      if (embedded) {
        try {
          const ssoRes = await axios.get('/api/prep-sso')
          if (active && ssoRes.data?.access) {
            localStorage.setItem('access_token', ssoRes.data.access)
            if (ssoRes.data.refresh) localStorage.setItem('refresh_token', ssoRes.data.refresh)
            setUser(ssoRes.data.user)
            setSsoError('')
            setLoading(false)
            return
          }
        } catch (err) {
          if (active) {
            setSsoError(
              err?.response?.data?.detail ||
                'Interview preparation backend is starting up or unreachable. Make sure the Django server is running.'
            )
          }
        }
      }

      const token = localStorage.getItem('access_token')
      if (token) {
        try {
          const res = await authService.getCurrentUser()
          if (active) setUser(res.data)
        } catch {
          localStorage.removeItem('access_token')
          localStorage.removeItem('refresh_token')
        }
      }
      if (active) setLoading(false)
    }

    bootstrap()
    return () => {
      active = false
    }
  }, [])

  const login = async (credentials) => {
    const res = await authService.login(credentials)
    localStorage.setItem('access_token', res.data.access)
    localStorage.setItem('refresh_token', res.data.refresh)
    setUser(res.data.user)
    return res.data
  }

  const signup = async (data) => {
    const res = await authService.signup(data)
    localStorage.setItem('access_token', res.data.access)
    localStorage.setItem('refresh_token', res.data.refresh)
    setUser(res.data.user)
    return res.data
  }

  const logout = async () => {
    const refresh = localStorage.getItem('refresh_token')
    try {
      await authService.logout(refresh)
    } catch {}
    localStorage.removeItem('access_token')
    localStorage.removeItem('refresh_token')
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, setUser, login, signup, logout, loading, ssoError, theme, setTheme }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}

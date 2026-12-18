import axios from 'axios'

export function isDestinyEmbed() {
  if (typeof window === 'undefined') return false
  const params = new URLSearchParams(window.location.search)
  if (params.get('embed') === 'destinydots') {
    sessionStorage.setItem('prep_embed', 'destinydots')
    return true
  }
  return (
    sessionStorage.getItem('prep_embed') === 'destinydots' ||
    window.location.pathname.startsWith('/prep-app')
  )
}

export function resolveApiBaseUrl() {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search)
    const fromQuery = params.get('apiBase')
    if (fromQuery) {
      sessionStorage.setItem('prep_api_base', fromQuery)
      return fromQuery
    }
    if (window.location.pathname.startsWith('/prep-app')) {
      sessionStorage.setItem('prep_api_base', '/prep-api')
      return '/prep-api'
    }
    const stored = sessionStorage.getItem('prep_api_base')
    if (stored) return stored
  }
  return import.meta.env.VITE_API_BASE_URL || '/api'
}

const API_BASE_URL = resolveApiBaseUrl()

const api = axios.create({
  baseURL: API_BASE_URL,
})

api.interceptors.request.use((config) => {
  config.baseURL = resolveApiBaseUrl()
  const token = localStorage.getItem('access_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

let isRefreshing = false
let refreshQueue = []

function redirectOnAuthFailure() {
  localStorage.removeItem('access_token')
  localStorage.removeItem('refresh_token')
  if (isDestinyEmbed()) {
    window.location.reload()
  } else {
    window.location.href = '/login'
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config
    if (error.response?.status === 401 && !originalRequest._retry) {
      const refreshToken = localStorage.getItem('refresh_token')
      if (!refreshToken) {
        if (isDestinyEmbed()) {
          try {
            const ssoRes = await axios.get('/api/prep-sso')
            if (ssoRes.data?.access) {
              localStorage.setItem('access_token', ssoRes.data.access)
              if (ssoRes.data.refresh) localStorage.setItem('refresh_token', ssoRes.data.refresh)
              originalRequest._retry = true
              originalRequest.headers.Authorization = `Bearer ${ssoRes.data.access}`
              return api(originalRequest)
            }
          } catch {
            // fall through
          }
        }
        redirectOnAuthFailure()
        return Promise.reject(error)
      }
      if (isRefreshing) {
        return new Promise((resolve) => {
          refreshQueue.push(() => resolve(api(originalRequest)))
        })
      }
      originalRequest._retry = true
      isRefreshing = true
      try {
        const res = await axios.post(`${resolveApiBaseUrl()}/auth/token/refresh/`, { refresh: refreshToken })
        localStorage.setItem('access_token', res.data.access)
        isRefreshing = false
        refreshQueue.forEach((cb) => cb())
        refreshQueue = []
        return api(originalRequest)
      } catch (err) {
        isRefreshing = false
        redirectOnAuthFailure()
        return Promise.reject(err)
      }
    }
    return Promise.reject(error)
  }
)

export default api

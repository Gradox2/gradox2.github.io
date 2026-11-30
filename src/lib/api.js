import { RATE_LIMIT_MESSAGE } from './errors'

const configuredApiUrl = (import.meta.env.VITE_API_URL || '').trim()
const apiPort = (import.meta.env.VITE_API_PORT || '8080').trim()
const inferredApiUrl =
  typeof window !== 'undefined' && window.location?.hostname
    ? `${window.location.protocol}//${window.location.hostname}${apiPort ? `:${apiPort}` : ''}`
    : `http://localhost${apiPort ? `:${apiPort}` : ''}`
const API_BASE = (configuredApiUrl || inferredApiUrl).replace(/\/+$/, '')
const SESSION_KEY = 'gradox.session'
const SESSION_EVENT = 'gradox:session'
const SESSION_EXPIRED_EVENT = 'gradox:session-expired'
// Límites de tiempo de las llamadas de red: si la API no responde, abortamos el
// fetch en lugar de dejar la UI esperando indefinidamente (skeletons infinitos).
const NETWORK_TIMEOUT_MS = 25000
const REFRESH_TIMEOUT_MS = 15000

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'UNKNOWN' } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export const sessionStore = {
  read() {
    try {
      const raw = window.localStorage.getItem(SESSION_KEY)
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  },
  write(session) {
    if (!session?.token) {
      this.clear()
      return
    }
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    window.dispatchEvent(new CustomEvent(SESSION_EVENT, { detail: session }))
  },
  clear() {
    window.localStorage.removeItem(SESSION_KEY)
    window.dispatchEvent(new CustomEvent(SESSION_EVENT, { detail: null }))
  },
}

export const onSessionChange = (handler) => {
  const listener = (event) => handler(event.detail)
  window.addEventListener(SESSION_EVENT, listener)
  return () => window.removeEventListener(SESSION_EVENT, listener)
}

export const onSessionExpired = (handler) => {
  window.addEventListener(SESSION_EXPIRED_EVENT, handler)
  return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handler)
}

let refreshPromise = null
let expiryNotified = false

function expireSession() {
  sessionStore.clear()
  if (expiryNotified) return
  expiryNotified = true
  window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT))
  window.setTimeout(() => {
    expiryNotified = false
  }, 1000)
}

// fetch con límite de tiempo propio: el signal externo (React Query) y el
// timeout comparten el mismo AbortController. Si el caller cancela, su
// AbortError se propaga tal cual; si vence el tiempo, se traduce a ApiError.
async function fetchWithTimeout(url, options = {}, timeoutMs = NETWORK_TIMEOUT_MS) {
  const { signal, ...fetchOptions } = options
  const controller = new AbortController()

  // Si el signal externo aborta, abortamos también nuestro controller.
  const abortFromCaller = () => controller.abort()
  if (signal) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', abortFromCaller)
  }

  let timedOut = false
  const timer = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  try {
    return await fetch(url, { ...fetchOptions, signal: controller.signal })
  } catch (error) {
    if (timedOut) {
      throw new ApiError(
        'La conexión con Gradox tardó demasiado. Comprueba tu red e inténtalo de nuevo.',
        { code: 'NETWORK_TIMEOUT' },
      )
    }
    throw error
  } finally {
    window.clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', abortFromCaller)
  }
}

async function refreshSession() {
  const session = sessionStore.read()
  if (!session?.refreshToken) return null

  if (!refreshPromise) {
    // El refresh tiene un límite más corto que request(): si expira devolvemos
    // null y el flujo existente hace logout local, sin lanzar al usuario.
    refreshPromise = fetchWithTimeout(
      `${API_BASE}/api/auth/token/refresh`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      },
      REFRESH_TIMEOUT_MS,
    )
      .then(async (response) => {
        if (!response.ok) return null
        const data = await response.json()
        const next = {
          token: data.token,
          refreshToken: data.refreshToken,
          username: data.username,
          role: data.role,
          degreeId: data.degreeId,
          degreeCode: data.degreeCode,
          degreeName: data.degreeName,
          isPlatformAdmin: data.isPlatformAdmin,
        }
        sessionStore.write(next)
        return next
      })
      .catch(() => null)
      .finally(() => {
        refreshPromise = null
      })
  }

  return refreshPromise
}

async function parseResponse(response) {
  if (response.status === 204) return null
  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    return response.json()
  }
  const text = await response.text()
  return text || null
}

function messageFromPayload(payload, fallback) {
  if (typeof payload === 'string' && payload.trim()) return payload
  return payload?.errorMessage || payload?.message || fallback
}

async function request(
  path,
  { method = 'GET', body, form = false, auth = true, retry = true, signal } = {},
) {
  const session = sessionStore.read()
  const headers = { Accept: 'application/json' }

  if (auth && session?.token) {
    headers.Authorization = `Bearer ${session.token}`
  }

  let requestBody
  if (body !== undefined && body !== null) {
    if (form) {
      requestBody = body
    } else {
      headers['Content-Type'] = 'application/json'
      requestBody = JSON.stringify(body)
    }
  }

  let response
  try {
    response = await fetchWithTimeout(`${API_BASE}/${path.replace(/^\/+/, '')}`, {
      method,
      headers,
      body: requestBody,
      signal,
    })
  } catch (error) {
    // El timeout propio llega ya traducido a ApiError: se respeta tal cual.
    if (error instanceof ApiError) throw error
    if (error.name === 'AbortError') throw error
    throw new ApiError(
      'No se pudo conectar con Gradox. Comprueba que la API esté disponible e inténtalo de nuevo.',
      { code: 'NETWORK_ERROR' },
    )
  }

  if (response.status === 401 && auth) {
    if (retry) {
      const refreshed = await refreshSession()
      if (refreshed) {
        return request(path, { method, body, form, auth, retry: false, signal })
      }
    }
    // El access token ya no vale y el refresh tampoco (contraseña cambiada, grado
    // corregido por administración o sesión revocada): logout local y redirección.
    if (session?.token) expireSession()
  }

  const payload = await parseResponse(response)

  if (!response.ok) {
    const code = payload?.errorCode || `HTTP_${response.status}`
    const fallback =
      code === 'DEGREE_SCOPE_FORBIDDEN'
        ? 'Solo los estudiantes de este grado pueden participar.'
        : code === 'DEGREE_REQUIRED'
          ? 'Debes seleccionar un grado antes de participar.'
          : response.status === 401
            ? 'Tu sesión ha caducado. Inicia sesión de nuevo.'
            : response.status === 403
              ? 'No tienes permisos para realizar esta acción.'
              : response.status === 429
                ? RATE_LIMIT_MESSAGE
                : 'La operación no se pudo completar.'
    const message =
      code === 'RATE_LIMIT_EXCEEDED'
        ? RATE_LIMIT_MESSAGE
        : messageFromPayload(payload, fallback)
    throw new ApiError(message, {
      status: response.status,
      code,
    })
  }

  return payload
}

const qs = (params = {}) => {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value))
    }
  })
  const value = search.toString()
  return value ? `?${value}` : ''
}

export const api = {
  auth: {
    login: (payload) =>
      request('api/auth/login', { method: 'POST', body: payload, auth: false }),
    register: (payload) =>
      request('api/auth/register', { method: 'POST', body: payload, auth: false }),
    confirmVerification: (token) =>
      request(`api/auth/verify/confirm${qs({ token })}`, {
        method: 'POST',
        auth: false,
      }),
    resendVerification: (email) =>
      request('api/auth/verify/resend', {
        method: 'POST',
        body: { email },
        auth: false,
      }),
    logout: (refreshToken) =>
      request('api/auth/logout', { method: 'POST', body: { refreshToken }, auth: false }),
    requestPasswordReset: (email) =>
      request('api/auth/password/reset-request', {
        method: 'POST',
        body: { email },
        auth: false,
      }),
    resetPassword: (payload) =>
      request('api/auth/password/reset', {
        method: 'POST',
        body: payload,
        auth: false,
      }),
  },

  users: {
    me: () => request('users/me'),
    updateMe: (payload) => request('users/me', { method: 'PUT', body: payload }),
    uploadPhoto: (file) => {
      const data = new FormData()
      data.append('file', file)
      return request('users/me/profile-picture', { method: 'PUT', body: data, form: true })
    },
    deletePhoto: () => request('users/me/profile-picture', { method: 'DELETE' }),
    publicProfile: (id) => request(`users/${id}`),
  },

  degrees: {
    list: () => request('degrees', { auth: false }),
    get: (id) => request(`degrees/${id}`, { auth: false }),
    courses: (id) => request(`degrees/${id}/courses`, { auth: false }),
    subjects: (id) => request(`degrees/${id}/subjects`, { auth: false }),
  },

  subjects: {
    get: (id) => request(`subjects/${id}`, { auth: false }),
  },

  courses: {
    get: (id) => request(`courses/${id}`, { auth: false }),
  },

  files: {
    list: (signal) => request('files/all', { signal }),
    page: (params = {}, signal) => request(`files${qs(params)}`, { signal }),
    get: (id, signal) => request(`files/${id}`, { signal }),
    download: (id) => request(`files/${id}/download`),
    vote: (id, upvote) =>
      request(`files/${id}/vote/${upvote}`, { method: 'POST' }),
    retractVote: (id) => request(`files/${id}/vote`, { method: 'DELETE' }),
    requestDeletion: (id) => request(`files/${id}`, { method: 'DELETE' }),
    updateVisibility: (id, visibilityLevel) =>
      request(`files/${id}/visibility`, { method: 'PUT', body: visibilityLevel }),
  },

  forum: {
    list: (fileId, page = 0, size = 20) =>
      request(`files/${fileId}/comments${qs({ page, size })}`),
    create: (fileId, payload) =>
      request(`files/${fileId}/comments`, { method: 'POST', body: payload }),
    edit: (fileId, commentId, content) =>
      request(`files/${fileId}/comments/${commentId}`, {
        method: 'PUT',
        body: { content },
      }),
    remove: (fileId, commentId) =>
      request(`files/${fileId}/comments/${commentId}`, { method: 'DELETE' }),
    lock: (fileId) =>
      request(`files/${fileId}/thread/lock`, { method: 'POST' }),
    unlock: (fileId) =>
      request(`files/${fileId}/thread/lock`, { method: 'DELETE' }),
  },

  proposals: {
    list: () => request('uploadProposal'),
    get: (id) => request(`uploadProposal/${id}`),
    create: (formData) =>
      request('uploadProposal/upload', { method: 'POST', body: formData, form: true }),
    remove: (id) => request(`uploadProposal/${id}`, { method: 'DELETE' }),
    download: (id) => request(`uploadProposal/${id}/download`),
  },

  votes: {
    mine: (proposalId) => request(`vote/${proposalId}`),
    results: (proposalId) => request(`vote/${proposalId}/results`),
    vote: (proposalId, upvote) =>
      request(`vote/${proposalId}/${upvote}`, { method: 'POST' }),
    retract: (proposalId) => request(`vote/${proposalId}`, { method: 'DELETE' }),
  },

  promotions: {
    request: () => request('promoteProposal/request', { method: 'POST' }),
    cancel: () => request('promoteProposal/delete', { method: 'DELETE' }),
    pending: () => request('promoteProposal/pending'),
    get: (id) => request(`promoteProposal/${id}`),
    demote: (userId) => request(`promoteProposal/demote/${userId}`, { method: 'POST' }),
  },

  stats: {
    get: (signal) => request('stats', { signal }),
    uptime: (signal) => request('stats/uptime', { signal }),
  },

  badges: {
    list: () => request('badges'),
  },

  config: {
    get: () => request('vote-config'),
    propose: (payload) => request('vote-config', { method: 'PUT', body: payload }),
  },

  admin: {
    proposals: (page = 0, size = 20) =>
      request(`admin/proposals${qs({ page, size })}`),
    banned: (page = 0, size = 20) =>
      request(`admin/users/banned${qs({ page, size })}`),
    ban: (userId, reason) =>
      request(`admin/users/${userId}/ban${qs({ reason })}`, { method: 'PUT' }),
    unban: (userId) =>
      request(`admin/users/${userId}/unban`, { method: 'PUT' }),
    changeUserDegree: (userId, payload) =>
      request(`admin/users/${userId}/degree`, { method: 'PATCH', body: payload }),
    audit: (params = {}) => request(`admin/audit${qs(params)}`),
  },
}

export { API_BASE }

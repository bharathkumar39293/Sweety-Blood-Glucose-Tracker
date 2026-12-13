const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api'

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

function getCookie(name) {
  const prefix = `${name}=`
  const cookie = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))

  return cookie ? cookie.slice(prefix.length) : ''
}

async function request(path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' }
  const options = { method, credentials: 'include', headers }

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    options.body = JSON.stringify(body)
  }

  if (['POST', 'PATCH', 'DELETE'].includes(method) &&
      !path.startsWith('/auth/login') &&
      !path.startsWith('/auth/register')) {
    const csrfToken = getCookie('csrf_token')
    if (!csrfToken) {
      throw new ApiError('Your security token is missing. Please sign in again.', 403)
    }
    headers['X-CSRF-Token'] = csrfToken
  }

  const response = await fetch(`${API_BASE_URL}${path}`, options)
  if (response.status === 204) return null

  let payload
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (!response.ok) {
    throw new ApiError(
      payload?.error || 'Something went wrong. Please try again.',
      response.status,
      payload?.code,
    )
  }

  return payload
}

export function register(details) {
  return request('/auth/register', { method: 'POST', body: details })
}

export function login(credentials) {
  return request('/auth/login', { method: 'POST', body: credentials })
}

export function logout() {
  return request('/auth/logout', { method: 'POST' })
}

export function getReadings() {
  return request('/readings')
}

export function getReports(date) {
  const query = date ? `?date=${encodeURIComponent(date)}` : ''
  return request(`/reports${query}`)
}

export function createReading(reading) {
  return request('/readings', { method: 'POST', body: reading })
}

export function updateReading(id, reading) {
  return request(`/readings/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: reading,
  })
}

export function deleteReading(id) {
  return request(`/readings/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function logoutDirector(getCsrfToken) {
  const csrf = await fetch('/api/csrf/', { credentials: 'include', cache: 'no-store' })
  if (!csrf.ok) throw new Error('Could not refresh the session token.')
  const token = getCsrfToken()
  if (!token) throw new Error('Missing session token.')
  const response = await fetch('/api/management/auth/logout/', {
    method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': token },
  })
  // A previous request may have logged out even if the response was lost.
  if ([401, 403].includes(response.status) && !await hasDirectorSession()) return
  if (!response.ok || (await response.json())?.detail !== 'Logged out.') {
    throw new Error('Could not confirm log out.')
  }
}

export async function hasDirectorSession(signal) {
  const response = await fetch('/api/management/status/', {
    credentials: 'include', cache: 'no-store', signal,
  })
  if (response.status === 401 || response.status === 403) return false
  if (!response.ok || (await response.json()).authenticated !== true) {
    throw new Error('Could not verify your session.')
  }
  return true
}

export async function directorData(resource, signal) {
  const response = await fetch(`/api/management/${resource}/`, {
    credentials: 'include', cache: 'no-store', signal,
  })
  if (!response.ok) throw new Error('Management data could not be loaded.')
  return response.json()
}

export async function readImportResponse(response) {
  const body = await response.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('The import service returned an unexpected response. Check the subject list before retrying.')
  }
  return body
}

export function classTypeError(body) {
  const message = body?.detail || body?.name?.[0] || body?.starts_at?.[0] || body?.ends_at?.[0] ||
    body?.non_field_errors?.[0]
  if (typeof message !== 'string' || !message) return 'Class type could not be saved. Check the name and hours.'
  return message[0].toUpperCase() + message.slice(1)
}

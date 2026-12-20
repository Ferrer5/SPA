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

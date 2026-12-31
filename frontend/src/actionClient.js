function errorText(body) {
  return typeof body?.detail === 'string' ? body.detail : Object.entries(body || {}).map(([key, value]) => key.replaceAll('_', ' ') + ': ' + (Array.isArray(value) ? value.join(' ') : value)).join('; ') || 'Request failed.'
}

export async function request(path, method = 'GET', data) {
  const headers = {'Content-Type': 'application/json'}
  if (method !== 'GET') {
    await fetch('/api/csrf/', { credentials: 'include' })
    headers['X-CSRFToken'] = decodeURIComponent(document.cookie.split('; ').find(c => c.startsWith('csrftoken='))?.split('=').slice(1).join('=') || '')
  }
  const response = await fetch('/api/management/' + path, {method, credentials: 'include', headers, body: data === undefined ? undefined : JSON.stringify(data)})
  if (response.ok && response.headers.get('content-type')?.includes('spreadsheetml')) {
    const link = document.createElement('a')
    link.download = path.split('/')[1] + '.xlsx'
    link.href = URL.createObjectURL(await response.blob())
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    return {detail: 'Excel export ready.'}
  }
  const body = response.status === 204 ? null : await response.json().catch(() => null)
  if (response.status !== 204 && !body) throw new Error('Unexpected response. Refresh and check the record before retrying.')
  if (!response.ok) throw Object.assign(new Error(errorText(body)), {body, status:response.status})
  return body
}

export const teacherName = row => [row.first_name, row.middle_initial, row.last_name].filter(Boolean).join(' ')
export function teacherLabel(row, teachers = []) {
  const name = teacherName(row)
  return teachers.some(t => t.id !== row.id && teacherName(t).toLowerCase() === name.toLowerCase())
    ? name + ' (T-' + String(row.id).padStart(3,'0') + ')' : name
}
export const nameOf = row => row.name || row.code || row.program_code || teacherName(row)
export const readOnly = year => Boolean(year?.locked || year?.archived)

export function optionsFor(kind, row, year) {
  if (kind === 'years') {
    return [
      ['terms', 'Manage terms'], ['summary', 'View summary'], ['copy', 'Copy to new year'],
      ...(!readOnly(row) ? [['rename', 'Edit year']] : []),
      ...(!row.archived ? [row.is_current ? ['unset', 'Clear current'] : ['current', 'Set as current']] : []),
      ...(!row.archived ? [row.locked ? ['unlock', 'Unlock'] : ['lock', 'Lock']] : []),
      row.archived ? ['restore', 'Restore'] : ['archive', 'Archive'],
      ...(!readOnly(row) && !row.is_current ? [['delete', 'Delete year']] : []),
    ]
  }
  if (kind === 'curricula') {
    const actions = [['validate', 'Check completeness & conflicts'], ['print', 'Preview / Print'],
      ['copy', 'Duplicate / Copy to term']]
    if (readOnly(year)) return actions
    if (row.status === 'Published') return [...actions, ['unpublish', 'Unpublish']]
    return [['edit', 'Edit details'], ['subjects', 'Select subjects'], ['instructors', 'Assign instructors'],
      ['plot', 'Schedule classes'], ['review', 'Review schedule'], ['signatories', 'Edit signatories'],
      ...actions, ['publish', 'Review & publish'], ['reset', 'Reset schedule'], ['delete', 'Delete draft']]
  }
  const choices = kind === 'subjects' ? [['details', 'View details'], ['edit', 'Edit subject'], ['usage', 'Usage & instructors'], ['hours', 'Update assigned hours'],
    ['duplicate', 'Duplicate subject']] : [
    ...(kind === 'teachers' && row.is_active ? [['assign','Manage section assignments']] : []),
    ['schedule', kind === 'teachers' ? 'Teaching load & subjects' : 'Weekly occupancy'],
    ['availability', 'Availability & vacant times'],
    ['transfer', kind === 'teachers' ? 'Reassign classes' : 'Transfer classes'],
    ['print', 'Print schedule'],
  ]
  return [...choices, ['export', 'Export Excel'], row.is_active ? ['deactivate', 'Deactivate'] : ['activate', 'Reactivate']]
}

export function freeSlots(day, shift, meetings, blocks, breaks) {
  const intervals = [...meetings, ...blocks].filter(m => m.day === day).concat(breaks)
    .sort((a, b) => a.start - b.start)
  let start = shift.start
  const result = []
  for (const interval of intervals) {
    if (interval.start >= shift.end) break
    if (interval.start > start) result.push([start, interval.start])
    start = Math.max(start, interval.end)
  }
  if (start < shift.end) result.push([start, shift.end])
  return result
}

export function loadTotals(report) {
  const ends = new Map()
  let scheduled = 0
  for (const row of [...report.meetings].sort((a,b) => a.start-b.start)) {
    const previous = ends.get(row.day) ?? 0
    scheduled += Math.max(0, row.end-Math.max(previous,row.start))
    ends.set(row.day,Math.max(previous,row.end))
  }
  const total = key => report.assignments.reduce((sum, row) => sum + row[key], 0)
  return { units: total('units'), assigned: total('minutes'), scheduled }
}
export const assignmentKey = row => row.id+'/' + row.component

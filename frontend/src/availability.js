import { useEffect, useState } from 'react'

export const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export function minutes(time) {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

export function clock(value) {
  if (!Number.isInteger(value)) return '—'
  if (value >= 1440) return 'Outside this day'
  return [Math.floor(value / 60), value % 60].map(n => String(n).padStart(2, '0')).join(':')
}

export function timeLabel(value) {
  return (Math.floor(value / 60) % 12 || 12) + ':' + String(value % 60).padStart(2, '0') +
    (value < 720 ? ' AM' : ' PM')
}

export function timeRange(start, end, compact = false) {
  const first = timeLabel(start)
  const last = timeLabel(end)
  const samePeriod = first.slice(-2) === last.slice(-2)
  return (compact || samePeriod ? first.slice(0, -3) : first) + '–' + (compact ? last.slice(0, -3) : last)
}

export function useAvailability(subjectId, form, original) {
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState(null)
  const query = new URLSearchParams({
    instructor: form?.instructor ?? '', room: form?.room ?? '', editing: original?.id ?? '',
  })
  const url = form ? `/api/management/curriculum-subjects/${subjectId}/availability/?${query}` : ''
  const key = `${url}#${revision}`
  useEffect(() => {
    if (!url) return
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(url, { credentials: 'include', signal: controller.signal })
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!Array.isArray(data.bookings) || !Number.isInteger(data.start) || !Number.isInteger(data.end) ||
            data.end <= data.start) throw new Error()
        if (!controller.signal.aborted) setResult({ key, data })
      } catch {
        if (!controller.signal.aborted) setResult({ key, failed: true })
      }
    }
    load()
    return () => controller.abort()
  }, [key, url])

  // Never use a previous instructor's response while a new request is pending.
  const current = result?.key === key ? result : null
  return { data: current?.data, failed: current?.failed, refresh: () => setRevision(n => n + 1) }
}

export function resources(row, form, section) {
  const matches = []
  if (row.instructor === Number(form.instructor)) matches.push(['instructor', row.teacher])
  if (row.room === Number(form.room)) matches.push(['room', /^room\b/i.test(row.room_name) ? row.room_name : 'Room ' + row.room_name])
  if (row.section === section) matches.push(['section', row.section_name])
  return matches
}

export function findConflicts(data, form) {
  const start = minutes(form.start_time)
  const end = start + Number(form.duration_minutes)
  if (!data || !(end > start)) return []
  return data.bookings.filter(row => row.day === form.day && start < row.end && end > row.start)
}

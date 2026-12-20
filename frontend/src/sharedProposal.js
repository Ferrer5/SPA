import { minutes } from './availability'

export const minimumMinutes = 30
export function validDuration(value) {
  return Number.isInteger(Number(value)) && Number(value) >= minimumMinutes
}

export const sessionLabels = { combined: 'Combined Class', rotating: 'Rotating Instructor' }

export function member(subject, room, meeting) {
  return { curriculum_subject: Number(subject), room: Number(room), meeting }
}

export function proposal(form, participants, type, sessionId) {
  const rotating = type === 'rotating'
  return {
    session_id: sessionId, session_type: type, instructor: Number(form.instructor),
    room: rotating ? null : Number(form.room), day: form.day, start_time: form.start_time,
    duration_minutes: Number(form.duration_minutes), component: form.component,
    participants: participants.map(p => member(p.curriculum_subject, rotating ? p.room : form.room, p.meeting)),
  }
}

// An exact independent match or an entire existing group may be reviewed.
// The server independently validates every booking and signs the proposal.
export function invitation(subject, form, conflicts, section, editing) {
  if (!form.room || !form.instructor || !conflicts.length) return null
  const start = minutes(form.start_time)
  const existing = conflicts[0].shared_session
  if (conflicts.some(row => row.section === section || row.instructor !== Number(form.instructor)
    || row.component !== form.component || row.start !== start || row.end !== start + Number(form.duration_minutes)
    || row.shared_session !== existing)) return null
  if (!existing && conflicts.length !== 1) return null
  const rooms = conflicts.map(row => row.room)
  rooms.push(Number(form.room))
  const distinct = new Set(rooms).size
  if (distinct !== 1 && distinct !== rooms.length) return null
  const participants = conflicts.map(row => member(row.curriculum_subject, row.room, existing ? undefined : row.id))
  participants.push(member(subject.id, form.room))
  const data = proposal(form, participants, distinct === 1 ? 'combined' : 'rotating', existing || undefined)
  if (editing) data.participants.at(-1).editing = editing
  return data
}

// Only the visual layer merges simultaneous participant rows. Validation needs all IDs.
export function physicalBookings(rows) {
  const groups = new Map()
  for (const row of rows) {
    const key = row.shared_session
      ? [row.shared_session, row.instructor, row.day, row.start, row.end, row.component].join('/')
      : 'meeting/' + row.id
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  return [...groups.values()]
}

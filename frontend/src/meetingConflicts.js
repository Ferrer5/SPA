import { minutes } from './availability'

export const minimumMinutes = 30

// The server checks every overlap again. Room, section and availability
// conflicts always block saving, even if this instructor was approved.
export function classifyConflicts(conflicts, section, form, original) {
  const blocking = [], review = [], approved = []
  for (const row of conflicts) {
    if (row.unavailable || row.section === section || row.room === Number(form.room) ||
        row.instructor !== Number(form.instructor)) {
      blocking.push(row)
    } else if (row.approved && original && original.instructor === Number(form.instructor) &&
        original.day === form.day && original.component === form.component &&
        minutes(original.start_time) === minutes(form.start_time) &&
        minutes(original.end_time) === minutes(form.start_time) + Number(form.duration_minutes)) {
      approved.push(row)
    } else {
      review.push(row)
    }
  }
  return {blocking,review,approved}
}

// Return a whole-minute suggestion only when both pieces can be scheduled.
export function suggestedDuration(data, form, remaining) {
  const start = minutes(form.start_time)
  if (!data || !Number.isInteger(start) || start < data.start) return null
  let stop = data.end
  for (const row of [...(data.breaks || []), ...data.bookings]) {
    if ((row.day && row.day !== form.day) || row.end <= start) continue
    stop = Math.min(stop, row.start)
  }
  const gap = stop - start
  if (remaining <= gap && remaining >= minimumMinutes) return remaining
  const length = Math.min(gap, remaining - minimumMinutes)
  return length >= minimumMinutes ? length : null
}

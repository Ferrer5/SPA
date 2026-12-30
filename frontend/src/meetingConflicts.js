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

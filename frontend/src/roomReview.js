import { days, minutes } from './availability'

// A reopened draft can be newer than the room list loaded at sign-in.
export function sectionRooms(section, options = []) {
  if (!section?.default_room_name) return options
  const current = {id:section.default_room,name:section.default_room_name,is_active:section.default_room_active}
  if (!options.some(r => r.id === current.id)) return [...options,current]
  return options.map(r => r.id === current.id ? {...r,...current} : r)
}

export function roomReviewRows(meetings, roomId, availability) {
  return meetings.map(m => {
    const start = minutes(m.start_time)
    const end = minutes(m.end_time)
    const clash = availability.bookings.find(b => b.room === roomId && b.id !== m.id &&
      b.day === m.day && start < b.end && b.start < end)
    const reason = m.shared_session ? 'This legacy record needs review before a room change.' :
      clash?.unavailable ? 'Room marked unavailable.' :
      clash ? 'Room in use by '+clash.section_name+' · '+clash.code+'.' : ''
    return {...m,start,end,reason}
  }).sort((a,b) => days.indexOf(a.day)-days.indexOf(b.day) || a.start-b.start)
}

// Only the first preview starts with all eligible meetings checked. A recheck
// can reduce the reviewed set but must never add a newly available meeting.
export function reviewedMeetingIds(rows, checked) {
  return rows.filter(m => !m.reason && (checked === null || checked.includes(m.id))).map(m => m.id)
}

export function matchesRoomChange(section, room, ids) {
  if (section.default_room !== room) return false
  if (!ids) return true
  const moved = new Set(section.curriculum_subjects.flatMap(item =>
    item.meetings.filter(m => m.room === room && !m.shared_session).map(m => m.id)))
  return ids.every(id => moved.has(id))
}

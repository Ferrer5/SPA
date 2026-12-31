import WeekGrid from './WeekGrid'
import { useState } from 'react'
import { days, minutes, timeRange } from './availability'
import { freeSlots, loadTotals, nameOf, teacherLabel, teacherName } from './actionClient'

function duration(n) {
  return Math.floor(n / 60) + 'h ' + n % 60 + 'm'
}

export default function ResourceSchedule({ report, action, kind, row, resources, shifts, apply, busy, termName }) {
  const [shiftId, setShiftId] = useState('')
  const shift = shifts.find(s => String(s.id) === shiftId) || shifts[0]
  const teacher = kind === 'teachers'
  const { assignments, meetings, blocks, readonly } = report
  const displayTeacher = report.published_teacher ? {...row,...report.published_teacher} : row
  const { units, assigned, scheduled } = loadTotals(report)
  const ordered = [...meetings].sort((a,b) => days.indexOf(a.day) - days.indexOf(b.day) || a.start - b.start)
  const bookings = ordered.map(m => ({...m, detail:m.section+' · '+(teacher ? m.room : m.instructor)}))
  const breaks = report.breaks.filter(b => b.class_type === shift?.id)
    .map(b => ({start:minutes(b.start_time), end:minutes(b.end_time)}))
  const available = day => freeSlots(day, {start: minutes(shift.starts_at), end: minutes(shift.ends_at)},
    meetings, blocks, breaks).map(([start,end]) => timeRange(start,end)).join(', ')
  const transfer = action === 'transfer' && !readonly
  const select = (entry, isClass) => transfer && isClass === teacher && entry.status === 'Draft' && !entry.shared &&
    <input name={teacher ? 'components' : 'ids'} type="checkbox" value={teacher ? JSON.stringify([entry.id,entry.component]) : entry.id} />
  return <>
    <div className="resource-print">
      <h3>{teacher ? teacherLabel(displayTeacher,resources) : nameOf(row)} · {termName}</h3>
      {teacher && <p>{units} section units · {duration(assigned)} required across sections</p>}
      <p>{duration(scheduled)} scheduled per week. {teacher && 'Overlapping time counts once.'}</p>
      {teacher && <>
        <h3>Assigned subjects</h3>
        {!assignments.length && <p>No assignments in this term.</p>}
        {assignments.map(m => <label className="action-line" key={m.id + m.component}>{select(m,true)}
          <span>{m.section} · {m.code} {m.component}
            {m.published_name && m.published_name !== teacherName(displayTeacher) && ' · '+m.published_name} · {m.units} units · {duration(m.minutes)} required · {duration(m.booked_minutes ?? 0)} scheduled for this instructor · {m.status}{m.instructors?.length > 1 && ' · Team'}</span>
        </label>)}
      </>}
      <h3>Weekly schedule</h3>
      <WeekGrid shifts={action === 'availability' && shift ? [shift] : shifts}
        blocks={blocks} breaks={action === 'availability' ? report.breaks.filter(b => b.class_type === shift?.id) : []}
        meetings={bookings}/>
      {!ordered.length && <p>No classes scheduled this term.</p>}
      {ordered.map(m => <label className="action-line" key={m.id}>{select(m,false)}
        <span><strong>{m.day} · {timeRange(m.start,m.end)}</strong><br/>{m.section} · {m.code} {m.component}
          {' · '}{teacher ? m.room : m.instructor} · {m.status}</span>
      </label>)}
    </div>
    {readonly && <p>This year is read-only.</p>}
    {transfer && <>
      <p>Select draft {teacher ? 'classes' : 'meetings'} above.</p>
      <label>Transfer to<select name="target" required defaultValue="">
        <option value="">Choose {teacher ? 'instructor' : 'room'}</option>
        {resources.filter(r => r.is_active && r.id !== row.id).map(r => <option key={r.id} value={r.id}>{teacher ? teacherLabel(r,resources) : nameOf(r)}</option>)}
      </select></label>
    </>}
    {action === 'availability' && <>
      <h3>Vacant times</h3>
      {shift ? <>
        <label>Class type<select value={shift.id} onChange={e => setShiftId(e.target.value)}>
          {shifts.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
        <p>Excludes breaks, scheduled classes and unavailable periods. Section conflicts are checked during scheduling.</p>
        {days.map(day => <div className="action-line" key={day}><strong>{day}</strong>{available(day) || 'None'}</div>)}
      </> : <p>Configure class hours to view vacant times.</p>}
      <h3>Unavailable periods</h3>
      {!blocks.length && <p>No weekly restrictions.</p>}
      {blocks.map(m => <div className="action-line" key={m.id}>{m.day} · {timeRange(m.start, m.end)}
        {!readonly && <button type="button" className="danger" disabled={busy} onClick={() => {
          if (window.confirm('Remove the '+m.day+' restriction from '+nameOf(row)+' for '+termName+' at '+timeRange(m.start,m.end)+'? This time will be available again. Existing meetings stay unchanged.')) apply({action:'unblock',block:m.id})
        }}>Remove</button>}
      </div>)}
      {!readonly && <div className="action-grid">
        <label>Weekly on<select name="day">{days.map(day => <option key={day}>{day}</option>)}</select></label>
        <label>From<input name="start_time" type="time" required/></label>
        <label>Until<input name="end_time" type="time" required/></label>
      </div>}
    </>}
  </>
}

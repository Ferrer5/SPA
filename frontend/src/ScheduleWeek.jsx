import WeekGrid from './WeekGrid'
import { days as weekdays } from './availability'


function meetingDetail(meeting) {
  return [meeting.section || meeting.instructor_name, meeting.room_name].filter(Boolean).join(' · ')
}

function Meeting({ meeting, subject }) {
  const { start_time, end_time, component } = meeting
  const detail = meetingDetail(meeting)
  return (
    <li>
      <span className="week-time">{start_time.slice(0, 5)} – {end_time.slice(0, 5)}</span>
      <div>
        <strong>{subject?.subject_code || meeting.code}</strong>
        <span className="week-component">{component}</span>
        {(subject?.subject_title || meeting.title) && <p>{subject?.subject_title || meeting.title}</p>}
        {detail && <p>{detail}</p>}
      </div>
    </li>
  )
}

export default function ScheduleWeek({ data }) {
  const subjects = new Map(data.curriculum_subjects?.map(item => [item.id, item]))
  const minutes = data.workload_minutes
  // Keep each section visible, even when two intervals match.
  const byDay = new Map(weekdays.map(day => [day, []]))
  for (const meeting of data.meetings) {
    if (!byDay.has(meeting.day)) byDay.set(meeting.day, [])
    byDay.get(meeting.day).push(meeting)
  }
  return (
    <div className="public-detail">
      {data.class_type_name && <p>{data.student_count} students · {data.class_type_name} · {data.school_year} {data.term_label || 'Term '+data.term}</p>}
      {data.major && <p>Major: {data.major}</p>}
      {data.assignment && <p>Assignment: {data.assignment}</p>}
      {minutes != null && <p>Scheduled teaching time · {Math.floor(minutes / 60)}h {minutes % 60}m</p>}
      <WeekGrid meetings={data.meetings.map(m => ({...m,
        code:subjects.get(m.curriculum_subject)?.subject_code || m.code,
        detail:meetingDetail(m),
      }))} shifts={data.shift ? [data.shift] : []} breaks={data.breaks}/>
      {!data.meetings.length && <p>No meetings to display.</p>}
      {[...byDay].map(([day, meetings]) => meetings.length > 0 && (
        <section className="week-day" key={day}>
          <h2>{day}</h2>
          <ul>
            {meetings.sort((a, b) => a.start_time.localeCompare(b.start_time)).map(meeting => (
              <Meeting key={meeting.id} meeting={meeting} subject={subjects.get(meeting.curriculum_subject)} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

import { useEffect, useRef } from 'react'
import { minutes, timeRange } from './availability'

function MeetingLine({ meeting }) {
  return <li>
    <strong>{meeting.section} · {meeting.code} {meeting.component}</strong>
    <span>{meeting.room} · {meeting.day} <span className="overlap-time">{timeRange(minutes(meeting.start), minutes(meeting.end))}</span></span>
  </li>
}

export default function InstructorOverlap({ proposal, busy, cancel }) {
  const {existing,proposed,previous} = proposal
  const heading = useRef(null)
  useEffect(() => {
    heading.current.focus({ preventScroll:true })
    heading.current.scrollIntoView({ block:'nearest' })
  }, [])
  return <section className="overlap-review" aria-label="Instructor overlap review" aria-live="polite">
    <h3 ref={heading} tabIndex={-1}>Review instructor overlap</h3>
    <p>{proposed.instructor} has {existing.length === 1 ? 'another class' : existing.length+' other classes'} during this time.</p>
    <h4>Already scheduled</h4>
    <ul>{existing.map(m => <MeetingLine key={m.id} meeting={m}/>)}</ul>
    {previous && <><h4>Before this edit</h4><ul><MeetingLine meeting={previous}/></ul></>}
    <h4>{previous ? 'Updated meeting' : 'New meeting'}</h4>
    <ul><MeetingLine meeting={proposed}/></ul>
    <p>Only the instructor’s time will overlap. Each section keeps its own meeting and room.</p>
    <div className="meeting-actions">
      <button type="button" className="secondary" disabled={busy} onClick={cancel}>Cancel</button>
      <button type="submit" className="primary" disabled={busy}>{busy ? 'Saving…' : 'Authorize overlap and save'}</button>
    </div>
  </section>
}

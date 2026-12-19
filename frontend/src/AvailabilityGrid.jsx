import { useRef, useState } from 'react'
import { clock, days, minutes, resources } from './availability'
import './AvailabilityGrid.css'

function summary(row) {
  return `${row.day} ${clock(row.start)}–${clock(row.end)} · ${row.section_name} · ${row.code} ${row.title} (${row.component}) · ${row.teacher} · ${row.room_name} · ${row.status}`
}

export function ConflictNotice({ conflicts, data, form }) {
  const dialog = useRef(null)
  const [view, setView] = useState(null)
  if (!conflicts.length) return null

  function show(row, field, label) {
    const week = data.bookings.filter(item => item[field] === row[field])
      .sort((a, b) => days.indexOf(a.day) - days.indexOf(b.day) || a.start - b.start)
    setView({ label, week, id: row.id })
    dialog.current.showModal()
  }

  return (
    <>
      <div className="booking-conflict" role="alert">
        <strong>Schedule conflict</strong>
        {conflicts.map(row => (
          <div key={row.id}>
            <p>{row.day} {clock(row.start)}–{clock(row.end)} · {row.section_name} · {row.code} ({row.component})</p>
            {resources(row, form, data.section).map(([field, label]) => (
              <span key={field}>{label} is busy. <button type="button" aria-label={`View ${label} schedule`}
                onClick={() => show(row, field, label)}>View</button></span>
            ))}
          </div>
        ))}
      </div>
      <dialog ref={dialog} aria-labelledby="conflict-heading" className="booking-dialog">
        <header>
          <h3 id="conflict-heading">{view?.label} · Weekly schedule</h3>
          <button type="button" onClick={() => dialog.current.close()}>Close</button>
        </header>
        <ul>{view?.week.map(row => (
          <li key={row.id} className={view.id === row.id ? 'is-conflict' : ''}>{summary(row)}</li>
        ))}</ul>
      </dialog>
    </>
  )
}

// Overlapping resources share a day column without covering one another.
function lanes(bookings) {
  const ends = []
  const items = bookings.map(row => {
    const free = ends.findIndex(end => end <= row.start)
    const lane = free < 0 ? ends.length : free
    ends[lane] = row.end
    return { row, lane }
  })
  return { items, width: 100 / Math.max(1, ends.length) }
}

export default function AvailabilityGrid({ data, form, conflicts, disabled, onPick }) {
  const [detail, setDetail] = useState(null)
  const { start, end, bookings } = data
  const outside = bookings.filter(row => row.start < start || row.end > end)
  const ticks = []
  for (let t = start; t < end; t += 60) ticks.push(t)
  const from = minutes(form.start_time)
  const until = from + Number(form.duration_minutes)
  const position = (a, b) => ({
    top: (Math.max(start, a) - start) * 100 / (end - start) + '%',
    height: (Math.min(end, b) - Math.max(start, a)) * 100 / (end - start) + '%',
  })
  const lunch = t => t >= 720 && t < 780

  function pick(day, time, row = null) {
    setDetail(row)
    onPick(day, time)
  }

  return (
    <section className="availability" aria-label="Weekly availability">
      <h3>Weekly availability · {clock(start)}–{clock(end)}</h3>
      <p>Choose a day, time or block. Adjust individual minutes in the form above.</p>
      <div className="week-scroll" tabIndex={0} aria-label="Weekly bookings">
        <div className="week-layout" style={{ '--day-height': (end - start) + 'px' }}>
          <strong className="week-corner">Time</strong>
          {days.map(day => (
            <button key={day} type="button" className="week-day" disabled={disabled}
              aria-pressed={form.day === day} onClick={() => pick(day, form.start_time)}>{day}</button>
          ))}
          <div className="week-hours">
            {ticks.map(t => (
              <button type="button" key={t} style={position(t, t + 60)} disabled={disabled || lunch(t)}
                aria-pressed={from >= t && from < t + 60} onClick={() => pick(form.day, clock(t))}>{clock(t)}</button>
            ))}
          </div>
          {days.map(day => {
            const { items, width } = lanes(bookings.filter(row => row.day === day && row.start < end && row.end > start))
            return (
              <div className="week-column" key={day} data-day={day}>
                {ticks.map(t => (
                  <button type="button" key={t} style={position(t, t + 60)}
                    className={lunch(t) ? 'week-lunch' : 'week-slot'}
                    aria-label={day + ' ' + clock(t) + (lunch(t) ? ' lunch' : '')}
                    disabled={disabled || lunch(t)} onClick={() => pick(day, clock(t))}>
                    {lunch(t) ? 'Lunch' : ''}
                  </button>
                ))}
                {items.map(({ row, lane }) => {
                  const teacher = row.instructor === Number(form.instructor)
                  return (
                    <button type="button" key={row.id} className={`week-booking ${teacher ? 'teacher-busy' : 'section-busy'}`}
                      style={{ ...position(row.start, row.end), left: lane * width + '%', width: width + '%' }}
                      title={summary(row)} aria-label={summary(row)} aria-disabled={disabled}
                      onFocus={() => setDetail(row)} onMouseEnter={() => setDetail(row)}
                      onClick={() => disabled ? setDetail(row) : pick(day, clock(Math.max(start, row.start)), row)}>
                      {row.section_name} · {row.code} ({row.component})<br />{clock(row.start)}–{clock(row.end)}
                    </button>
                  )
                })}
                {day === form.day && until > from && from < end && until > start && (
                  <div aria-hidden="true" className={`week-selection${conflicts.length ? ' is-conflict' : ''}`}
                    style={position(from, until)} />
                )}
              </div>
            )
          })}
        </div>
      </div>
      <div className="week-legend">
        <span>Available</span><span className="teacher-busy">Instructor busy</span>
        <span className="section-busy">Section or room busy</span>
        <span className="week-choice">Your selection</span><span className="is-conflict">Conflict</span>
      </div>
      <p className="week-detail" aria-live="polite">
        {detail && bookings.includes(detail) ? summary(detail) : 'Hover, focus or tap a booking for details.'}
      </p>
      {outside.length > 0 && <div className="outside-week">
        <strong>Outside displayed hours</strong>
        <ul>{outside.map(row => <li key={row.id}>{summary(row)}</li>)}</ul>
      </div>}
    </section>
  )
}

import { useEffect, useRef, useState } from 'react'
import { physicalBookings } from './sharedProposal'
import { CloseIcon, WarnIcon } from './icons'
import { clock, days, minutes, resources, timeLabel, timeRange } from './availability'
import './AvailabilityGrid.css'

function summary(row) {
  return `${row.day} ${clock(row.start)}–${clock(row.end)} · ${row.section_name} · ${row.code} ${row.title} (${row.component}) · ${row.teacher} · ${row.room_name} · ${row.status}`
}

function BookingDialog({ title, rows, conflicts, weekly = false, onClose }) {
  const dialog = useRef(null)
  useEffect(() => {
    const element = dialog.current
    const trigger = document.activeElement
    element.showModal()
    return () => {
      element.close()
      trigger?.focus({ preventScroll: true })
    }
  }, [])

  return (
    <dialog ref={dialog} className="booking-dialog" aria-label={title}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose() }}>
      <div className="booking-dialog-header">
        <h3>{title}</h3>
        <button type="button" aria-label="Close booking details" onClick={onClose}><CloseIcon /></button>
      </div>
      <p className="booking-dialog-subtitle">{weekly ? 'Weekly schedule · Bookings in this availability check' : 'Booking details'}</p>
      <ul className="booking-dialog-list">
        {rows.map(row => {
          const blocked = conflicts.some(other => other.id === row.id)
          return (
            <li className={'booking-dialog-item' + (blocked ? ' is-conflict' : '')} key={row.id}>
              <strong>{weekly ? row.day.slice(0, 3) : row.day} · {timeRange(row.start, row.end)}</strong>
              <span>{row.section_name} · {row.code} · {row.component}</span>
              {weekly ? <span>{row.room_name}</span> : <>
                <span>{row.title}</span>
                <span>{row.teacher} · {row.room_name}</span>
                <span>{row.status}{row.shared_session && ' · Shared session #' + row.shared_session}</span>
              </>}
              {blocked && <span className="conflict-label"><WarnIcon /> Conflict</span>}
            </li>
          )
        })}
      </ul>
    </dialog>
  )
}

function reason(row, field, label) {
  const when = ' on ' + row.day + ' from ' + timeLabel(row.start) + ' to ' + timeLabel(row.end) + '.'
  if (row.unavailable) return ['Unavailable.', label + ' is unavailable' + when]
  if (field === 'instructor') return ['Teacher conflict.', label + ' already teaches ' + row.section_name + when]
  if (field === 'room') return ['Room conflict.', label + ' is already occupied by ' + row.section_name + when]
  return ['Curriculum conflict.', label + ' already has ' + row.code + ' (' + row.component + ')' + when]
}

export function ConflictNotice({ conflicts, data, form }) {
  const [view, setView] = useState(null)
  if (!conflicts.length) return null

  return (
    <>
      {conflicts.flatMap(row => resources(row, form, data.section).map(([field, label]) => {
        const [title, description] = reason(row, field, label)
        return (
          <section className="booking-conflict" role="alert" key={row.id + '-' + field}>
            <WarnIcon />
            <div className="conflict-content">
              <strong>{title}</strong>
              <span>{description}</span>
            </div>
            <button type="button" aria-haspopup="dialog" aria-label={'View schedule for ' + label}
              onClick={() => setView({ label, field, id: row[field] })}>View schedule</button>
          </section>
        )
      }))}
      {view && <BookingDialog title={view.label} weekly conflicts={conflicts} onClose={() => setView(null)}
        rows={data.bookings.filter(row => row[view.field] === view.id)
          .sort((a, b) => days.indexOf(a.day) - days.indexOf(b.day) || a.start - b.start)} />}
    </>
  )
}

const legend = [
  ['free', 'Free'], ['teacher-busy', 'Teacher already busy'], ['room-busy', 'Room or section busy'],
  ['week-choice', 'This class'], ['is-conflict', 'Conflict'],
]

// Overlapping resources share a day column without covering one another.
function lanes(bookings) {
  const ends = []
  const items = bookings.sort((a, b) => a.start - b.start).map(row => {
    const free = ends.findIndex(end => end <= row.start)
    const lane = free < 0 ? ends.length : free
    ends[lane] = row.end
    return { row, lane }
  })
  return { items, width: 100 / Math.max(1, ends.length) }
}

export default function AvailabilityGrid({ data, form, conflicts, disabled, onPick, code, invalid }) {
  const [detail, setDetail] = useState(null)
  const scroll = useRef(null)
  const { start, end, bookings } = data
  const breaks = data.breaks ?? [{name: 'Lunch break',start:720,end:780}]
  useEffect(() => {
    if (!form.day) return
    const viewport = scroll.current
    const column = viewport.querySelector('.week-column[data-day="' + form.day + '"]')
    if (!column) return
    const bounds = viewport.getBoundingClientRect()
    const visibleLeft = bounds.left + viewport.querySelector('.week-hours').offsetWidth
    const rect = column.getBoundingClientRect()
    if (rect.left < visibleLeft || rect.right > bounds.right) {
      viewport.scrollLeft += (rect.left + rect.right - visibleLeft - bounds.right) / 2
    }
  }, [form.day])
  const groups = physicalBookings(bookings)
  const representatives = groups.map(group => group[0])
  const outside = representatives.filter(row => row.start < start || row.end > end)
  const participants = row => groups.find(group => group[0] === row)
  const ticks = []
  for (let t = start; t < end; t += 60) ticks.push(t)
  for (const boundary of breaks.flatMap(p=>[p.start,p.end])) {
    if (start < boundary && boundary < end && !ticks.includes(boundary)) ticks.push(boundary)
  }
  ticks.sort((a, b) => a - b)
  const next = index => ticks[index + 1] ?? end
  const from = minutes(form.start_time)
  const until = from + Number(form.duration_minutes)
  const position = (a, b) => ({
    top: (Math.max(start, a) - start) * 100 / (end - start) + '%',
    height: (Math.min(end, b) - Math.max(start, a)) * 100 / (end - start) + '%',
  })
  const lunch = t => breaks.find(p=>t>=p.start && t<p.end)

  return (
    <section className="availability" aria-label="Weekly availability">
      <div className="week-scroll" ref={scroll} tabIndex={0} aria-label="Weekly bookings">
        <div className="week-layout" style={{ '--day-height': Math.round((end - start) * 0.7) + 'px' }}>
          <strong className="week-corner">Time</strong>
          {days.map(day => (
            <button key={day} type="button" className="week-day" disabled={disabled}
              aria-label={day} aria-pressed={form.day === day} onClick={() => onPick(day, form.start_time)}>{day.slice(0, 3)}</button>
          ))}
          <div className="week-hours">
            {ticks.map((t, index) => (
              <button type="button" key={t} style={position(t, next(index))} disabled={disabled || lunch(t)}
                aria-label={timeRange(t, next(index))} aria-pressed={from >= t && from < next(index)} onClick={() => onPick(form.day, clock(t))}>{timeRange(t, next(index), true)}</button>
            ))}
          </div>
          {days.map(day => {
            const { items, width } = lanes(representatives.filter(row => row.day === day && row.start < end && row.end > start))
            return (
              <div className="week-column" key={day} data-day={day}>
                {ticks.map((t, index) => (
                  <button type="button" key={t} style={position(t, next(index))}
                    aria-pressed={form.day === day && from >= t && from < next(index)} className={lunch(t) ? 'week-lunch' : 'week-slot'}
                    aria-label={day + ' ' + timeRange(t, next(index)) + (lunch(t) ? ' ' + lunch(t).name : '')}
                    disabled={disabled || lunch(t)} onClick={() => onPick(day, clock(t))}>
                    {lunch(t) && day === 'Thursday' ? lunch(t).name.toUpperCase() : ''}
                  </button>
                ))}
                {items.map(({ row, lane }) => {
                  const group = participants(row)
                  const kind = row.instructor === Number(form.instructor) ? 'teacher-busy'
                    : group.some(member => member.section === data.section) ? 'section-busy' : 'room-busy'
                  const visible = Math.min(end, row.end) - Math.max(start, row.start)
                  return (
                    <button type="button" key={row.id} className={'week-booking ' + kind + (visible < 65 ? ' short' : '')}
                      style={{ ...position(row.start, row.end), left: lane * width + '%', width: width + '%' }}
                      title={group.map(summary).join(' / ')} aria-label={group.map(summary).join(' / ')} aria-haspopup="dialog"
                      onClick={() => setDetail(row)}>
                      {visible < 65 ? <span>{row.code} · {row.component}</span> : <>
                        <span>{row.shared_session ? 'Shared class' : row.section_name}</span>
                        <span>{row.code} · {row.component}</span>
                        {visible >= 85 && (!conflicts.includes(row) || from - row.start >= 85) && <span>{timeRange(row.start, row.end)}</span>}
                      </>}
                    </button>
                  )
                })}
                {day === form.day && until > from && from < end && until > start && (
                  <div role="img" aria-label={[code, form.component, day, timeRange(from, until)].filter(Boolean).join(' ')}
                    className={'week-selection' + (until - from < 65 ? ' short' : '') + (conflicts.length ? ' is-conflict' : invalid ? ' is-invalid' : '')}
                    style={position(from, until)}>
                    <span>{[code, form.component].filter(Boolean).join(' · ')}</span>
                    <span>{timeRange(from, until)}</span>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
      <div className="week-legend">
        {legend.map(([kind, label]) => (
          <span className="legend-item" key={kind}><span className={'legend-swatch ' + kind} aria-hidden="true" />{label}</span>
        ))}
      </div>
      {detail && bookings.includes(detail) && <BookingDialog title={detail.shared_session ? 'Shared class' : detail.section_name} rows={participants(detail)}
        conflicts={conflicts} onClose={() => setDetail(null)} />}
      {outside.length > 0 && <div className="outside-week">
        <strong>Outside displayed hours</strong>
        <ul>{outside.map(row => <li key={row.id}><button type="button" onClick={() => setDetail(row)}>{summary(row)}</button></li>)}</ul>
      </div>}
    </section>
  )
}

import { clock, days, minutes, timeLabel, timeRange } from './availability'
import PlotSubject from './PlotSubject'
import './WeekGrid.css'

// Overlapping meetings share a table cell, with one card per meeting.
// Preserve the exact boundaries for adjacent classes and free slots.
function layout(events, shifts) {
  const ranges = events.concat(shifts.map(s => ({start:minutes(s.starts_at), end:minutes(s.ends_at)})))
  if (!ranges.length) return []
  const first = Math.min(...ranges.map(r => r.start))
  const last = Math.max(...ranges.map(r => r.end))
  const edges = new Set(ranges.flatMap(r => [r.start, r.end]))
  for (let t = first + 60; t < last; t += 60) edges.add(t)
  const times = [...edges].sort((a,b) => a-b)
  const rows = times.slice(0,-1).map((start,i) => ({start, end:times[i+1], cells:[]}))
  for (const day of days) {
    const bookings = events.filter(e => !e.day || e.day === day)
    let previous
    for (const row of rows) {
      const starting = bookings.filter(e => e.start === row.start)
      if (previous?.active.some(e => e.end > row.start)) {
        previous.active.push(...starting)
        previous.span++
      } else {
        previous = {day, active:starting, span:1}
        row.cells.push(previous)
      }
    }
  }
  return rows
}

export default function WeekGrid({ meetings, shifts = [], breaks = [], blocks = [], onPick, onEdit, onMove, gridRef }) {
  const events = [
    ...meetings.map(m => ({...m, start:m.start ?? minutes(m.start_time), end:m.end ?? minutes(m.end_time)})),
    ...breaks.map(b => ({label:b.break_name, start:minutes(b.start_time), end:minutes(b.end_time)})),
    ...blocks.map(b => ({...b, label:'Unavailable'})),
  ]
  const rows = layout(events, shifts)
  return <div ref={gridRef} className="timetable-scroll" tabIndex={0} role="region" aria-label="Weekly timetable">
    <table className="weekly">
      <thead><tr><th scope="col">Time</th>{days.map(day => <th scope="col" key={day}>{day}</th>)}</tr></thead>
      <tbody>
        {!rows.length && <tr><th scope="row">—</th>{days.map(day => <td key={day}>—</td>)}</tr>}
        {rows.map(({start,end,cells}) => <tr key={start}>
          <th scope="row">{timeLabel(start)}<small>{timeLabel(end)}</small></th>
          {cells.map(({day,span,active}) => <td key={day} rowSpan={span}>
            {!active.length && (onPick || onMove) && shifts.some(s => start >= minutes(s.starts_at) && end <= minutes(s.ends_at)) &&
              (onPick ? <button type="button" className="week-slot" aria-label={'Schedule class on '+day+' '+timeLabel(start)}
                data-day={day} data-start={clock(start)}
                onClick={() => onPick(day,clock(start))}>+</button> :
              <span aria-hidden="true" className="week-slot" data-day={day} data-start={clock(start)}/>)}
            {active.map((event,i) => {
              if (event.label) return <div className="week-break" key={i}>{event.label}</div>
              const info = <><strong>{event.code} {event.component}</strong>
                <small>{timeRange(event.start,event.end)}</small>
                {event.detail && <small>{event.detail}</small>}</>
              if (onMove && !event.shared_session) return <PlotSubject key={event.id} row={event}
                grid={gridRef} onChoose={onEdit} onPlot={onMove}>{info}</PlotSubject>
              const style = 'week-booking '+event.component
              return onEdit ? <button key={i} type="button" className={style}
                aria-label={'Edit '+event.code+' '+event.component+' '+day+' '+timeLabel(event.start)}
                onClick={() => onEdit(event)}>{info}</button> : <div key={i} className={style}>{info}</div>
            })}
          </td>)}
        </tr>)}
      </tbody>
    </table>
  </div>
}

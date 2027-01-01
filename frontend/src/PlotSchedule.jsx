import { useRef, useState } from 'react'
import { duration, progress } from './curriculumFlow'
import { teacherLabel } from './actionClient'
import WeekGrid from './WeekGrid'
import PlotSubject from './PlotSubject'
import SubjectDialog from './SubjectDialog'
import MeetingEditor from './MeetingEditor'
import SectionRoom from './SectionRoom'

export default function PlotSchedule({ section, rows, shift, breaks, teachers, rooms = [], readonly, dirtyRef, savingRef,
  getCsrfToken, notify, refresh, saveRoom, recheckRooms, busy: savingRoom }) {
  const [choice,setChoice] = useState('')
  const [editor,setEditor] = useState(null)
  const [busy,setBusy] = useState(false)
  const grid = useRef(null)
  const picker = useRef(null)
  const remaining = rows.filter(r => r.left > 0)
  const selected = remaining.find(r => r.key === choice) || remaining[0]
  const activeRooms = rooms.filter(room => room.is_active)
  const defaultRoom = activeRooms.find(room => room.id === section.default_room)
  const {required,booked} = progress(rows)
  const meetings = section.curriculum_subjects.flatMap(item => item.meetings.map(m => ({
    ...m, item, code:item.subject_code,
    detail:[m.room_name,m.instructor_name,m.instructor_overlaps?.length ? 'Instructor overlap' : ''].filter(Boolean).join(' · '),
  })))
  const open = (row,day,start_time,meetingId) => {
    notify('')
    if (meetingId && start_time) dirtyRef.current = true
    setEditor({subject:row.item, initial:{component:row.component,day,start_time,meetingId,
      defaultRoom:defaultRoom?.id,digest:section.schedule_digest}})
  }
  const close = () => {
    if (savingRef.current || (dirtyRef.current && !window.confirm('Discard unsaved meeting changes?'))) return
    dirtyRef.current=false
    setEditor(null)
  }
  const changed = () => {dirtyRef.current=true}
  const instructor = r => {
    return r.instructors.map(id => teachers.find(t => t.id === id)).filter(Boolean)
      .map(t => teacherLabel(t,teachers)).join(' / ') || 'Unassigned'
  }
  const choose = row => {
    setChoice(row.key)
    picker.current.focus({preventScroll:true})
    picker.current.scrollIntoView({block:'start'})
  }
  return <>
    <div className="flow-heading"><h2>Weekly timetable</h2>
      <strong>{duration(booked)} of {duration(required)} scheduled</strong>
      {!readonly && <button className="flow-link" type="button" disabled={savingRoom}
        onClick={() => refresh('Schedule and campus settings refreshed.')}>Refresh schedule</button>}
    </div>
    <p>{shift.name} · {shift.starts_at.slice(0,5)}–{shift.ends_at.slice(0,5)}
      {!readonly && selected && ' · Choose an empty slot to schedule a class or select a meeting to edit it.'}</p>
    {!readonly && !selected && <p>All required hours are scheduled. Select a meeting to edit it.</p>}
    {!readonly && <div className="plot-tools">
      {selected && <label>Subject to schedule<select ref={picker} aria-label="Subject to schedule" value={selected.key} onChange={e => setChoice(e.target.value)}>
        {remaining.map(r => <option key={r.key} value={r.key}>{r.item.subject_code} · {r.component} · {instructor(r)} · {duration(r.left)} left</option>)}
      </select></label>}
      <SectionRoom {...{section,activeRooms,defaultRoom,meetings,saveRoom,recheckRooms,notify}} busy={savingRoom}>
        {selected && <button className="primary" onClick={() => open(selected)}>Schedule class</button>}
      </SectionRoom>
    </div>}
    <WeekGrid gridRef={grid} meetings={meetings} shifts={[shift]} breaks={breaks}
      onPick={!readonly && selected ? (day,start) => open(selected,day,start) : null}
      onMove={!readonly ? (m,day,start) => open(m,day,start,m.id) : null}
      onEdit={!readonly ? m => open(m,m.day,null,m.id) : null}/>
    {!readonly && !!meetings.length && <p className="flow-help">Drag a meeting to an empty slot, then review and save the move. Select it to edit by keyboard.</p>}
    {!readonly && selected && <p className="flow-help">Drag a subject onto an empty time slot, or select its code and choose a slot.</p>}
    {!readonly && <div className="flow-table plot-list"><table aria-label="Subjects and meeting hours"><thead><tr>
      <th>Subject and instructor</th><th>Scheduled</th><th>Required</th><th>Remaining</th><th>Actions</th>
    </tr></thead><tbody>
      {rows.map(r => <tr key={r.key}><td>
        {r.left > 0 ? <PlotSubject row={r} grid={grid} onChoose={choose} onPlot={open}/>
          : <strong>{r.item.subject_code} · {r.component}</strong>}
        <small>{instructor(r)}</small>
      </td><td>{duration(r.booked)}</td><td>{duration(r.required)}</td>
        <td>{duration(r.left)}</td><td><div className="flow-tools">
          {r.left > 0 && <button className="flow-link" onClick={() => open(r)}>Schedule</button>}
          {r.meetings.map(m => <button className="flow-link" key={m.id} onClick={() => open(r,m.day,null,m.id)}>
            Edit {m.day.slice(0,3)} {m.start_time.slice(0,5)}
          </button>)}
        </div></td></tr>)}
    </tbody></table></div>}
    {editor && <SubjectDialog title={editor.subject.subject_code+' · '+editor.initial.component}
      variant="plot-dialog" onCancel={close} locked={busy}>
      <div className="subject-dialog-body" onChangeCapture={changed}>
        <MeetingEditor {...editor} semester={section.semester} dayStart={shift.starts_at.slice(0,5)}
          {...{teachers, rooms, getCsrfToken}} onClearStatus={() => notify('')} onChange={changed}
          onBusy={value => {savingRef.current=value; setBusy(value)}}
          onRefresh={async message => {
            dirtyRef.current=false
            const success = await refresh(message || 'Schedule updated.')
            if (success) setEditor(null)
            return success
          }}/>
      </div>
      <footer className="flow-tools"><button className="secondary" disabled={busy} onClick={close}>Close</button></footer>
    </SubjectDialog>}
  </>
}

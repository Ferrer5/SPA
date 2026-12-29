import { useState } from 'react'
import { duration, progress } from './curriculumFlow'
import { teacherName } from './actionClient'
import WeekGrid from './WeekGrid'
import SubjectDialog from './SubjectDialog'
import MeetingEditor from './MeetingEditor'

export default function PlotSchedule({ section, rows, shift, breaks, teachers, rooms, readonly, dirtyRef, savingRef,
  getCsrfToken, notify, refresh }) {
  const [choice,setChoice] = useState('')
  const [editor,setEditor] = useState(null)
  const [busy,setBusy] = useState(false)
  const remaining = rows.filter(r => r.left > 0)
  const selected = remaining.find(r => r.key === choice) || remaining[0]
  const {required,booked} = progress(rows)
  const meetings = section.curriculum_subjects.flatMap(item => item.meetings.map(m => ({
    ...m, item, code:item.subject_code,
    detail:[m.room_name,m.instructor_name,m.shared_session && 'Shared'].filter(Boolean).join(' · '),
  })))
  const open = (row,day,start_time,meetingId) => {
    notify('')
    setEditor({subject:row.item, initial:{component:row.component,day,start_time,meetingId,digest:section.schedule_digest}})
  }
  const close = () => {
    if (savingRef.current || (dirtyRef.current && !window.confirm('Discard unsaved meeting changes?'))) return
    dirtyRef.current=false
    setEditor(null)
  }
  const changed = () => {dirtyRef.current=true}
  const name = r => {
    const teacher = teachers.find(t => t.id === r.instructor)
    return r.item.subject_code+' · '+r.component+' · '+(teacher ? teacherName(teacher) : 'Unassigned')
  }
  return <>
    <div className="flow-heading"><h2>Weekly timetable</h2>
      <strong>{duration(booked)} of {duration(required)} scheduled</strong>
    </div>
    <p>{shift.name} · {shift.starts_at.slice(0,5)}–{shift.ends_at.slice(0,5)}
      {!readonly && selected && ' · Choose an empty slot to plot or select a meeting to edit it.'}</p>
    {!readonly && !selected && <p>All required time is plotted. Select a meeting to edit it.</p>}
    {!readonly && selected && <div className="flow-tools">
      <label>Plot next<select aria-label="Plot next" value={selected.key} onChange={e => setChoice(e.target.value)}>
        {remaining.map(r => <option key={r.key} value={r.key}>{name(r)} · {duration(r.left)} left</option>)}
      </select></label>
      <button className="primary" onClick={() => open(selected)}>Plot meeting</button>
    </div>}
    <WeekGrid meetings={meetings} shifts={[shift]} breaks={breaks}
      onPick={!readonly && selected ? (day,start) => open(selected,day,start) : null}
      onEdit={!readonly ? m => open(m,m.day,null,m.id) : null}/>
    {!readonly && <div className="flow-table"><table><thead><tr>
      <th>Subject and instructor</th><th>Scheduled</th><th>Required</th><th>Remaining</th><th>Actions</th>
    </tr></thead><tbody>
      {rows.map(r => <tr key={r.key}><td>{name(r)}</td><td>{duration(r.booked)}</td><td>{duration(r.required)}</td>
        <td>{duration(r.left)}</td><td><div className="flow-tools">
          {r.left > 0 && <button className="flow-link" onClick={() => open(r)}>Plot</button>}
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
            const success = await refresh(message || 'Shared schedule updated.')
            if (success) setEditor(null)
            return success
          }}/>
      </div>
      <footer className="flow-tools"><button className="secondary" disabled={busy} onClick={close}>Close</button></footer>
    </SubjectDialog>}
  </>
}

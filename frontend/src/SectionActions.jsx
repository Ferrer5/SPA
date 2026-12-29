import { ScheduleChecks } from './ScheduleReview'
import { readyToPublish, signed } from './curriculumFlow'
import { useState } from 'react'
import { teacherName } from './actionClient'

function Preview({ sections }) {
  const [ready, setReady] = useState({})
  const loaded = sections.every(s => ready[s.id])
  return <>
    <div className="section-previews">
      {sections.map(s => <iframe key={s.id} title={s.name}
        src={'/api/management/curricula/' + s.id + '/print/?preview=1&semester=' + s.semester}
        onLoad={event => {
          const sheet = event.target.contentDocument
          const ok = Boolean(sheet?.getElementById('print-sheet')) &&
            (!s.schedule_digest || sheet.documentElement.dataset.schedule === s.schedule_digest)
          setReady(prev => ({...prev, [s.id]:ok}))
        }}/>)}
    </div>
    {Object.values(ready).includes(false) && <p role="alert">The preview is unavailable or the schedule changed. Close it and recheck the schedule.</p>}
    {!loaded && !Object.values(ready).includes(false) && <p role="status">Loading the official schedule before printing…</p>}
    <button type="button" disabled={!loaded} onClick={() => window.print()}>Print / Save PDF</button>
  </>
}

export default function SectionActions({ action, rows, terms, programs, teachers, shifts }) {
  const row = rows[0]
  const teacherOptions = current => teachers.filter(t => t.is_active || t.id === current)
    .map(t => <option key={t.id} value={t.id}>{teacherName(t)}</option>)
  if (action === 'print') return <Preview sections={rows}/>
  if (action === 'edit') return <div className="action-grid">
    <label>Curriculum name<input required name="name" defaultValue={row.name}/></label>
    <label>Program<select name="program" defaultValue={row.program || ''}>
      <option value="">Unassigned</option>
      {programs.map(p => <option key={p.id} value={p.id}>{p.program_code} — {p.program_title}</option>)}
    </select></label>
    <label>Major<input name="major" defaultValue={row.major}/></label>
    <label>Students<input name="student_count" type="number" min="0" required defaultValue={row.student_count}/></label>
    <label>Assignment<input name="assignment" defaultValue={row.assignment}/></label>
    <label>Adviser<select name="adviser" defaultValue={row.adviser}>{teacherOptions(row.adviser)}</select></label>
    <label>Class type<select name="class_type" defaultValue={row.class_type}>
      {shifts.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
  </div>
  if (action === 'signatories') return <>
    <p>These names appear on this section’s printed schedule and update the signatory defaults.</p>
    {[['maker','Prepared by'],['checker','Certified True & Correct'],['approver','Approved']].map(([key,title]) =>
      <fieldset className="action-grid" key={key}><legend>{title}</legend>
        <label>Full name<input required name={key+'_full_name'} defaultValue={row[key+'_full_name']}/></label>
        <label>Position<input required name={key+'_position'} defaultValue={row[key+'_position']}/></label>
      </fieldset>)}
  </>
  if (action === 'instructors') return <>
    <p>Set the instructor for each component before plotting. To transfer booked classes, use Teachers.</p>
    {!row.curriculum_subjects.length && <p>Select subjects in the curriculum first.</p>}
    {row.curriculum_subjects.map(item => <fieldset className="action-grid" key={item.id}>
      <legend>{item.subject_code} · {item.subject_title}</legend>
      {['lec','lab'].filter(c => item['copied_'+c+'_hours'] > 0).map(c =>
        <label key={c}>{c.toUpperCase()} instructor
          <select aria-label={c.toUpperCase() + ' instructor'} name={item.id+'/'+c} defaultValue={item[c+'_instructor'] || ''}>
            <option value="">Unassigned</option>{teacherOptions(item[c+'_instructor'])}
          </select>
        </label>)}
    </fieldset>)}
  </>
  if (action === 'copy') return <>
    <p>Creates drafts with the section details and saved subject hours. Instructor assignments, meetings and rooms start empty.</p>
    <label>Destination term<select name="term" required defaultValue={rows.length === 1 ? row.semester : ''}>
      <option value="">Choose a term</option>
      {terms.filter(t => !t.readonly && (rows.length === 1 || t.id !== row.semester))
        .map(t => <option key={t.id} value={t.id}>{t.display}</option>)}
    </select></label>
    {rows.length === 1 && <label>New section name<input name="name" required defaultValue={row.name}/></label>}
  </>
  if (action === 'validate' || action === 'publish') return <>
    {rows.map(section => <div className="action-card" key={section.id}>
      <h3>{section.name} · {readyToPublish(section) ? 'Ready' : 'Needs review'}</h3>
      {section.validation && <ScheduleChecks section={section}/>}
      {!section.validation && !signed(section) && <p>Complete the schedule signatories in Details.</p>}
      {!section.curriculum_subjects.length && <p>No subjects selected.</p>}
      {action === 'validate' && <h4>By subject</h4>}
      {action === 'validate' && section.curriculum_subjects.map(item => <div key={item.id}>
        <strong>{item.subject_code}</strong> · {item.schedule_error || item.schedule_state}
        {['lec','lab'].filter(c => item['copied_'+c+'_hours'] > 0).map(c => {
          const assigned = item[c+'_instructor']
          return <p key={c}>{c.toUpperCase()} · {Math.round(item[c+'_remaining'] * 60)} minutes left{!assigned && ' · Missing instructor'}</p>
        })}
      </div>)}
    </div>)}
    {action === 'publish' && <p>Publishing makes every selected section visible on the public schedules page.</p>}
  </>
  if (action === 'unpublish') return <p>Remove this section from public schedules and keep all meetings in a draft.</p>
  if (action === 'reset') return <p>Clear all {row.curriculum_subjects.reduce((n,i) => n + i.meetings.length,0)} meetings. Subjects and instructor assignments stay. This cannot be undone.</p>
  if (action === 'delete') return <p>Move {row.name} and its {row.curriculum_subjects.length} subject assignments to the recycle bin? You can restore the draft later. Catalog subjects are kept.</p>
}

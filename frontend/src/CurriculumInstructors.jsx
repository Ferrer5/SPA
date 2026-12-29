import { useEffect, useState } from 'react'
import { components, duration } from './curriculumFlow'
import { teacherName } from './actionClient'
import { directorData } from './managementResponses'

function loadByInstructor(rows) {
  const loads = new Map()
  for (const {instructor, required} of rows) {
    if (instructor) loads.set(instructor,(loads.get(instructor) || 0)+required)
  }
  return loads
}

export default function CurriculumInstructors({ section, teachers, rows, assign, readonly }) {
  const [others,setOthers] = useState(null)
  const [search,setSearch] = useState('')
  const [target,setTarget] = useState('')
  const [checked,setChecked] = useState([])
  const [limit,setLimit] = useState('')
  const [missing,setMissing] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    directorData('semesters/'+section.semester+'/curricula',controller.signal)
      .then(data => setOthers(loadByInstructor(data.filter(s => s.id !== section.id).flatMap(s => components(s)))))
      .catch(() => { if (!controller.signal.aborted) setOthers(false) })
    return () => controller.abort()
  },[section.id,section.semester])
  const planned = loadByInstructor(rows)
  const eligible = teachers.filter(t => t.is_active && teacherName(t).toLowerCase().includes(search.trim().toLowerCase()))
  const options = (current,booked) => teachers.filter(t => t.id === current ||
    (eligible.includes(t) && (!booked || booked === t.id))).map(t =>
    <option key={t.id} value={t.id}>{teacherName(t)}{!t.is_active && ' (inactive)'}</option>)
  const count = rows.filter(r => r.instructor).length
  const visible = missing ? rows.filter(r => !r.instructor) : rows
  const free = visible.filter(r => !r.meetings.length)
  const all = free.length > 0 && free.every(r => checked.includes(r.key))
  const load = id => {
    if (!id || !others) return '—'
    const current = others.get(id) || 0
    const extra = planned.get(id) || 0
    const over = limit > 0 && current+extra > Number(limit)*60
    return <span className={over ? 'load-warning' : ''}>{duration(current)} + {duration(extra)} = <strong>{duration(current+extra)}</strong>{over && ' · Above reference'}</span>
  }
  return <>
    <div className="flow-heading"><h2>Assign instructors</h2><strong aria-live="polite">{count} of {rows.length} assigned</strong></div>
    <p>Assign every LEC and LAB component before plotting. To transfer a booked class, use Teachers → Reassign classes.</p>
    {!readonly && <div className="flow-tools">
      <input aria-label="Search instructors" placeholder="Search instructors" type="search" value={search}
        onChange={e => {setSearch(e.target.value); setTarget('')}}/>
      <select aria-label="Bulk instructor" value={target} onChange={e => setTarget(e.target.value)}>
        <option value="">Choose instructor</option>{options(null)}
      </select>
      <button className="secondary" title={!target || !checked.length ? 'Choose an instructor and select components first.' : undefined} disabled={!target || !checked.length}
        onClick={() => {assign(checked,Number(target));setChecked([])}}>Assign selected ({checked.length})</button>
      <label><input type="checkbox" checked={missing} onChange={e => {setMissing(e.target.checked); setChecked([])}}/> Unassigned only</label>
    </div>}
    {search && !eligible.length && <p>No matching instructors. Clear the search to see all active instructors.</p>}
    <div className="flow-stats">
      <span>Weekly load = other sections + this section</span>
      <label>Compare to <input aria-label="Weekly reference hours" type="number" min="0" placeholder="Hours" value={limit}
        onChange={e => setLimit(e.target.value)}/> h/week</label>
    </div>
    <p className="flow-help">Based on assigned hours in this term. Shared sections count separately here. The optional comparison applies only to this view.</p>
    {others === false && <p role="alert">Term loads unavailable. Reopen this step to retry.</p>}
    <div className="flow-table"><table><thead><tr>
      {!readonly && <th><input type="checkbox" aria-label="Select available components" disabled={!free.length} checked={all}
        onChange={() => setChecked(all ? [] : free.map(r => r.key))}/></th>}
      <th>Subject</th><th>Component</th><th>Weekly time</th><th>Instructor</th><th>Projected load</th>
    </tr></thead><tbody>{visible.map(r => {
      const booked = r.meetings[0]?.instructor
      const mixed = r.meetings.some(m => m.instructor !== booked)
      const mismatch = booked && r.instructor && booked !== r.instructor
      const match = teachers.find(t => t.id === booked && t.is_active)
      const label = r.item.subject_code+' '+r.component
      return <tr key={r.key}>
        {!readonly && <td><input type="checkbox" aria-label={'Select '+label} checked={checked.includes(r.key)}
          disabled={!!booked} onChange={e => setChecked(e.target.checked ? [...checked,r.key] : checked.filter(k => k !== r.key))}/></td>}
        <td><strong>{r.item.subject_code}</strong><small>{r.item.subject_title}</small></td>
        <td><span className={'component '+r.component}>{r.component}</span></td>
        <td>{duration(r.required)}</td>
        <td><select aria-label={label+' instructor'} value={r.instructor || ''} disabled={readonly || !!(booked && r.instructor)}
          onChange={e => assign([r.key],Number(e.target.value) || null)}>
          <option value="" disabled={!!booked}>Unassigned</option>{options(r.instructor,booked)}
        </select>
          {mixed ? <small role="alert">Different instructors are booked. Correct the meetings in Schedule.</small>
            : mismatch ? <>
              <small role="alert">The booked instructor differs from this assignment.</small>
              {!readonly && match && <button type="button" className="flow-link" onClick={() => assign([r.key],booked)}>
                Assign {teacherName(match)} to match bookings
              </button>}
            </> : booked ? <small>Booked</small> : null}
        </td>
        <td>{load(r.instructor)}</td>
      </tr>
    })}</tbody></table></div>
    {!visible.length && <p>{rows.length ? 'All components are assigned.' : 'Select subjects with weekly hours first.'}</p>}
  </>
}

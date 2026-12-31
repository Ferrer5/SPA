import { useState } from 'react'
import { duration } from './curriculumFlow'
import { teacherLabel } from './actionClient'

function Team({row,teachers,eligible,readonly,change}) {
  const [adding,setAdding] = useState(false)
  const {item,component,instructors:ids,meetings} = row
  const label = item.subject_code+' '+component
  const booked = [...new Set(meetings.map(m => m.instructor))]
  const missing = booked.filter(id => !ids.includes(id))
  const teacher = id => teachers.find(t => t.id === id)
  const name = id => teacher(id) ? teacherLabel(teacher(id),teachers) : 'Unknown instructor'
  const available = eligible.filter(t => !ids.includes(t.id))
  const single = ids.length < 2
  const editable = !readonly && !booked.length
  return <div className="instructor-team">
    {single && editable ? <select aria-label={label+' instructor'} value={ids[0] || ''}
      onChange={e => change(e.target.value ? [Number(e.target.value)] : [])}>
      <option value="">Unassigned</option>
      {teachers.filter(t => ids.includes(t.id) || eligible.includes(t)).map(t =>
        <option value={t.id} key={t.id}>{name(t.id)}{!t.is_active && ' (inactive)'}</option>)}
    </select> : ids.map(id => <div className="team-member" key={id}>
      <span>{name(id)}{!teacher(id)?.is_active && ' (inactive)'}</span>
      {booked.includes(id) ? <small>Scheduled</small> : !readonly &&
        <button type="button" className="flow-link" aria-label={'Remove '+name(id)+' from '+label}
          onClick={() => change(ids.filter(n => n !== id))}>Remove</button>}
    </div>)}
    {missing.length > 0 && <div>
      <small role="alert">{booked.length > 1 ? 'Some scheduled instructors are missing from this assignment.' : 'The scheduled instructor is missing from this assignment.'}</small>
      {!readonly && missing.every(id => teacher(id)?.is_active) &&
        <button type="button" className="flow-link" onClick={() => change([...ids,...missing])}>
          {booked.length === 1 ? 'Assign '+name(missing[0])+' to match the schedule' : 'Include scheduled instructors'}
        </button>}
    </div>}
    {!readonly && ids.length > 0 && !!available.length && (adding ?
      <div className="team-member">
        <select aria-label={'Add instructor to '+label} value="" onChange={e => {
          if (e.target.value) change([...ids,Number(e.target.value)])
          setAdding(false)
        }}>
          <option value="">Choose instructor</option>
          {available.map(t => <option key={t.id} value={t.id}>{name(t.id)}</option>)}
        </select>
        <button type="button" className="flow-link" onClick={() => setAdding(false)}>Cancel</button>
      </div> : <button className="flow-link" type="button" aria-label={'Add instructor to '+label}
        onClick={() => setAdding(true)}>+ Add instructor</button>)}
  </div>
}

export default function CurriculumInstructors({teachers, rows, assign, readonly}) {
  const [search,setSearch] = useState('')
  const [target,setTarget] = useState('')
  const [checked,setChecked] = useState([])
  const [missing,setMissing] = useState(false)
  const eligible = teachers.filter(t => t.is_active && teacherLabel(t,teachers).toLowerCase().includes(search.trim().toLowerCase()))
  const suggested = new Map()
  for (const teacher of eligible) {
    for (const id of teacher.catalog_subject_ids || []) {
      if (!suggested.has(id)) suggested.set(id,[])
      suggested.get(id).push(teacher)
    }
  }
  const count = rows.filter(r => r.instructor).length
  const visible = missing ? rows.filter(r => !r.instructor) : rows
  const free = visible.filter(r => !r.meetings.length && !r.instructors.includes(Number(target)))
  const selection = free.filter(r => checked.includes(r.key)).map(r => r.key)
  const all = free.length > 0 && free.length === selection.length
  function suggestions(row) {
    const linked = suggested.get(row.item.subject) || []
    const choices = linked.filter(t => !row.instructors.includes(t.id))
    if (!linked.length) return <small>{search.trim() ? 'No match' : 'None'}</small>
    if (!choices.length) return <span>✓ {linked.length === 1 ? 'Added' : 'All added'}</span>
    return choices.map(t => {
      const name = teacherLabel(t,teachers)
      return <button type="button" key={t.id} aria-label={'Assign '+name+' to '+row.item.subject_code+' '+row.component}
        onClick={() => {
          setChecked(old => old.filter(key => key !== row.key))
          assign([row.key],ids => ids.includes(t.id) ? ids : [...ids,t.id])
        }}>+ {name}</button>
    })
  }
  return <>
    <div className="flow-heading"><h2>Assign instructors</h2><strong aria-live="polite">{count} of {rows.length} assigned</strong></div>
    {!readonly && <p>Choose one or more instructors per component. Each meeting has one instructor.</p>}
    {!readonly && <div className="flow-tools">
      <input aria-label="Search instructors" placeholder="Search instructors" type="search" value={search}
        onChange={e => {setSearch(e.target.value); setTarget('')}}/>
      <select aria-label="Bulk instructor" value={target} onChange={e => setTarget(e.target.value)}>
        <option value="">Choose instructor</option>{eligible.map(t =>
          <option key={t.id} value={t.id}>{teacherLabel(t,teachers)}</option>)}
      </select>
      <button className="secondary" title="Add to selected components and keep existing instructors" disabled={!target || !selection.length}
        onClick={() => {assign(selection,ids => [...ids,Number(target)]);setChecked([])}}>Assign selected ({selection.length})</button>
      <label><input type="checkbox" checked={missing} onChange={e => {setMissing(e.target.checked); setChecked([])}}/> Unassigned only</label>
    </div>}
    {search && !eligible.length && <p>No matching instructors. Clear the search to see all active instructors.</p>}
    {!readonly && <p className="flow-help">Suggestions come from Teachers → Assign subjects. Any active instructor can teach. Suggestions and bulk actions keep existing assignments.</p>}
    <div className="flow-table instructor-table"><table><thead><tr>
      {!readonly && <th><input type="checkbox" aria-label="Select available components" disabled={!free.length} checked={all}
        onChange={() => setChecked(all ? [] : free.map(r => r.key))}/></th>}
      <th>Subject</th><th>Component</th><th>Weekly hours</th>
      {!readonly && <th>Suggested teachers</th>}<th>Assigned to this section</th>
    </tr></thead><tbody>{visible.map((r,i) => <tr key={r.key}>
      {!readonly && <td><input type="checkbox" aria-label={'Select '+r.item.subject_code+' '+r.component}
        checked={selection.includes(r.key)} disabled={!free.includes(r)}
        onChange={e => setChecked(e.target.checked ? [...selection,r.key] : selection.filter(k => k !== r.key))}/></td>}
      {visible[i-1]?.item !== r.item ?
        <td className="component-subject" rowSpan={visible[i+1]?.item === r.item ? 2 : 1}>
          <strong>{r.item.subject_code}</strong><small>{r.item.subject_title}</small>
        </td> : <td className="mobile-subject"><strong>{r.item.subject_code}</strong><small>{r.item.subject_title}</small></td>}
      <td><span className={'component '+r.component}>{r.component}</span></td>
      <td>{duration(r.required)}</td>
      {!readonly && <td className="teacher-suggestions">{suggestions(r)}</td>}
      <td><Team {...{teachers,eligible,readonly}} row={r} change={ids => {
        setChecked(old => old.filter(key => key !== r.key))
        assign([r.key],ids)
      }}/></td>
    </tr>)}</tbody></table></div>
    {!readonly && rows.some(r => r.meetings.length > 0) && <p className="flow-help">
      To remove a scheduled instructor, edit their meetings or use Teachers → Reassign classes.
    </p>}
    {!visible.length && <p>{rows.length ? 'All components are assigned.' : 'Select subjects with weekly hours first.'}</p>}
  </>
}

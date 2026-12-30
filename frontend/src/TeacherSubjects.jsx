import { useState } from 'react'
import { duration } from './curriculumFlow'
import { teacherLabel, assignmentKey } from './actionClient'


export default function TeacherSubjects({report,row,teachers,changes,change}) {
  const [search,setSearch] = useState('')
  const [filter,setFilter] = useState('all')
  const needle = search.toLowerCase().trim()
  const selected = item => changes[assignmentKey(item)]?.assigned ?? item.instructors.includes(row.id)
  const matches = report.choices.filter(item =>
    [item.section,item.code,item.title,item.component].join(' ').toLowerCase().includes(needle) &&
    (filter === 'all' || (filter === 'assigned' ? selected(item) : !item.instructors.length)))
  const names = ids => ids.map(id => teachers.find(t => t.id === id)).filter(Boolean)
    .map(t => teacherLabel(t,teachers)).join(', ')
  return <div className="teacher-subjects">
    <p>Choose subjects already selected in a draft section. Adding {teacherLabel(row,teachers)} keeps the other instructors.</p>
    {report.readonly ? <p>This year is read-only.</p> : !report.choices.length ?
      <p>No draft subjects in this term. Select subjects in Curriculums first.</p> : <>
      <div className="action-grid">
        <label>Search subjects<input type="search" value={search} placeholder="Section, code or title"
          onChange={e => setSearch(e.target.value)}/></label>
        <label>Show<select value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">All draft subjects</option><option value="assigned">Assigned to this teacher</option>
          <option value="empty">Unassigned only</option>
        </select></label>
      </div>
      <div className="assignment-choices">
        {matches.map(item => <label className="action-line" key={assignmentKey(item)}>
          <input type="checkbox" checked={selected(item)} disabled={!!item.booked}
            aria-label={[item.section,item.code,item.component].join(' ')}
            onChange={e => change(item,e.target.checked)}/>
          <span><strong>{item.section} · {item.code} {item.component}</strong> · {duration(item.minutes)} / week<br/>
            {item.title}<small>{names(item.instructors) || 'Unassigned'}
              {item.booked ? ' · Reassign this instructor’s class meetings before removing them.' : ''}</small></span>
        </label>)}
        {!matches.length && <p>No subjects match these filters.</p>}
      </div>
      <p role="status">{Object.keys(changes).length} pending changes across all filters</p>
      {Object.values(changes).map(item => <div key={assignmentKey(item)}>
        <strong>{item.assigned ? 'Add to' : 'Remove from'}</strong> {item.section} · {item.code} {item.component}
      </div>)}
    </>}
  </div>
}

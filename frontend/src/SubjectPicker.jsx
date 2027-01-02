import { useRef, useState } from 'react'
import { SubjectForm } from './SubjectCatalog'
import { duration, subjectOptions, codeCollisions } from './curriculumFlow'

const pageSize = 12

export default function SubjectPicker({ section, subjects, setSubjects, rates, picked, change, readonly, notify, dirtyRef, pending }) {
  const [query,setQuery] = useState('')
  const [filter,setFilter] = useState('')
  const [page,setPage] = useState(0)
  const [adding,setAdding] = useState(false)
  const formDirty = useRef(false)
  const options = subjectOptions(subjects,section,rates)
  const selection = new Set(picked)
  const matches = options.filter(s => (!readonly || selection.has(s.id)) &&
    (s.code+' '+s.title).toLowerCase().includes(query.trim().toLowerCase()) &&
    (!filter || (filter === 'selected' ? selection.has(s.id) : s[filter] > 0)))
  const last = Math.max(0,Math.ceil(matches.length/pageSize)-1)
  const current = Math.min(last,page)
  const visible = matches.slice(current*pageSize, (current+1)*pageSize)
  const chosen = options.filter(s => selection.has(s.id))
  const duplicates = codeCollisions(section,picked,{subjects:Object.fromEntries(chosen.map(s => [s.id,s]))})
  const total = key => chosen.reduce((n,s) => n + Number(s[key]),0)
  const eligible = visible.filter(s => selection.has(s.id) || s.lec+s.lab > 0)
  const all = eligible.length > 0 && eligible.every(s => selection.has(s.id))
  const toggle = (rows,value) => {
    const next = new Set(picked)
    for (const s of rows) {
      if (value) next.add(s.id)
      else next.delete(s.id)
    }
    change([...next])
  }
  return <>
    <div className="flow-heading"><h2>Select subjects</h2>
      {!readonly && <button className="secondary" onClick={() => setAdding(true)}>+ Add subject</button>}
    </div>
    <p>New subjects use {rates.lec_minutes_per_unit} minutes per LEC unit and {rates.lab_minutes_per_unit} per LAB unit. Previously selected subjects keep their saved hours.</p>
    <div className="flow-tools">
      <input type="search" aria-label="Search subjects" placeholder="Search code or title" value={query}
        onChange={e => { setQuery(e.target.value); setPage(0) }}/>
      <select aria-label="Filter subjects" value={filter} onChange={e => { setFilter(e.target.value); setPage(0) }}>
        <option value="">All subjects</option><option value="lec">With lecture</option>
        <option value="lab">With laboratory</option>{!readonly && <option value="selected">Selected only</option>}
      </select>
      {!readonly && <button className="flow-link" title={!picked.length ? "Choose a subject first." : undefined} disabled={!picked.length} onClick={() => change([])}>Clear selection</button>}
    </div>
    <div className="flow-stats" aria-live="polite"><strong>{picked.length} selected</strong>
      <span>{total('lec_units')+total('lab_units')} units</span>
      <span>LEC {duration(total('lec'))}</span><span>LAB {duration(total('lab'))}</span>
      <strong>{duration(total('lec')+total('lab'))} / week</strong>
    </div>
    {!!duplicates.length && <div className="review-changes" role="alert">
      <strong>Different subjects share a printed code.</strong> Check the titles and clear any unintended selection.
      <ul>{duplicates.flat().map((s,i) => <li key={i}>{s.saved ? 'Saved curriculum' : 'Current catalog'} · {s.code} · {s.title}</li>)}</ul>
    </div>}
    <div className="flow-table subject-picker"><table>
      <colgroup>
        {!readonly && <col className="pick-column"/>}
        <col className="code-column"/>
        <col/>
        <col className="units-column"/>
        <col className="time-column"/>
      </colgroup>
      <thead><tr>
        {!readonly && <th><input type="checkbox" aria-label="Select page" disabled={!eligible.length} checked={all} onChange={() => toggle(eligible,!all)}/></th>}
        <th>Subject code</th><th>Descriptive title</th><th>Units</th><th>Weekly hours</th>
      </tr></thead>
      <tbody>{visible.map(s => <tr key={s.id} data-chosen={selection.has(s.id)}>
        {!readonly && <td><input id={'pick-'+s.id} type="checkbox" aria-label={'Select '+s.code} checked={selection.has(s.id)} disabled={!eligible.includes(s)}
          onChange={e => toggle([s],e.target.checked)}/></td>}
        <td><label htmlFor={'pick-'+s.id}>{s.code}</label>{!s.is_active && <small>Inactive</small>}</td>
        <td>{s.title}{!s.lab && !s.lec && <small>No weekly hours. Correct units in Subjects before adding.</small>}</td>
        <td>{s.lab_units+s.lec_units}</td><td>{duration(s.lab+s.lec)}</td>
      </tr>)}</tbody>
    </table></div>
    {!visible.length && <p>No subjects match this view.</p>}
    <div className="flow-tools pager"><span>{matches.length} subjects · Page {current+1} of {last+1}</span>
      <button className="secondary" title={!current ? "First page" : undefined} disabled={!current} onClick={() => setPage(current-1)}>Previous</button>
      <button className="secondary" title={current===last ? "Last page" : undefined} disabled={current===last} onClick={() => setPage(current+1)}>Next page</button>
    </div>
    {adding && <div className="catalog" onChangeCapture={() => {dirtyRef.current=true}}>
      <SubjectForm rates={rates} dirtyRef={formDirty} notify={notify}
        onCancel={() => {setAdding(false); dirtyRef.current=pending}}
        onSaved={s => {
          setSubjects(old => [...old,s])
          toggle([s],true)
          setQuery(s.code)
          setFilter('')
          setPage(0)
          setAdding(false)
          notify('Subject added to the catalog and selected. Save the draft to keep this selection.',true)
        }}/>
    </div>}
  </>
}

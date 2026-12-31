import { useEffect, useRef, useState } from 'react'
import { request, teacherLabel } from './actionClient'
import { duration } from './curriculumFlow'
import { directorData } from './managementResponses'
import './TeacherCatalog.css'

const byCode = (a,b) => a.code.localeCompare(b.code,undefined,{numeric:true,sensitivity:'base'})

export function AssignedSubjects({teacher,byId}) {
  const subjects = (teacher.catalog_subject_ids || []).map(id => byId.get(id)).filter(Boolean).sort(byCode)
  const code = s => <span key={s.id} title={s.title}>{s.code}{!s.is_active && ' (inactive)'}</span>
  if (!subjects.length) return <span className="no-subjects">None</span>
  return <div className="catalog-codes">{subjects.slice(0,3).map(code)}
    {subjects.length > 3 && <details>
      <summary>{subjects.length - 3} more</summary>
      <div className="catalog-codes">{subjects.slice(3).map(code)}</div>
    </details>}
  </div>
}

export function CatalogTable({visible,selected,toggle,busy}) {
  const active = visible.filter(s => s.is_active)
  const checked = active.filter(s => selected.has(s.id)).length
  const all = active.length > 0 && active.length === checked
  return <table aria-label="Subject catalog" className="catalog-picker">
    <thead><tr>
      <th><input type="checkbox" aria-label="Select visible active subjects" checked={all}
        ref={node => {if (node) node.indeterminate = checked > 0 && !all}}
        disabled={busy || !active.length} onChange={() => toggle(active,!all)}/></th>
      <th>Subject code</th><th>Descriptive title</th><th>Units</th><th>Hours</th>
    </tr></thead>
    <tbody>{visible.map(s => <tr key={s.id} data-selected={selected.has(s.id)}>
      <td><input id={'catalog-'+s.id} type="checkbox" aria-label={s.code} checked={selected.has(s.id)}
        disabled={busy} onChange={e => toggle([s],e.target.checked)}/></td>
      <th scope="row"><label htmlFor={'catalog-'+s.id}>{s.code}{!s.is_active && ' (inactive)'}</label></th>
      <td><label htmlFor={'catalog-'+s.id}>{s.title}</label></td>
      <td data-label="Units">{s.total_units}</td>
      <td data-label="Hours">{duration(Math.round(Number(s.hours_per_week)*60))}</td>
    </tr>)}</tbody>
  </table>
}

export default function TeacherCatalog({teacherId,close,setSubjects,setTeachers,notify,dirtyRef,savingRef}) {
  const [data,setData] = useState(null)
  const [selected,setSelected] = useState(new Set())
  const [search,setSearch] = useState('')
  const [filter,setFilter] = useState('all')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [revision,setRevision] = useState(0)
  const heading = useRef(null)
  const alert = useRef(null)
  useEffect(() => {
    const controller = new AbortController()
    const {signal} = controller
    heading.current?.focus()
    Promise.all([directorData('teachers',signal),directorData('subjects',signal)]).then(([teachers,subjects]) => {
      if (signal.aborted) return
      setTeachers(teachers)
      setSubjects(subjects)
      const teacher = teachers.find(t => t.id === teacherId)
      if (!teacher?.is_active) throw new Error('This teacher is no longer active. Return to Teachers.')
      const previous = new Set(teacher.catalog_subject_ids)
      setData({name:teacherLabel(teacher,teachers),initials:teacher.first_name[0]+teacher.last_name[0],previous,
        subjects:subjects.filter(s => s.is_active || previous.has(s.id)).sort(byCode)})
      setSelected(new Set(previous))
    }).catch(e => {if (!signal.aborted) setError(e.message)})
    return () => controller.abort()
  },[teacherId,revision,setSubjects,setTeachers])
  useEffect(() => {if (error) alert.current?.focus()},[error])

  const changes = ids => {
    const added = [...ids].filter(id => !data.previous.has(id)).length
    return {added,removed:data.previous.size - ids.size + added}
  }
  const {added,removed} = data ? changes(selected) : {added:0,removed:0}
  const toggle = (rows,include) => {
    const next = new Set(selected)
    for (const s of rows) {
      if (include) next.add(s.id)
      else next.delete(s.id)
    }
    const diff = changes(next)
    dirtyRef.current = Boolean(diff.added || diff.removed)
    setSelected(next)
  }
  const leave = (reload=false) => {
    if (savingRef.current || (dirtyRef.current && !window.confirm('Discard unsaved subject changes?'))) return
    dirtyRef.current = false
    if (!reload) return close()
    setData(null)
    setError('')
    setRevision(n => n+1)
  }
  const save = async () => {
    if (savingRef.current || !(added || removed)) return
    if (!selected.size && !window.confirm('Remove all subject suggestions for '+data.name+'? Existing section assignments and meetings will stay unchanged.')) return
    savingRef.current = true
    setBusy(true)
    setError('')
    try {
      const saved = await request('teachers/'+teacherId+'/subjects/','PUT',
        {previous_ids:[...data.previous],subject_ids:[...selected]})
      setTeachers(rows => rows.map(t => t.id === teacherId ? saved : t))
      dirtyRef.current = false
      notify('Subjects saved for '+data.name+'.',true)
      close()
    } catch (e) {
      setError(e.message)
    } finally {
      savingRef.current = false
      setBusy(false)
    }
  }
  const needle = search.trim().toLowerCase()
  const visible = data?.subjects.filter(s => (filter === 'all' || selected.has(s.id)) &&
    (s.code+' '+s.title).toLowerCase().includes(needle))
  return <section className="director-main directory teacher-catalog" onKeyDown={e => {
    if (e.key === 'Escape' && !(e.target.type === 'search' && search)) leave()
  }}>
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <button type="button" onClick={() => leave()} disabled={busy}>Teachers</button> / {data?.name || 'Assign subjects'}
    </nav>
    <div className="page-heading"><h1 tabIndex={-1} ref={heading}>Assign subjects</h1></div>
    {error && <div role="alert" className="status-message" tabIndex={-1} ref={alert}><span>{error}</span>{' '}
      <button type="button" className="flow-link" onClick={() => leave(true)}>Reload list</button></div>}
    {!data && !error && <p role="status">Loading subjects…</p>}
    {data && <>
      <div className="catalog-person">
        <span aria-hidden="true">{data.initials}</span>
        <div><h2>{data.name}</h2>Step 3 will suggest this teacher for the selected subjects across semesters. Existing sections and meetings stay unchanged.</div>
      </div>
      <div className="directory-filters">
        <label>Search subjects<input type="search" placeholder="Subject code or title" value={search}
          onChange={e => setSearch(e.target.value)}/></label>
        <div role="group" aria-label="Show subjects" className="catalog-filter">
          <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
            All subjects <b>{data.subjects.length}</b></button>
          <button type="button" aria-pressed={filter === 'selected'} onClick={() => setFilter('selected')}>
            Selected <b>{selected.size}</b></button>
        </div>
      </div>
      {visible.length ? <CatalogTable {...{visible,selected,toggle,busy}}/> :
        <p>{!data.subjects.length ? 'Add subjects in Subjects to get started.' :
          filter === 'selected' && !selected.size ? 'No subjects selected. Choose All subjects to see the catalog.' :
          'No subjects match this search.'}</p>}
    </>}
    <div className="catalog-footer page-actions">
      <span role="status">{data && <><strong>{selected.size} selected</strong>
        {added > 0 && ' · '+added+' new'}{removed > 0 && ' · '+removed+' removed'}</>}</span>
      <button type="button" disabled={busy} onClick={() => leave()}>Cancel</button>
      <button type="button" className="primary" disabled={!data || !(added || removed) || busy}
        onClick={save}>{busy ? 'Saving…' : 'Save assignments'}</button>
    </div>
  </section>
}

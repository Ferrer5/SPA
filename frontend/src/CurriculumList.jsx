import { useState } from 'react'
import { PageHeading } from './WorkspaceControls'
import { ActionMenu, BulkBar } from './ManagementActions'
import { DirectorLoading, EmptyRecords } from './DirectorWorkspace'
import { request, readOnly } from './actionClient'
import { components, duration, progress } from './curriculumFlow'
import './CurriculumFlow.css'

const links = {edit:0, subjects:1, instructors:2, plot:3, review:4}

export default function CurriculumList({ schoolYears, semesters, semesterId, termYear, curriculums, curriculaError, programs, classTypes,
  selected, setSelected, check, showAction, openTerm, openingId, navigate, feedback, notify, onOpen }) {
  const [filters,setFilters] = useState({query:'', program:'', status:''})
  const [exporting,setExporting] = useState(false)
  const locked = readOnly(termYear)
  const change = field => e => {
    setSelected([])
    setFilters({...filters,[field]:e.target.value})
  }
  const programOf = row => row.program_code || programs.find(p => p.id === row.program)?.program_code || 'Unassigned'
  const rows = (curriculums || []).filter(row =>
    (!filters.status || row.status === filters.status) &&
    (!filters.program || String(row.program ?? 'none') === filters.program) &&
    [row.name, row.program_title, programOf(row), row.major].join(' ').toLowerCase().includes(filters.query.trim().toLowerCase()))
  const action = (kind,key,chosen) => {
    if (Object.hasOwn(links,key)) onOpen(chosen[0].id,links[key])
    else showAction(kind,key,chosen)
  }
  async function download() {
    setExporting(true)
    try {
      const result = await request('actions/curricula/','POST',{action:'export',
        ids:rows.filter(r => !selected.length || selected.includes(r.id)).map(r => r.id)})
      notify(result.detail,true)
    } catch (error) { notify(error.message) }
    finally { setExporting(false) }
  }
  return <section className="director-main flow">
    <PageHeading title="Curriculums" navigate={navigate}>
      {semesterId && curriculums && !locked && <button className="primary" disabled={!!openingId}
        onClick={() => onOpen(null,0)}>+ New curriculum</button>}
      {!!rows.length && <button className="secondary" disabled={exporting} onClick={download}>
        {exporting ? 'Exporting…' : selected.length ? 'Export selected' : 'Export Excel'}
      </button>}
    </PageHeading>
    {!!semesters.length && <div className="flow-fields filters">
      <label>School year and academic term<select aria-label="School year and academic term" value={semesterId} onChange={e => openTerm(e.target.value)}>
        <option value="">Select an academic term</option>
        {semesters.map(t => <option key={t.id} value={t.id}>
          {schoolYears.find(y => y.id === t.school_year)?.name} · {t.label || 'Term '+t.term}
        </option>)}
      </select></label>
      {semesterId && curriculums && <><label>Search<input type="search" value={filters.query} placeholder="Name or program" onChange={change('query')}/></label>
      <label>Program<select aria-label="Program" value={filters.program} onChange={change('program')}><option value="">All programs</option>
        <option value="none">Unassigned</option>
        {programs.map(p => <option key={p.id} value={p.id}>{p.program_code}</option>)}</select></label>
      <label>Status<select aria-label="Status" value={filters.status} onChange={change('status')}>
        <option value="">All statuses</option><option>Draft</option><option>Published</option></select></label></>}
    </div>}
    {feedback}
    {!!semesters.length && !semesterId && <EmptyRecords>Select an academic term to create or export curriculums.</EmptyRecords>}
    {!semesters.length && <EmptyRecords>Add a school year and an academic term to create a curriculum.
      <button type="button" onClick={() => navigate('director')}>Go to School Years</button>
    </EmptyRecords>}
    {locked && <p>This year is read-only. Use School Year actions to restore or unlock it.</p>}
    {semesterId && curriculaError && <div className="curricula-warning" role="alert">
      Could not load curriculums for this term. Check your connection and try again.
      <button type="button" className="secondary" onClick={() => openTerm(semesterId)}>Retry</button>
    </div>}
    {semesterId && !curriculums && !curriculaError && <DirectorLoading>Loading curriculums…</DirectorLoading>}
    {openingId && <DirectorLoading>Opening curriculum…</DirectorLoading>}
    {semesterId && curriculums && !openingId && <>
      <BulkBar {...{rows,selected,setSelected,locked}} kind="curricula" show={showAction}/>
      {!rows.length ? <EmptyRecords>{curriculums.length ? 'No matching curriculums. Try another filter.' : 'No curriculums in this term yet.'}</EmptyRecords> :
        <div className="flow-table curriculum-records"><table><thead><tr>
          <th aria-label="Select"/><th>Curriculum</th><th>Program</th><th>Students</th><th>Subjects</th>
          <th>Assigned</th><th>Scheduled / required</th><th>Status</th><th>Actions</th>
        </tr></thead><tbody>{rows.map(row => {
          const parts = components(row)
          const totals = progress(parts)
          return <tr key={row.id}>
            <td>{check(row)}</td>
            <td><button className="flow-link" onClick={() => onOpen(row.id)}>{row.name}</button>
              <small>{classTypes.find(c => c.id === row.class_type)?.name}</small></td>
            <td data-label="Program">{programOf(row)}{row.major && <small>{row.major}</small>}</td><td data-label="Students">{row.student_count}</td>
            <td data-label="Subjects">{row.subject_count}</td>
            <td data-label="Assigned">{totals.assigned} / {parts.length}</td>
            <td data-label="Scheduled / required">{duration(totals.booked)} / {duration(totals.required)}</td>
            <td><span className="record-status" data-status={row.status}>{row.status}</span></td>
            <td><ActionMenu kind="curricula" row={row} year={termYear} show={action}/></td>
          </tr>
        })}</tbody></table></div>}
    </>}
  </section>
}

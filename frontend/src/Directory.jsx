import { useState } from 'react'
import TeacherCatalog, { AssignedSubjects } from './TeacherCatalog'
import { ActionMenu, BulkBar } from './ManagementActions'
import { EmptyRecords, Overview } from './DirectorWorkspace'
import { nameOf, teacherLabel } from './actionClient'
import { PageHeading, RecordsTable } from './WorkspaceControls'

export function YearsDirectory({ schoolYears, semesters, teachers, rooms, subjects, navigate, feedback,
  edit, showAction, openTerm }) {
  const years = [...schoolYears].sort((a,b) => Number(a.archived)-Number(b.archived) ||
    Number(b.is_current)-Number(a.is_current) || b.name.localeCompare(a.name))
  function open(year) {
    const first = semesters.filter(t => t.school_year === year.id).sort((a,b) => a.sequence-b.sequence)[0]
    if (first) openTerm(first.id)
    else showAction('years','terms',[year])
  }
  return <section className="director-main directory">
    <PageHeading title="School Years" navigate={navigate}>
      <button type="button" className="primary" onClick={() => edit('school-years')}>Add school year</button>
      <button type="button" onClick={() => showAction('history','history',[])}>Activity &amp; recycle bin</button>
    </PageHeading>
    {feedback}
    <Overview {...{teachers,rooms,subjects,navigate}}/>
    <div className="group-heading"><h2>School years on file</h2></div>
    {!years.length ? <EmptyRecords illustrated>Add your first school year to start a curriculum.</EmptyRecords> :
      <RecordsTable label="School years on file" rows={years} columns={['School year','Academic terms','Curriculums','Status']}
        cells={year => [year.name,year.semester_count,year.curriculum_count,
          <div className="year-badges" key="status">
            {year.is_current && <span className="state-tag good">Current</span>}
            {year.archived ? <span className="state-tag">Archived</span> : year.locked ?
              <span className="state-tag locked">Locked</span> : !year.is_current && <span className="state-tag">Active</span>}
          </div>]}
        actions={year => <>
          <button type="button" onClick={() => open(year)}>Open</button>
          <ActionMenu kind="years" row={year} show={showAction}/>
        </>}/>}
    <p className="button-note">New years start with two semesters. Use the row menu to manage terms or copy a year.</p>
  </section>
}

export function ResourceDirectory({ kind, rows, navigate, feedback, edit, check, showAction, selected, setSelected,
  subjects = [], setSubjects, setTeachers, notify, dirtyRef, savingRef }) {
  const [catalogId,setCatalogId] = useState(null)
  const [search,setSearch] = useState('')
  const [status,setStatus] = useState('all')
  const isTeacher = kind === 'teachers'
  if (catalogId) return <TeacherCatalog teacherId={catalogId} close={() => setCatalogId(null)}
    {...{setSubjects,setTeachers,notify,dirtyRef,savingRef}}/>
  const byId = new Map(subjects.map(s => [s.id,s]))
  const title = kind === 'teachers' ? 'Teachers' : 'Rooms'
  const singular = kind === 'teachers' ? 'teacher' : 'room'
  const visible = rows.filter(r => nameOf(r).toLowerCase().includes(search.trim().toLowerCase()) &&
    (status === 'all' || (status === 'active') === r.is_active))
  const change = setter => e => {setSelected([]);setter(e.target.value)}
  return <section className={'director-main directory'+(isTeacher ? ' teacher-directory' : '')}>
    <PageHeading {...{title,navigate}}>
      <button type="button" className="primary" onClick={() => edit(kind)}>Add {singular}</button>
    </PageHeading>
    {feedback}
    {!rows.length ? <EmptyRecords>No {kind} yet. Add your first {singular} to start scheduling.</EmptyRecords> : <>
      <div className="directory-filters">
        <label>Search {kind}<input type="search" value={search} placeholder={title.slice(0,-1)+' name'} onChange={change(setSearch)}/></label>
        <label>Status<select aria-label="Status" value={status} onChange={change(setStatus)}>
          <option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
        </select></label>
      </div>
      <BulkBar {...{kind,rows:visible,selected,setSelected,show:showAction}}/>
      {!visible.length ? <EmptyRecords>No {kind} match these filters.</EmptyRecords> :
        <RecordsTable rows={visible} label={title} check={check} columns={isTeacher ? ['Teacher name','Assigned subjects','Status'] : ['Room name','Status']}
          cells={row => [isTeacher ? teacherLabel(row,rows) : nameOf(row),
            ...(isTeacher ? [<AssignedSubjects key="codes" teacher={row} byId={byId}/>] : []),
            <span key="state" className={'state-tag'+(row.is_active ? ' good' : '')}>
            {row.is_active ? 'Active' : 'Inactive'}</span>]}
          actions={row => <>
            {isTeacher && row.is_active && <button type="button" className="assign-catalog" onClick={() => {
              notify('')
              setSelected([])
              setCatalogId(row.id)
            }}>Assign subjects</button>}
            {row.is_active && <button type="button" onClick={() => edit(kind,row)}>Edit</button>}
            <ActionMenu {...{kind,row,show:showAction}} name={kind === 'teachers' ? teacherLabel(row,rows) : undefined}/>
          </>}/>}
    </>}
  </section>
}

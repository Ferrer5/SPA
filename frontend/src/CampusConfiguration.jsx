import { useEffect, useRef, useState } from 'react'
import { EmptyRecords } from './DirectorWorkspace'
import { MoreActions, PageHeading, RecordsTable, Tabs } from './WorkspaceControls'
import SignatorySettings from './SignatorySettings'
import RecordEditor from './RecordEditor'
import { readOnly, request } from './actionClient'
import { directorData } from './managementResponses'
import { minutes, timeLabel } from './availability'
import { duration } from './curriculumFlow'

const sections = ['General','Academic Structure','Scheduling Rules','Academic Terms','Signatories']
const time = value => timeLabel(minutes(value))
const hours = value => value % 60 ? duration(value) : (value / 60)+(value === 60 ? ' hour' : ' hours')

function Catalog({ title, name, path, rows, fields, columns, cells, refresh, fixed, usage,
  searchable, empty, locked, addAlternative, context, notify }) {
  const [editor,setEditor] = useState(null)
  const [message,setMessage] = useState('')
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [query,setQuery] = useState('')
  const checking = useRef(false)
  const visible = rows.filter(row => !query.trim() || cells(row).join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  function open(row, impact) {
    setMessage('')
    notify?.('')
    setError('')
    const detail = impact ? [context,...cells(row),impact.message].filter(Boolean).join(' · ') : context
    setEditor({row,remove:!!impact,blocked:impact?.blocked,impact:detail,
      title:(impact ? 'Remove ' : row ? 'Edit ' : 'Add ')+name})
  }
  async function remove(row) {
    if (checking.current) return
    checking.current=true
    setBusy(true)
    setMessage('')
    setError('')
    try {
      const impact = await request('actions/removal/?resource='+path+'&id='+row.id)
      open(row,impact)
    } catch (err) {setError(err.message)}
    finally {checking.current=false; setBusy(false)}
  }
  async function saved() {
    setEditor(null)
    setBusy(true)
    const result = name[0].toUpperCase()+name.slice(1)+(editor.remove ? ' removed.' : editor.row ? ' updated.' : ' added.')
    if (notify) notify(result,true)
    else setMessage(result)
    if (!editor.remove) setQuery('')
    try {await refresh()}
    catch {setError('Reload the page to refresh the records.')}
    finally {setBusy(false)}
  }
  return <section className="record-group">
    <div className="group-heading"><h2>{title}</h2>
      {!locked && !addAlternative && <button type="button" className="primary" disabled={busy}
        onClick={() => open()}>Add {name}</button>}
    </div>
    {locked && <p className="button-note">This school year is read-only.</p>}
    {searchable && rows.length > 0 && <input className="catalog-search" type="search" aria-label={'Search '+title.toLowerCase()}
      placeholder={'Search '+title.toLowerCase()} value={query} onChange={event => setQuery(event.target.value)}/>}
    {busy && <p role="status">Checking records…</p>}
    {message && <p className="status-message success" role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {visible.length ? <RecordsTable label={title} rows={visible} {...{columns,cells}}
      actions={row => {
        if (locked) return <button type="button" onClick={() => usage.run(row)}>{usage.title}</button>
        const choices = usage ? [['usage',usage.title],['delete','Remove']] : [['delete','Remove']]
        return <>
          <button type="button" disabled={busy} onClick={() => open(row)}>Edit</button>
          <MoreActions name={cells(row)[0]+' · '+cells(row)[1]} choices={choices} disabled={busy}
            onPick={key => key === 'usage' ? usage.run(row) : remove(row)}/>
        </>
      }}/> : <EmptyRecords>
        {rows.length ? 'No matching records. Try another search.' : addAlternative || (locked ? 'No academic terms on file.' : empty)}
      </EmptyRecords>}
    {editor && <RecordEditor {...editor} path={path+'/'} fixed={fixed} close={() => setEditor(null)} onSaved={saved}
      fields={fields}/>}
  </section>
}

export function TermCatalog({ year, terms, refresh, openTerm }) {
  const rows = terms.filter(t => t.school_year === year.id).sort((a,b) => a.sequence-b.sequence)
    .map(row => ({...row,name:row.name || row.label}))
  return <Catalog key={year.id} title="Academic terms" path="semesters" name="academic term"
    rows={rows} refresh={refresh} context={'School year '+year.name} locked={readOnly(year)} fixed={{school_year:year.id}}
    columns={['Sequence','Academic term']} cells={row => [row.sequence,row.label]}
    usage={{title:'Open curriculums',run:row => openTerm(row.id)}}
    empty={'No terms yet for '+year.name+'. Add a term to start planning classes.'}
    fields={[{key:'term',label:'Sequence',type:'number',min:1},{key:'name',label:'Term name',maxLength:80}]}/>
}

function AcademicTerms({ schoolYears, termYear, semesters, openTerm, navigate, refresh }) {
  const [chosen,setChosen] = useState('')
  const year = schoolYears.find(y => String(y.id) === chosen) || termYear ||
    schoolYears.find(y => y.is_current) || schoolYears.find(y => !readOnly(y)) || schoolYears[0]
  if (!year) return <EmptyRecords>
    Add a school year before creating terms.
    <button type="button" onClick={() => navigate('director')}>Go to School Years</button>
  </EmptyRecords>
  return <>
    <label className="year-picker">School year
      <select aria-label="School year" value={year.id} onChange={e => setChosen(e.target.value)}>
        {schoolYears.map(y => <option key={y.id} value={y.id}>{y.name}
          {y.archived ? ' (archived)' : y.locked ? ' (locked)' : y.is_current ? ' (current)' : ''}</option>)}
      </select>
    </label>
    <TermCatalog {...{year,terms:semesters,openTerm,refresh}}/>
  </>
}

function Structure({ departments, programs, refresh, showAction }) {
  const [page,setPage] = useState(0)
  const counts = new Map()
  for (const p of programs) counts.set(p.department,(counts.get(p.department) || 0)+1)
  return <Tabs labels={['Departments','Programs']} current={page} select={setPage} name="Academic structure" compact>
    {page === 0 ? <Catalog title="Departments" path="departments" name="department" rows={departments} refresh={refresh} searchable
      columns={['Code','Department name','Programs']} cells={row => [row.department_code,row.department_name,counts.get(row.id) || 0]}
      usage={{title:'View programs',run:row => showAction('departments','usage',[row])}}
      empty="No departments yet. Add a department to organize your programs."
      fields={[{key:'department_code',label:'Department code',maxLength:50},{key:'department_name',label:'Department name',maxLength:200}]}/> :
      <Catalog title="Programs" path="programs" name="program" rows={programs} refresh={refresh} searchable
        columns={['Code','Program title','Department']} cells={row => [row.program_code,row.program_title,row.department_name]}
        usage={{title:'View curriculums',run:row => showAction('programs','usage',[row])}}
        empty="No programs yet. Add a program and choose its department."
        addAlternative={!departments.length && <>Create a department first to link your programs.
          <button type="button" onClick={() => setPage(0)}>Go to departments</button></>}
        fields={[{key:'department',label:'Department',options:departments.map(r=>({id:r.id,label:r.department_name}))},
          {key:'program_code',label:'Program code',maxLength:50},{key:'program_title',label:'Program title',maxLength:200}]}/>}
  </Tabs>
}

export function SchedulingRules({ rate, classTypes, breaks, edit, showAction, refresh, saveRate, notify }) {
  const [editing,setEditing] = useState(false)
  const shifts = [...classTypes].sort((a,b) => a.name.localeCompare(b.name))
  const missing = ['Day','Night'].some(name => !shifts.some(r => r.name === name))
  return <>
    <section className="record-group">
      <div className="group-heading"><h2>Unit-to-hour conversion</h2>
        <button type="button" onClick={() => {notify('');setEditing(true)}}>Edit conversion</button>
      </div>
      <div className="conversion-pair">
        {['lec','lab'].map(kind => <div key={kind}>
          <span>{kind === 'lec' ? 'Lecture' : 'Laboratory'}</span>
          <strong>1 {kind.toUpperCase()} unit = {hours(rate[kind+'_minutes_per_unit'])}</strong>
        </div>)}
      </div>
      <p className="button-note">New assignments use these rates. Existing assignments keep their saved hours.</p>
      {editing && <RecordEditor title="Edit conversion" singleton path="scheduling-settings/" row={rate}
        impact="Enter the teaching time for one unit in minutes."
        fields={['lec','lab'].map(kind => ({key:kind+'_minutes_per_unit',label:kind.toUpperCase()+' minutes per unit',type:'number',min:30}))}
        close={() => setEditing(false)} onSaved={updated => {
          setEditing(false)
          notify('Conversion saved.',true)
          saveRate(updated)
        }}/>}
    </section>
    <section className="record-group">
      <div className="group-heading"><h2>Class schedules</h2>
        {missing && <button className="primary" type="button" onClick={() => edit('class-types')}>Add class type</button>}
      </div>
      {shifts.length ? <RecordsTable label="Class schedules" rows={shifts} columns={['Class type','Start time','End time']}
        cells={row => [row.name,time(row.starts_at),time(row.ends_at)]} actions={row => <>
          <button type="button" onClick={() => edit('class-types',row)}>Edit</button>
          <MoreActions name={row.name} choices={[['usage','View schedules']]} onPick={() => showAction('class-types','usage',[row])}/>
        </>}/> : <EmptyRecords>Set up Day or Night hours to start scheduling.</EmptyRecords>}
    </section>
    <Catalog title="Break periods" path="break-periods" name="break period" rows={breaks} refresh={refresh} notify={notify}
      columns={['Break name','Class type','Start time','End time']}
      cells={r=>[r.break_name,shifts.find(t=>t.id===r.class_type)?.name,time(r.start_time),time(r.end_time)]}
      empty="No breaks configured. Add a break to reserve time between classes."
      addAlternative={!shifts.length && 'Set a class schedule before adding breaks.'}
      fields={[{key:'class_type',label:'Class type',options:shifts.map(r=>({id:r.id,label:r.name}))},
        {key:'break_name',label:'Break name',maxLength:100},{key:'start_time',label:'Start time',type:'time'},{key:'end_time',label:'End time',type:'time'}]}/>
  </>
}

export default function CampusConfiguration({ schoolYears, termYear, semesters, programs, classTypes, settings,
  setSignatoryDefaults, showAction, openTerm, navigate, feedback, edit, refreshTerms, refreshPrograms, refreshSubjects, notify }) {
  const [page,setPage] = useState(0)
  const [data,setData] = useState(null)
  const [error,setError] = useState('')
  const [retry,setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const {signal} = controller
    Promise.all(['departments','break-periods','scheduling-settings'].map(path => directorData(path,signal)))
      .then(([departments,breaks,rate]) => {if (!signal.aborted) setData({departments,breaks,rate})})
      .catch(err => {if (!signal.aborted) setError(err.message)})
    return () => controller.abort()
  },[retry,classTypes.length])
  async function updateList(key,path) {
    const rows = await request(path+'/')
    setData(old => ({...old,[key]:rows}))
  }
  const saveRate = rate => {
    setData(old => ({...old,rate}))
    refreshSubjects().catch(() => notify('Conversion saved. Reload to refresh subject hours.'))
  }
  return <section className="director-main settings-page">
    <PageHeading title="School Settings" navigate={navigate}/>
    <p>Manage campus information, academic structure, scheduling rules, terms and signatories.</p>
    <Tabs labels={sections} name="School settings" current={page} select={index => {
      if (page !== index) {setPage(index);notify('')}
    }}>
      {feedback}
      {page === 0 && <section className="campus-info">
        <div className="group-heading"><h2>Campus information</h2>
          <button type="button" onClick={() => edit('settings',settings)}>Edit information</button>
        </div>
        <dl>
          <div><dt>Campus name</dt><dd>{settings.campus_name || 'Not set'}</dd></div>
          <div><dt>School address</dt><dd>{settings.school_address || 'Not set'}</dd></div>
        </dl>
      </section>}
      {page === 4 && <SignatorySettings {...{notify,setSignatoryDefaults}}/>}
      {page === 3 && <AcademicTerms {...{schoolYears,termYear,semesters,openTerm,navigate,refresh:refreshTerms}}/>}
      {(page === 1 || page === 2) && (error ? <>
        <p role="alert">{error}</p>
        <button className="secondary" type="button" onClick={() => {setError('');setRetry(retry+1)}}>Retry configuration</button>
      </> : !data ? <p role="status">Loading campus configuration…</p> :
        page === 1 ? <Structure {...{departments:data.departments,programs,showAction}}
          refresh={() => Promise.all([updateList('departments','departments'),refreshPrograms()])}/> :
          <SchedulingRules {...{...data,classTypes,showAction,edit,saveRate,notify}}
            refresh={() => updateList('breaks','break-periods')}/>)}
    </Tabs>
  </section>
}

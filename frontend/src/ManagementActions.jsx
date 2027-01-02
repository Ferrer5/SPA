import { readyToPublish } from './curriculumFlow'
import { useEffect, useRef, useState } from 'react'
import { TermCatalog } from './CampusConfiguration'
import { MoreActions } from './WorkspaceControls'
import { nameOf, optionsFor, readOnly, request, teacherLabel, assignmentKey } from './actionClient'
import TeacherSubjects from './TeacherSubjects'
import ResourceSchedule from './ResourceSchedule'
import SectionActions from './SectionActions'
import './ManagementActions.css'

const labels = {
  unset:'Clear current', rename:'Edit year', terms:'Manage terms', summary:'Year summary', current:'Set as current',
  archive:'Archive', lock:'Lock', unlock:'Unlock', restore:'Restore', delete:'Move to recycle bin',
  edit:'Edit details', signatories:'Edit signatories', copy:'Copy',
  unpublish:'Unpublish', reset:'Reset schedule', validate:'Check completeness & conflicts',
  publish:'Publish', print:'Print preview', activate:'Reactivate', deactivate:'Deactivate',
  export:'Export Excel', duplicate:'Duplicate subject', usage:'View usage', hours:'Update assigned hours',
  assign:'Manage section assignments', availability:'Availability & vacant times', transfer:'Transfer classes', schedule:'Weekly schedule',
  history:'Activity & recycle bin',
}

export function ActionMenu({ kind, row, year, show, name }) {
  return <MoreActions name={name || nameOf(row)} choices={optionsFor(kind,row,year)} onPick={key => show(kind,key,[row])}/>
}

export function BulkBar({ rows, kind, selected, setSelected, show, locked }) {
  if (!rows?.length) return null
  const chosen = rows.filter(row => selected.includes(row.id))
  const all = chosen.length === rows.length
  const options = kind === 'curricula' ? ['validate','copy',...(!locked ? ['publish'] : []),'print'] :
    ['activate','deactivate',...(kind === 'subjects' ? ['hours'] : []),'export']
  return <div className="bulk-bar">
    <label><input type="checkbox" checked={all} onChange={() => setSelected(all ? [] : rows.map(row=>row.id))}/>
      Select all {rows.length}</label>
    <span>{chosen.length ? chosen.length+' selected' : 'Select records for bulk actions'}</span>
    {!!chosen.length && <select className="action-menu" value="" aria-label="Bulk actions"
      onChange={e => show(kind,e.target.value,chosen)}>
      <option value="" disabled>Bulk actions</option>
      {options.map(a => <option key={a} value={a}>{labels[a]}</option>)}
    </select>}
    {!!chosen.length && <button type="button" onClick={()=>setSelected([])}>Clear</button>}
  </div>
}

function YearAction({ row, action, terms, refresh, openTerm, data }) {
  if (action === 'terms') return <TermCatalog year={row} {...{terms,refresh,openTerm}}/>
  if (action === 'summary') return <div className="action-grid">
    {Object.entries(data).map(([key,value]) => <div className="action-card" key={key}><strong>{value}</strong> {key}</div>)}
  </div>
  if (action === 'delete') return <>
    <p>{data.terms} terms · {data.sections} curriculums · {data.restrictions} unavailable periods</p>
    <p>{data.sections || data.restrictions ? 'This year is in use. Archive it to keep the linked records.' :
      'Move this school year and its empty terms to the recycle bin? You can restore them later.'}</p>
  </>
  if (action === 'rename' && data.published) return <p>Unpublish the {data.published} published schedules before renaming this year.</p>
  if (action === 'copy' || action === 'rename') return <>
    <label>School year<input type="text" name="name" required placeholder="2027-2028"
      pattern="[0-9]{4}-[0-9]{4}" defaultValue={action === 'rename' ? row.name : ''}/></label>
    {action === 'copy' && <>
      <label className="action-line"><input type="checkbox" name="sections"/>Include sections and subjects as drafts</label>
      <p>Copies all terms. Instructor assignments, room assignments, unavailable periods and publication status stay in the original year.</p>
    </>}
  </>
  const notes = {
    unset:'Stop opening this year by default when you sign in.',
    current:'This year will open by default when you sign in. Public schedules stay unchanged.',
    lock:'Make this year and its terms and schedules read-only until you unlock it.',
    unlock:'Allow edits to this year and its schedules again.',
    archive:'Keep this year read-only and clear its current status. Published schedules remain visible.',
    restore:'Return this year to the active list. Its previous lock setting is retained.',
  }
  return <p>{notes[action]}</p>
}

function History({ data, apply, busy }) {
  return <>
    <h3>Recycle bin</h3>
    {!data.trash.length && <p>No deleted years or drafts.</p>}
    {data.trash.map(r => <div className="action-line" key={r.id}>
      <span>{r.label} · {r.kind} · {new Date(r.created).toLocaleString()}</span>
      <button type="button" disabled={busy} onClick={() => {
        if (window.confirm('Undo deletion of ' + r.label + '?')) apply({action:'recover',id:r.id})
      }}>Restore</button></div>)}
    <h3>Last 100 changes</h3>
    {data.activity.map((r,i) => <div className="action-card" key={i}>
      <strong>{r.action}</strong> · {new Date(r.created).toLocaleString()} · {r.director__username}
      <p>{r.description}</p>
    </div>)}
  </>
}

function Usage({ kind, action, data }) {
  if (!data.length) return <p>No linked records.</p>
  return data.map(r => <label key={r.id} className="action-line">
    {action === 'hours' && <input type="checkbox" disabled={!r.editable} name="ids" value={r.id}/>}
    <span>{r.code && <strong>{r.code} · </strong>}{r.section || r.name} · {r.term} · {r.status}
      {kind === 'subjects' && <small>{r.instructors || 'No instructor'}</small>}
      {action === 'hours' && <small>LEC / LAB minutes · {r.current.join(' / ')} → {r.proposed.join(' / ')}</small>}
    </span>
    {kind !== 'subjects' &&
      <a target="_blank" rel="noreferrer" href={'/api/management/curricula/'+r.id+'/print/'}>Preview</a>}
  </label>)
}

export default function ManagementActions({ task, close, onSaved, openTerm, refresh, years,
  semesters, semesterId, programs, teachers, rooms, shifts }) {
  const { kind, action, rows } = task
  const [signedCopy,setSignedCopy] = useState(!!task.signedCopy)
  const row = rows[0]
  const dialog = useRef(null)
  const dirty = useRef(false)
  const [busy,setBusy] = useState(false)
  const sending = useRef(false)
  const [success,setSuccess] = useState('')
  const [savedWithoutRefresh,setSavedWithoutRefresh] = useState(false)
  const [error,setError] = useState('')
  const [report,setReport] = useState(null)
  const [revision,setRevision] = useState(0)
  const [changes,setChanges] = useState({})
  const changeSubject = (item,assigned) => {
    const next = {...changes}
    if (item.instructors.includes(row.id) === assigned) delete next[assignmentKey(item)]
    else next[assignmentKey(item)] = {...item,assigned}
    dirty.current = !!Object.keys(next).length
    setChanges(next)
    setError('')
  }
  const terms = semesters.map(t => {
    const year = years.find(y => y.id === t.school_year)
    return {...t, display:year?.name + ' · ' + t.label, readonly:readOnly(year)}
  })
  const resource = ['teachers','rooms'].includes(kind) && ['assign','availability','transfer','schedule','print'].includes(action)
  const [term,setTerm] = useState(String(semesterId || terms[0]?.id || ''))
  const url = 'actions/' + kind + '/'
  const detail = kind === 'curricula' && ['publish','unpublish','validate','reset','signatories','delete','edit'].includes(action)
  const query = resource || (kind === 'years' && ['delete','rename'].includes(action)) || ['history','summary','usage','hours'].includes(action)
  const needsData = detail || query
  // History and the year list refresh separately. Wait for both before displaying the result.
  const restoring = action === 'history' && busy
  const ready = !restoring && (!needsData || report !== null)
  const sections = detail ? report : rows
  const save = !['terms','history','usage','summary','validate','schedule','print'].includes(action) &&
    !(resource && (!term || report?.readonly))
  const dismiss = () => {
    if (!busy && (!dirty.current || window.confirm('Discard unsaved changes?'))) close()
  }
  useEffect(() => {
    const node = dialog.current
    node.showModal()
    function beforeUnload(event) {
      if (dirty.current) { event.preventDefault(); event.returnValue = '' }
    }
    window.addEventListener('beforeunload',beforeUnload)
    return () => { node.close(); window.removeEventListener('beforeunload',beforeUnload) }
  },[])
  useEffect(() => {
    if (!needsData || (resource && !term)) return
    let active = true
    const load = detail ? Promise.all(rows.map(c => request('curricula/'+c.id+'/'))) :
      request(url + '?' + new URLSearchParams(action === 'hours' ?
        {ids:rows.map(subject => subject.id).join(',')} : {id:row?.id || '', term,action}))
    load.then(data => { if (active) setReport(data) }).catch(e => { if (active) setError(e.message) })
    return () => { active = false }
  },[needsData, resource, detail, rows, row, url, term, revision, action])

  async function apply(values) {
    if (sending.current || savedWithoutRefresh) return
    sending.current=true
    setSuccess('')
    setBusy(true)
    setError('')
    let committed = false
    try {
      let result
      if (action === 'edit') values.program = values.program || null
      if (action === 'duplicate') {
        await request('subjects/', 'POST', {...values,lec_units:row.lec_units,lab_units:row.lab_units})
      } else {
        result = await request(url,'POST',{action,term,id:row?.id,ids:rows.map(r => r.id),...values})
      }
      committed = true
      dirty.current = false
      if (action === 'availability' || action === 'history') {
        setSuccess(result?.detail || 'Saved.')
        setReport(null)
        setRevision(n => n+1)
        if (action === 'history') await refresh()
      } else await onSaved(result?.detail || 'Saved.')
    } catch (e) {
      if (committed) setSavedWithoutRefresh(true)
      setError(committed ? 'Saved. Refresh the page to see the latest records.' : e.message)
    }
    finally { sending.current=false;setBusy(false) }
  }

  function submit(event) {
    event.preventDefault()
    if (blocked || sending.current) return
    const fields = new FormData(event.currentTarget)
    const values = Object.fromEntries(fields)
    if (kind === 'years' && action === 'copy') values.sections = fields.has('sections')
    if (detail && ['unpublish','reset','signatories','delete','edit'].includes(action)) values.digest = sections[0].schedule_digest
    if (action === 'publish') {
      if (signedCopy && !fields.has('consent')) return
      values.authorize_signatures = signedCopy
      delete values.printMode
      delete values.consent
      values.digests = Object.fromEntries(sections.map(c => [c.id,c.schedule_digest]))
    }
    if (action === 'assign') {
      const changeset = Object.values(changes)
      const details = changeset.map(c => (c.assigned ? 'Add to ' : 'Remove from ')+c.section+' · '+c.code+' '+c.component)
      if (!window.confirm('Update subjects for '+teacherLabel(row,teachers)+'?\n\n'+details.join('\n'))) return
      return apply({changes:changeset.map(({id,component,revision,assigned}) => ({id,component,revision,assigned}))})
    }
    if (action === 'availability') values.action = 'block'
    if (action === 'transfer' || action === 'hours') {
      const teacher = kind === 'teachers'
      const keys = fields.getAll(teacher ? 'components' : 'ids')
      if (!keys.length) { setError('Select at least one eligible draft record.'); return }
      if (teacher) {
        values.components = keys.map(k => JSON.parse(k))
        values.review = Object.fromEntries(report.assignments.map(r => [assignmentKey(r),r.revision]))
      }
      else {
        values.ids = keys.map(Number)
        if (action === 'transfer') {
          values.review = Object.fromEntries(report.meetings.map(m => [m.id,m.revision]))
          values.target_name = rooms.find(r => r.id === Number(values.target))?.name
        }
      }
      if (action === 'hours') {
        values.subject_ids = rows.map(subject => subject.id)
        values.review = Object.fromEntries(report.map(r => [r.id,r.proposed]))
      }
      const details = teacher ? report.assignments.filter(r => keys.includes(JSON.stringify([r.id,r.component])))
        .map(r => r.section+' · '+r.code+' '+r.component+' · '+r.booked+' meetings') : []
      if (!window.confirm([labels[action] + ' for ' + keys.length + ' selected records?',...details].join('\n'))) return
    }
    apply(values)
  }
  const stale = ['publish','unpublish'].includes(action) && sections?.some(s => {
    const source = rows.find(r => r.id === s.id)
    return source?.schedule_digest && source.schedule_digest !== s.schedule_digest
  })
  const booked = kind === 'curricula' && action === 'delete' && sections?.[0]?.curriculum_subjects.some(s => s.meetings.length)
  const blocked = stale || (action === 'unpublish' && sections?.[0]?.status !== 'Published') || booked || (action === 'assign' && !Object.keys(changes).length) || (kind === 'years' && action === 'delete' && Boolean(report?.sections || report?.restrictions)) ||
    (action === 'rename' && Boolean(report?.published)) ||
    (action === 'publish' && !sections?.every(c => readyToPublish(c) && c.status === 'Draft')) ||
    (action === 'hours' && !report?.some(r => r.editable))
  const content = <>
    {kind === 'years' && <YearAction {...{row,action,terms,refresh,openTerm:id => {if (!dirty.current || window.confirm('Discard unsaved changes?')) openTerm(id)},data:report}}/>}
    {kind === 'history' && <History data={report} apply={apply} busy={busy}/>}
    {kind === 'curricula' && <SectionActions {...{rows:sections,action,terms,programs,teachers,shifts,signedCopy,setSignedCopy}}/>}
    {action === 'assign' && <TeacherSubjects key={term} {...{report,row,teachers,changes}} change={changeSubject}/>}
    {resource && action !== 'assign' && <ResourceSchedule {...{report,action,kind,row,resources:kind === 'teachers' ? teachers : rooms,
      shifts,apply,busy,termName:terms.find(t => String(t.id) === term)?.display}}/>}
    {['usage','hours'].includes(action) && <Usage {...{kind, action, data:report}}/>}
    {action === 'duplicate' && <div className="action-grid">
      <label>New subject code<input required name="code"/></label>
      <label>Title<input required name="title" defaultValue={row.title}/></label>
      <p>{row.lec_units} LEC · {row.lab_units} LAB units</p>
    </div>}
    {['activate','deactivate','export'].includes(action) && <p>{labels[action]} for {rows.length} selected {kind} records?</p>}
  </>
  return <dialog ref={dialog} className={'director-dialog director-main '+(action === 'print' ? 'printing' : '')}
    aria-labelledby="action-title" onCancel={e => {e.preventDefault();dismiss()}}>
    <header><h2 id="action-title">{labels[action]}</h2>
      <button type="button" disabled={busy} onClick={dismiss}>{save && !savedWithoutRefresh ? 'Cancel' : 'Close'}</button></header>
    {!!rows.length && <p className="action-caption">{rows.map(r => kind === 'teachers' ? teacherLabel(r,teachers) : nameOf(r)).join(' · ')}</p>}
    {resource && <label>School year and term<select disabled={busy} value={term} onChange={e => {
      if (dirty.current && !window.confirm('Discard unsaved changes?')) return
      dirty.current = false
      setChanges({});setTerm(e.target.value);setReport(null);setError('');setSuccess('')
    }}>{terms.map(t => <option key={t.id} value={t.id}>{t.display}</option>)}</select></label>}
    {savedWithoutRefresh ? null : resource && !term ? <p>Create an academic term first.</p> : !ready ?
      !error && <p role="status">{restoring ? 'Restoring record…' : 'Loading records…'}</p> : save ?
        <form onSubmit={submit} onChange={() => {if (action !== 'assign') dirty.current=true}}>
          <fieldset disabled={busy} className="action-body">{content}</fieldset>
          {stale && <p role="alert">The schedule changed. Close this window and recheck before continuing.</p>}
          {!stale && action === 'publish' && blocked && <p className="attention-note">Only drafts with all nine checks complete can be published.</p>}
          {booked && <p className="attention-note">Remove or reset this draft’s meetings before deleting it.</p>}
          {action === 'hours' && blocked && <p className="attention-note">There are no editable draft assignments.</p>}
          <footer><button type="submit" disabled={busy || blocked}
            className={['delete','reset','unpublish','deactivate','archive'].includes(action) ? 'danger' : 'primary'}>
            {busy ? 'Working…' : action === 'availability' ? 'Mark unavailable' : ['assign','rename','edit','signatories'].includes(action) ? 'Save changes' : labels[action]}
          </button></footer>
        </form> : content}
    {resource && ready && ['schedule','print'].includes(action) &&
      <button type="button" onClick={() => window.print()}>Print / Save PDF</button>}
    {success && <p className="status-message success" role="status">{success}</p>}
    {error && <p role="alert">{error}</p>}
  </dialog>
}

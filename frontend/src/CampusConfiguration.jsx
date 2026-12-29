import { useCallback, useEffect, useRef, useState } from 'react'
import RecordEditor from './RecordEditor'
import { request } from './actionClient'

const names = {'departments/':'department','programs/':'program','semesters/':'academic term','break-periods/':'break period'}

export function Catalog({ title, path, rows, fields, describe, refresh, locked = [], extra, readOnly = () => false, fixed = {} }) {
  const [editor,setEditor] = useState(null)
  const [message,setMessage] = useState('')
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const checking = useRef(false)
  const name = names[path]
  const unavailable = fields.find(f => f.options && !f.options.length)
  function open(row, impact) {
    setMessage('')
    setError('')
    setEditor({row,remove:!!impact,blocked:impact?.blocked,impact:impact && describe(row)+' · '+impact.message,
      title:(impact ? 'Remove ' : row ? 'Edit ' : 'Add ')+name})
  }
  async function remove(row) {
    if (checking.current) return
    checking.current=true
    setBusy(true)
    setMessage('')
    try {
      const impact = await request('actions/removal/?resource='+path.slice(0,-1)+'&id='+row.id)
      open(row,impact)
    } catch (err) {setError(err.message)}
    finally {checking.current=false; setBusy(false)}
  }
  async function saved() {
    setEditor(null)
    setBusy(true)
    setMessage(editor.remove ? 'Removed.' : 'Saved.')
    try {await refresh()}
    catch {setError('Reload the page to refresh the records.')}
    finally {setBusy(false)}
  }
  return <section className="record-group">
    <div className="list-heading"><h2>{title}</h2>
      {!!fields.length && <button type="button" className="primary" disabled={busy || !!unavailable}
        onClick={() => open()}>Add {name}</button>}
    </div>
    {unavailable && <p className="button-note">Add an available {unavailable.label.toLowerCase()} first.</p>}
    {!fields.length && <p className="button-note">This school year is read-only.</p>}
    {busy && <p role="status">Checking records…</p>}
    {message && <p className="status-message success" role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    <div className="master-list">{rows.map(row => <article key={row.id}>
      <span>{describe(row)}</span>
      {extra?.(row)}
      {!readOnly(row) && <>
        <button type="button" disabled={busy} onClick={() => open(row)}>Edit</button>
        <button className="danger" type="button" disabled={busy} onClick={() => remove(row)}>Remove</button>
      </>}
    </article>)}</div>
    {editor && <RecordEditor {...editor} path={path} fixed={fixed} close={() => setEditor(null)} onSaved={saved}
      fields={fields.map(f => ({...f,locked:locked.includes(f.key)}))}/>}
  </section>
}

export default function CampusConfiguration({ schoolYears, classTypes, onRefresh, showAction, openTerm }) {
  const [rate,setRate] = useState(null)
  const [editing,setEditing] = useState(false)
  const [departments,setDepartments] = useState([])
  const [programs,setPrograms] = useState([])
  const [terms,setTerms] = useState([])
  const [breaks,setBreaks] = useState([])
  const [error,setError] = useState('')
  const [status,setStatus] = useState('')
  const readCatalogs = useCallback(async () => {
    const result = await Promise.all(['departments/','programs/','semesters/','break-periods/'].map(path => request(path)))
    setDepartments(result[0]);setPrograms(result[1]);setTerms(result[2]);setBreaks(result[3])
  }, [])
  const refresh = async () => {await readCatalogs(); await onRefresh()}
  const load = useCallback(async () => {
    try {
      const [settings] = await Promise.all([request('scheduling-settings/'),readCatalogs()])
      setRate(settings)
      setError('')
    } catch (err) {setError(err.message)}
  },[readCatalogs])
  useEffect(() => {void Promise.resolve().then(load)},[load])
  if (error) return <section><p role="alert">{error}</p><button type="button" onClick={load}>Retry configuration</button></section>
  if (!rate) return <p role="status">Loading campus configuration…</p>
  return <>
    <div className="list-heading"><h2>Unit-to-hour conversion</h2>
      <button type="button" onClick={() => {setStatus('');setEditing(true)}}>Edit conversion</button>
    </div>
    <p>One LEC unit = {rate.lec_minutes_per_unit} minutes · One LAB unit = {rate.lab_minutes_per_unit} minutes</p>
    {editing && <RecordEditor title="Edit conversion" singleton path="scheduling-settings/" row={rate}
      impact="Changes apply to new subject assignments. Existing assignments keep their saved hours."
      fields={['lec','lab'].map(kind => ({key:kind+'_minutes_per_unit',label:kind.toUpperCase()+' minutes per unit',type:'number',min:30}))}
      close={() => setEditing(false)} onSaved={async saved => {
        setRate(saved)
        setEditing(false)
        setStatus('Conversion saved. Existing curriculum hours are unchanged.')
        try {await onRefresh()} catch {setError('Saved. Refresh the page to see updated hours.')}
      }}/>}
    {status && <p className="status-message success" role="status">{status}</p>}
    <Catalog extra={row => <button type="button" onClick={() => showAction('departments','usage',[row])}>View programs</button>} title="Departments"  path="departments/" rows={departments} refresh={refresh} describe={r=>r.department_code+' — '+r.department_name}
      fields={[{key:'department_code',label:'Department code'},{key:'department_name',label:'Department name'}]}/>
    <Catalog extra={row => <button type="button" onClick={() => showAction('programs','usage',[row])}>View curriculums</button>} title="Programs"  path="programs/" rows={programs} refresh={refresh} describe={r=>r.program_code+' — '+r.program_title+' · '+r.department_name}
      fields={[{key:'department',label:'Department',options:departments.map(r=>({id:r.id,label:r.department_name}))},{key:'program_code',label:'Program code'},{key:'program_title',label:'Program title'}]}/>
    <Catalog extra={row => <button type="button" onClick={() => openTerm(row.id)}>Open curriculums</button>}
      readOnly={row => schoolYears.some(y => y.id === row.school_year && (y.locked || y.archived))}
      title="Academic terms"  path="semesters/" rows={terms} refresh={refresh} locked={['school_year']} describe={r=>schoolYears.find(y=>y.id===r.school_year)?.name+' · '+r.sequence+' — '+r.label}
      fields={[{key:'school_year',label:'School year',options:schoolYears.filter(y => !y.locked && !y.archived).map(r=>({id:r.id,label:r.name}))},{key:'term',label:'Sequence',type:'number',min:1},{key:'name',label:'Term name'}]}/>
    <Catalog title="Break periods" path="break-periods/" rows={breaks} refresh={refresh} describe={r=>classTypes.find(t=>t.id===r.class_type)?.name+' · '+r.break_name+' '+r.start_time+'–'+r.end_time}
      fields={[{key:'class_type',label:'Class type',options:classTypes.map(r=>({id:r.id,label:r.name}))},{key:'break_name',label:'Break name'},{key:'start_time',label:'Start time',type:'time'},{key:'end_time',label:'End time',type:'time'}]}/>
  </>
}

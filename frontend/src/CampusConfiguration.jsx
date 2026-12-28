import { useCallback, useEffect, useState } from 'react'
import { RecordForm } from './DirectorWorkspace'

import { request } from './actionClient'

export function Catalog({ title, path, rows, fields, describe, refresh, locked = [], extra, readOnly = () => false, fixed = {}, markDirty }) {
  const empty = () => Object.fromEntries(fields.map(field => [field.key, field.default ?? '']))
  const [form, setForm] = useState(empty)
  const [editing, setEditing] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const reset = () => {setEditing(null); setForm(empty()); markDirty?.(false)}
  const save = async event => {
    event.preventDefault()
    setBusy(true);setMessage('')
    try {
      const data = Object.fromEntries(fields.filter(f => !editing || !locked.includes(f.key)).map(f => [f.key, form[f.key]]))
      if (!editing) Object.assign(data, fixed)
      await request(path + (editing ? editing + '/' : ''), editing ? 'PATCH' : 'POST', data)
      reset()
      await refresh()
      setMessage('Saved.')
    } catch (error) {setMessage(error.message)} finally {setBusy(false)}
  }
  const remove = async row => {
    if (!window.confirm('Remove ' + describe(row) + '?')) return
    setBusy(true);setMessage('')
    try {
      await request(path + row.id + '/', 'DELETE')
      if (editing === row.id) reset()
      await refresh()
      setMessage('Removed.')
    } catch(error) {setMessage(error.message)} finally {setBusy(false)}
  }
  return <section>
    <h2>{title}</h2>
    {!!fields.length && <RecordForm className="p2-form" onSubmit={save} onChange={() => markDirty?.(true)}>
      {fields.map(f => <label key={f.key}>{f.label}
        {f.options ? <select aria-label={f.label} required={f.required !== false} value={form[f.key]} disabled={busy || Boolean(editing && locked.includes(f.key))} onChange={e => setForm({...form,[f.key]:e.target.value})}>
          <option value="">Select</option>{f.options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select> : <input aria-label={f.label} required={f.required !== false} type={f.type || 'text'} min={f.min} step={f.type === 'number' ? 1 : undefined} value={form[f.key]} disabled={busy} onChange={e => setForm({...form,[f.key]:e.target.value})}/>}
      </label>)}
      <button type="submit" disabled={busy}>{editing ? 'Save changes' : 'Add'}</button>
      {editing && <button type="button" disabled={busy} onClick={reset}>Cancel</button>}
    </RecordForm>}
    {message && <p role="status">{message}</p>}
    <div className="master-list">{rows.map(row => <article key={row.id}>
      <span>{describe(row)}</span>
      {extra?.(row)}
      {!readOnly(row) && <>
      <button type="button" disabled={busy} onClick={() => {setEditing(row.id);setForm(Object.fromEntries(fields.map(f => [f.key, String(row[f.key] ?? '')])));setMessage('')}}>Edit</button>
      <button type="button" disabled={busy} onClick={() => remove(row)}>Remove</button></>}
    </article>)}</div>
  </section>
}

export default function CampusConfiguration({ schoolYears, classTypes, onRefresh, showAction, openTerm, markDirty }) {
  const [originalRate, setOriginalRate] = useState(null)
  const [rate, setRate] = useState(null)
  const [departments, setDepartments] = useState([])
  const [programs, setPrograms] = useState([])
  const [terms, setTerms] = useState([])
  const [breaks, setBreaks] = useState([])
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const readCatalogs = useCallback(async () => {
    const result = await Promise.all(['departments/','programs/','semesters/','break-periods/'].map(path => request(path)))
    setDepartments(result[0]);setPrograms(result[1]);setTerms(result[2]);setBreaks(result[3])
  }, [])
  const refresh = async () => { await readCatalogs(); await onRefresh() }
  const load = useCallback(async () => {
    try {
      const [settings] = await Promise.all([request('scheduling-settings/'), readCatalogs()])
      setRate(settings)
      setOriginalRate(settings)
      setError('')
    } catch(error) {setError(error.message)}
  }, [readCatalogs])
  useEffect(() => { void Promise.resolve().then(load) }, [load])
  const saveRate = async event => {
    event.preventDefault()
    setBusy(true);setStatus('')
    try {
      const saved = await request('scheduling-settings/', 'PATCH', {lec_minutes_per_unit: Number(rate.lec_minutes_per_unit), lab_minutes_per_unit: Number(rate.lab_minutes_per_unit)})
      setRate(saved)
      setOriginalRate(saved)
      markDirty(false)
      await onRefresh()
      setStatus('Saved. Existing curriculum subject hours are unchanged.')
    } catch(error) {setStatus(error.message)} finally {setBusy(false)}
  }
  if (error) return <section><p role="alert">{error}</p><button type="button" onClick={load}>Retry configuration</button></section>
  if (!rate) return <p role="status">Loading campus configuration…</p>
  return <>
    <h2>Unit-to-hour conversion</h2>
    <p>Set the contact time per unit in minutes. Changes apply to new subject assignments; existing assignments keep their saved hours.</p>
    <RecordForm className="p2-form" onSubmit={saveRate}>
      {['lec','lab'].map(kind => <label key={kind}>{kind.toUpperCase()} minutes per unit
        <input aria-label={kind.toUpperCase() + " minutes per unit"} type="number" min="30" step="1" required disabled={busy} value={rate[kind+'_minutes_per_unit']} onChange={e => setRate({...rate,[kind+'_minutes_per_unit']:e.target.value})}/>
        {Math.floor(Number(rate[kind+'_minutes_per_unit'])/60)}h {Number(rate[kind+'_minutes_per_unit'])%60}m
      </label>)}
      <button disabled={busy} type="submit">Save conversion</button>
      <button type="button" disabled={busy} onClick={() => {setRate(originalRate); setStatus(''); markDirty(false)}}>Cancel changes</button>
    </RecordForm>
    {status && <p role="status">{status}</p>}
    <Catalog markDirty={markDirty} extra={row => <button type="button" onClick={() => showAction('departments','usage',[row])}>View programs</button>} title="Departments"  path="departments/" rows={departments} refresh={refresh} describe={r=>r.department_code+' — '+r.department_name}
      fields={[{key:'department_code',label:'Department code'},{key:'department_name',label:'Department name'}]}/>
    <Catalog markDirty={markDirty} extra={row => <button type="button" onClick={() => showAction('programs','usage',[row])}>View curriculums</button>} title="Programs"  path="programs/" rows={programs} refresh={refresh} describe={r=>r.program_code+' — '+r.program_title+' · '+r.department_name}
      fields={[{key:'department',label:'Department',options:departments.map(r=>({id:r.id,label:r.department_name}))},{key:'program_code',label:'Program code'},{key:'program_title',label:'Program title'}]}/>
    <Catalog markDirty={markDirty} extra={row => <button type="button" onClick={() => openTerm(row.id)}>Open curriculums</button>}
      readOnly={row => schoolYears.some(y => y.id === row.school_year && (y.locked || y.archived))}
      title="Academic terms"  path="semesters/" rows={terms} refresh={refresh} locked={['school_year']} describe={r=>schoolYears.find(y=>y.id===r.school_year)?.name+' · '+r.sequence+' — '+r.label}
      fields={[{key:'school_year',label:'School year',options:schoolYears.filter(y => !y.locked && !y.archived).map(r=>({id:r.id,label:r.name}))},{key:'term',label:'Sequence',type:'number',min:1},{key:'name',label:'Term name'}]}/>
    <Catalog markDirty={markDirty} title="Break periods" path="break-periods/" rows={breaks} refresh={refresh} describe={r=>classTypes.find(t=>t.id===r.class_type)?.name+' · '+r.break_name+' '+r.start_time+'–'+r.end_time}
      fields={[{key:'class_type',label:'Class type',options:classTypes.map(r=>({id:r.id,label:r.name}))},{key:'break_name',label:'Break name'},{key:'start_time',label:'Start time',type:'time'},{key:'end_time',label:'End time',type:'time'}]}/>
  </>
}

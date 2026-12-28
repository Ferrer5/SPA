import { useEffect, useRef, useState } from 'react'
import { ActionMenu, BulkBar } from './ManagementActions'
import { request } from './actionClient'
import { directorData } from './managementResponses'
import { columns, subjectRows, subjectValues } from './subjectFields'
import SubjectImport from './SubjectImport'
import './SubjectCatalog.css'

const empty = {code:'', title:'', lab_units:0, lec_units:0}
const previewKeys = ['total_units','lab_code','lec_code','lec_hours','lab_hours']

function Summary({ subject, rates }) {
  const values = subjectValues(subject, rates)
  const total = rates && (subject.lab_units * rates.lab_minutes_per_unit + subject.lec_units * rates.lec_minutes_per_unit)
  return <dl className="subject-summary" aria-live="polite">
    {columns.filter(([key]) => previewKeys.includes(key)).map(([key,label]) =>
      <div key={key}><dt>{label}</dt><dd>{values[key]}</dd></div>)}
    <div><dt>Weekly hours</dt><dd>{rates ? Number((total / 60).toFixed(6)) : '—'}</dd></div>
  </dl>
}

function SubjectForm({ edit, rates, onSaved, onCancel, dirtyRef, notify }) {
  const [form,setForm] = useState(() => edit ? Object.fromEntries(Object.keys(empty).map(k=>[k,edit[k]])) : empty)
  const [busy,setBusy] = useState(false)
  const [problem,setProblem] = useState('')
  const change = event => {
    setForm({...form, [event.target.name]:event.target.value})
    dirtyRef.current = true
    setProblem('')
    notify('')
  }
  const reset = () => {
    setForm(empty)
    dirtyRef.current = false
    setProblem('')
    notify('')
  }
  const save = async event => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setProblem('')
    try {
      const saved = await request(edit ? 'subjects/'+edit.id+'/' : 'subjects/', edit ? 'PATCH' : 'POST',
        {...form, code:form.code.trim(), title:form.title.trim(), lab_units:Number(form.lab_units), lec_units:Number(form.lec_units)})
      reset()
      onSaved(saved)
    } catch (err) { setProblem(err.message) }
    finally { setBusy(false) }
  }
  return <form className="subject-panel" onSubmit={save} aria-busy={busy}>
    <h2>{edit ? 'Edit ' + edit.code : 'Add a subject'}</h2>
    <fieldset disabled={busy}>
      <div className="subject-fields">
        <label>Subject code<input name="code" required maxLength={50} placeholder="CC 111" value={form.code} onChange={change}/></label>
        <label>Descriptive title<input name="title" required maxLength={200} placeholder="Introduction to Computing" value={form.title} onChange={change}/></label>
        {['lab','lec'].map(c => <label key={c}>{c.toUpperCase()} units
          <input name={c+'_units'} required type="number" min="0" max="2147483647" step="1" value={form[c+'_units']} onChange={change}/>
        </label>)}
      </div>
      <Summary subject={form} rates={rates}/>
      {form.code && Number(form.lab_units) === 0 && Number(form.lec_units) === 0 &&
        <p role="status">Both units are zero. This subject has no schedulable hours.</p>}
      {problem && <p role="alert" className="status-message">{problem}</p>}
      <div className="subject-controls">
        <button className="primary" type="submit">{busy ? 'Saving…' : edit ? 'Save changes' : 'Save subject'}</button>
        {!edit && <button type="button" onClick={reset}>Clear</button>}
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </fieldset>
  </form>
}

export default function SubjectCatalog({ subjects, setSubjects, navigate, selected, setSelected, check, showAction,
  feedback, getCsrfToken, dirtyRef, notify }) {
  const [panel,setPanel] = useState('add')
  const [current,setCurrent] = useState(null)
  const [search,setSearch] = useState('')
  const [status,setStatus] = useState('all')
  const [type,setType] = useState('all')
  const [sort,setSort] = useState({key:'code',direction:1})
  const [page,setPage] = useState(1)
  const [size,setSize] = useState(10)
  const [rates,setRates] = useState(null)
  const [attempt,setAttempt] = useState(0)
  const [failed,setFailed] = useState(false)
  const [exporting,setExporting] = useState(false)
  const top = useRef(null)
  const viewport = useRef(null)
  useEffect(() => {
    const controller = new AbortController()
    directorData('scheduling-settings',controller.signal).then(data => {
      if (!controller.signal.aborted) { setRates(data); setFailed(false) }
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  },[attempt])

  const filtered = subjectRows(subjects, rates, search, status, type, sort)
  const pages = Math.max(1, Math.ceil(filtered.length / size))
  const pageNumber = Math.min(pages,page)
  const offset = (pageNumber - 1) * size
  const visible = filtered.slice(offset,offset + size)
  function go(n) {
    setPage(n)
    viewport.current?.scrollTo(0,0)
  }
  function filter(setter, value) {
    setter(value)
    setSelected([])
    go(1)
  }
  function open(next, row = null) {
    if (next === 'edit' && panel === 'edit' && current?.id === row?.id) {
      top.current?.scrollIntoView({block:'start'})
      return
    }
    if (dirtyRef.current && !window.confirm('Discard unsaved subject changes?')) return
    dirtyRef.current = false
    setCurrent(row)
    setPanel(next)
    notify('')
    if (next) top.current?.scrollIntoView({block:'start'})
  }
  function action(kind, key, rows) {
    if (key === 'edit' || key === 'details') open(key, rows[0])
    else showAction(kind,key,rows)
  }
  function showSaved(saved) {
    const editing = panel === 'edit'
    const updated = editing ? subjects.map(s => s.id === saved.id ? saved : s) : [...subjects,saved]
    setSubjects(updated)
    setSearch(''); setType('all'); setStatus('all'); setSelected([])
    const index = subjectRows(updated,rates,'','all','all',sort).findIndex(s => s.id === saved.id)
    go(1 + Math.floor(index / size))
    if (editing) open('')
    notify(saved.code + (editing ? ' updated.' : ' added.'),true)
  }
  async function imported(count) {
    dirtyRef.current = false
    setPanel('')
    setSearch(''); setType('all'); setStatus('all'); setSelected([])
    go(1)
    try {
      setSubjects(await directorData('subjects'))
      setAttempt(n => n+1)
      notify('Imported ' + count + (count === 1 ? ' subject.' : ' subjects.'),true)
    } catch { notify('Import saved. Reload the page to refresh the list.') }
  }
  async function exportAll() {
    setExporting(true)
    try {
      await request('actions/subjects/', 'POST', {action:'export', ids:subjects.map(s => s.id)})
      notify('Exported ' + subjects.length + ' subjects to Excel.',true)
    } catch (err) { notify(err.message) }
    finally { setExporting(false) }
  }
  return <section className="director-main catalog" ref={top}>
    <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => navigate('director')}>Director</button> / Subjects</nav>
    <div className="catalog-heading">
      <h1 tabIndex={-1}>Subjects</h1>
      <div className="subject-controls">
        <button type="button" aria-expanded={panel === 'add'} onClick={() => open(panel === 'add' ? '' : 'add')}>Add subject</button>
        <button type="button" aria-expanded={panel === 'import'} onClick={() => open(panel === 'import' ? '' : 'import')}>Import subjects</button>
        <button type="button" disabled={exporting || !subjects.length} onClick={exportAll}>{exporting ? 'Exporting…' : 'Export all to Excel'}</button>
      </div>
    </div>
    <div className="catalog-info">
      {rates && <span>Minutes per unit <strong>LAB {rates.lab_minutes_per_unit} · LEC {rates.lec_minutes_per_unit}</strong></span>}
      <a href="/api/management/import/subjectcodes/template/" download>Download standard XLSX template</a>
    </div>
    {failed && <p role="alert">Unable to load conversion rates. <button type="button" onClick={() => setAttempt(n => n+1)}>Retry</button></p>}
    {(panel === 'add' || panel === 'edit') && <SubjectForm key={current?.id || 'new'} edit={current}
      {...{rates, dirtyRef, notify}} onSaved={showSaved} onCancel={() => open('')}/>}
    {panel === 'import' && <SubjectImport {...{dirtyRef,getCsrfToken}} onImported={imported} onCancel={() => open('')}/>}
    {panel === 'details' && <div className="subject-panel">
      <h2>{current.code} · {current.title}</h2>
      <p>{current.lab_units} LAB units · {current.lec_units} LEC units · {current.is_active ? 'Active' : 'Inactive'}</p>
      <Summary subject={current} rates={rates}/>
      <div className="subject-controls">
        <button type="button" onClick={() => open('edit',current)}>Edit subject</button>
        <button type="button" onClick={() => open('')}>Close</button>
      </div>
    </div>}
    {feedback}
    <h2>Subjects on file <span className="catalog-count">{subjects.length}</span></h2>
    <div className="subject-filters">
      <label>Search subjects<input type="search" placeholder="Subject code or title" value={search} onChange={e=>filter(setSearch,e.target.value)}/></label>
      <label>Component<select aria-label="Component" value={type} onChange={e=>filter(setType,e.target.value)}>
        <option value="all">All types</option><option value="combined">LEC and LAB</option>
        <option value="lec">LEC only</option><option value="lab">LAB only</option><option value="none">No units</option>
      </select></label>
      <label>Status<select aria-label="Status" value={status} onChange={e=>filter(setStatus,e.target.value)}>
        <option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
      </select></label>
    </div>
    <BulkBar rows={filtered} kind="subjects" {...{selected,setSelected,show:action}}/>
    {!filtered.length ? <p>{subjects.length ? 'No subjects match your filters.' : 'Add a subject or import a workbook above.'}</p> :
      <div className="subject-scroll" role="region" aria-label="Subjects on file" tabIndex={0} ref={viewport}>
        <table className="subject-table">
          <thead><tr>{columns.map(([key,label]) => <th key={key} scope="col"
            aria-sort={sort.key === key ? (sort.direction === 1 ? 'ascending' : 'descending') : 'none'}>
            <button type="button" onClick={() => {
              setSort({key,direction:sort.key === key ? -sort.direction : 1}); go(1)
            }}>{label}{sort.key === key && <span aria-hidden="true">{sort.direction === 1 ? ' ↑' : ' ↓'}</span>}</button>
          </th>)}<th scope="col">Actions</th></tr></thead>
          <tbody>{visible.map(subject => <tr key={subject.id} className={selected.includes(subject.id) ? 'marked' : ''}>
            <th scope="row"><div>{check(subject)}<button type="button" onClick={()=>open('details',subject)}>{subject.code}</button></div>
              {!subject.is_active && <small>Inactive</small>}</th>
            {columns.slice(1).map(([key]) => <td key={key}>{subject[key]}</td>)}
            <td><ActionMenu kind="subjects" row={subject} show={action}/></td>
          </tr>)}</tbody>
        </table>
      </div>}
    {!!filtered.length && <div className="catalog-pager">
      <span role="status">{offset+1}–{offset+visible.length} of {filtered.length} subjects</span>
      <label>Rows<select aria-label="Rows per page" value={size} onChange={e => { setSize(Number(e.target.value));go(1) }}>
        {[10,25,50,100].map(n=><option key={n}>{n}</option>)}
      </select></label>
      <button type="button" disabled={pageNumber === 1} onClick={() => go(pageNumber-1)}>Previous</button>
      <span>{pageNumber} / {pages}</span>
      <button type="button" disabled={pageNumber === pages} onClick={() => go(pageNumber+1)}>Next</button>
    </div>}
  </section>
}

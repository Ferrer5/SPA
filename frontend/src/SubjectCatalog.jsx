import { useEffect, useRef, useState } from 'react'
import { ActionMenu, BulkBar } from './ManagementActions'
import { request } from './actionClient'
import { directorData } from './managementResponses'
import { duration } from './curriculumFlow'
import { catalogColumns as columns, subjectRows, subjectType, subjectValues } from './subjectFields'
import RecordConflict from './RecordConflict'
import SubjectDialog from './SubjectDialog'
import { PageHeading } from './WorkspaceControls'
import SubjectImport from './SubjectImport'
import './SubjectCatalog.css'

const empty = {code:'', title:'', lab_units:0, lec_units:0}
function Summary({ subject, rates, splitUnits }) {
  const {total_units, weekly_minutes} = subjectValues(subject, rates)
  return <dl className="subject-summary" aria-live="polite">
    {!splitUnits && <div><dt>Total units</dt><dd>{total_units}</dd></div>}
    <div><dt>{splitUnits ? 'Hours' : 'Weekly hours'}</dt><dd>{weekly_minutes == null ? '—' : duration(weekly_minutes)}</dd></div>
  </dl>
}

export function SubjectForm({ edit, rates, onSaved, onCancel, dirtyRef, notify, splitUnits = false }) {
  const [previous,setPrevious] = useState(edit)
  const [conflict,setConflict] = useState(null)
  const initial = previous ? Object.fromEntries(Object.keys(empty).map(k=>[k,previous[k]])) : empty
  const [form,setForm] = useState(initial)
  const initialType = previous && subjectType(previous) !== 'none' ? subjectType(previous) : 'combined'
  const [type,setType] = useState(initialType)
  const components = splitUnits ? ['lab','lec'] : ['lec','lab']
  const units = kind => type === 'combined' || type === kind ? Number(form[kind+'_units']) : 0
  const values = {...form, lec_units:units('lec'), lab_units:units('lab')}
  const valid = subjectType(values) === type && [values.lec_units,values.lab_units]
    .every(n => Number.isInteger(n) && n >= 0 && n <= 2147483647)
  const changed = values => Object.keys(initial).some(key => String(initial[key]) !== String(values[key]))
  const [busy,setBusy] = useState(false)
  const writing = useRef(false)
  const [problem,setProblem] = useState('')
  const change = event => {
    const {name,value} = event.target
    const next = name === 'type' ? form : {...form,[name]:value}
    const mode = name === 'type' ? value : type
    setType(mode)
    setForm(next)
    dirtyRef.current = changed(next) || mode !== initialType
    setProblem('')
    notify('')
  }
  const reset = () => {
    setForm(empty)
    setType(initialType)
    dirtyRef.current = false
    setProblem('')
    notify('')
  }
  function cancel() {
    if (busy || (dirtyRef.current && !window.confirm('Discard unsaved subject changes?'))) return
    dirtyRef.current = false
    onCancel()
  }
  function review(current) {
    const next = {...values}
    for (const key of Object.keys(empty)) {
      if (values[key] === previous[key]) next[key] = current[key]
    }
    if (subjectType(next) !== 'none') setType(subjectType(next))
    setPrevious(current)
    setForm(next)
    setConflict(null)
    setProblem('')
  }
  const save = async event => {
    event.preventDefault()
    if (writing.current || conflict || !valid) return
    if (!form.code.trim() || !form.title.trim()) {
      setProblem('Enter a subject code and descriptive title.')
      return
    }
    writing.current=true
    setBusy(true)
    setProblem('')
    try {
      const saved = await request(edit ? 'subjects/'+edit.id+'/' : 'subjects/', edit ? 'PATCH' : 'POST',
        {...values, code:form.code.trim(), title:form.title.trim(), previous})
      dirtyRef.current = false
      onSaved(saved)
    } catch (err) {
      if (err.body?.current) setConflict(err.body)
      else setProblem(err.message)
    }
    finally { writing.current=false; setBusy(false) }
  }
  return <SubjectDialog title={edit ? 'Edit ' + edit.code : 'Add a subject'} onCancel={cancel} locked={busy}>
    <form className="subject-dialog-body" id="subject-record" onSubmit={save}>
      <fieldset disabled={busy}>
        <div className="subject-fields">
          <label>Subject code<input data-initial-focus="" name="code" required maxLength={50} placeholder="CC 111" value={form.code} onChange={change}/></label>
          <label>Descriptive title<input name="title" required maxLength={200} placeholder="Introduction to Computing" value={form.title} onChange={change}/></label>
          <label>Subject type<select aria-label="Subject type" name="type" value={type} onChange={change}>
            <option value="lec">Lecture</option><option value="lab">Laboratory</option>
            <option value="combined">Combined (Lecture and Laboratory)</option>
          </select></label>
          {(type === 'combined' ? components : [type]).map(c => <label key={c}>
            {splitUnits || type === 'combined' ? c.toUpperCase()+' units' : 'Units'}
            <input name={c+'_units'} required type="number" min="1" max="2147483647" step="1" value={form[c+'_units'] || ''} onChange={change}/>
          </label>)}
        </div>
        <Summary subject={values} rates={rates} splitUnits={splitUnits}/>
        {!valid && <p className="button-note">{type === 'combined' ? 'Enter both unit counts or choose Lecture or Laboratory.' : 'Enter a positive number of units.'}</p>}
        {edit && !changed(values) && <p className="button-note">Change a field to enable Save.</p>}
        <RecordConflict {...{conflict,previous,review}}/>
        {problem && <p role="alert" className="status-message">{problem}</p>}
      </fieldset>
    </form>
    <footer className="subject-controls">
      {!edit && <button className="quiet" type="button" title="Enter subject details to clear them." disabled={busy || (!changed(form) && type === initialType)} onClick={reset}>Clear</button>}
      <button type="button" onClick={cancel} disabled={busy}>Cancel</button>
      <button className="primary" type="submit" form="subject-record" disabled={busy || !!conflict || !valid || Boolean(edit && !changed(values))}>
        {busy ? 'Saving…' : edit ? 'Save changes' : 'Save subject'}
      </button>
    </footer>
  </SubjectDialog>
}

export default function SubjectCatalog({ subjects, setSubjects, navigate, selected, setSelected, check, showAction,
  feedback, getCsrfToken, dirtyRef, notify }) {
  const [panel,setPanel] = useState('')
  const [current,setCurrent] = useState(null)
  const [search,setSearch] = useState('')
  const [filtersOpen,setFiltersOpen] = useState(false)
  const [status,setStatus] = useState('all')
  const [type,setType] = useState('all')
  const filterCount = Number(type !== 'all') + Number(status !== 'all')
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
  function turnPage(n) {
    go(n)
    viewport.current?.scrollIntoView({block:'start'})
    viewport.current?.focus({preventScroll:true})
  }
  function filter(setter, value) {
    setter(value)
    setSelected([])
    go(1)
  }
  function open(next, row = null) {
    setCurrent(row)
    setPanel(next)
    notify('')
  }
  function close() {
    setCurrent(null)
    setPanel('')
  }
  function showResult(message, success = true) {
    notify(message, success)
    top.current?.scrollIntoView({block:'start'})
  }
  function action(kind, key, rows) {
    if (key === 'edit' || key === 'details') open(key, rows[0])
    else showAction(kind,key,rows)
  }
  function showSaved(saved) {
    const editing = panel === 'edit'
    const updated = editing ? subjects.map(s => s.id === saved.id ? saved : s) : [...subjects,saved]
    setSubjects(updated)
    setSelected([])
    const index = subjectRows(updated,rates,search,status,type,sort).findIndex(s => s.id === saved.id)
    if (index < 0) {
      setSearch(''); setType('all'); setStatus('all')
      const unfiltered = subjectRows(updated,rates,'','all','all',sort)
      go(1 + Math.floor(unfiltered.findIndex(s => s.id === saved.id) / size))
    } else go(1 + Math.floor(index / size))
    close()
    showResult(saved.code + (editing ? ' updated.' : ' added.'))
  }
  async function imported(count) {
    try {
      const records = await directorData('subjects')
      setSubjects(records)
      setAttempt(n => n+1)
      setSearch(''); setType('all'); setStatus('all'); setSelected([])
      go(1)
      showResult('Imported ' + count + (count === 1 ? ' subject.' : ' subjects.'))
    } catch { showResult('Import saved. Reload the page to refresh the list.',false) }
    finally {
      dirtyRef.current = false
      close()
    }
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
    <PageHeading title="Subjects" count={subjects.length} navigate={navigate}>
      <div className="subject-controls">
        <button type="button" className="primary" aria-haspopup="dialog" onClick={() => open('add')}>
          <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M10 3v14M3 10h14"/></svg>Add subject
        </button>
        <button type="button" aria-haspopup="dialog" onClick={() => open('import')}>
          <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M10 13V2m-5 5 5-5 5 5M3 13v4h14v-4"/></svg>Import subjects
        </button>
        {!!subjects.length && <button className="catalog-export" type="button" disabled={exporting}
          onClick={exportAll}>{exporting ? 'Exporting…' : 'Export all to Excel'}</button>}
      </div>
    </PageHeading>
    <div className="catalog-info">
      {rates && <span>Minutes per unit <strong>LAB {rates.lab_minutes_per_unit} · LEC {rates.lec_minutes_per_unit}</strong></span>}
    </div>
    {failed && <p role="alert">Unable to load conversion rates. <button type="button" onClick={() => setAttempt(n => n+1)}>Retry</button></p>}
    {(panel === 'add' || panel === 'edit') && <SubjectForm splitUnits key={current?.id || 'new'} edit={current}
      {...{rates, dirtyRef, notify}} onSaved={showSaved} onCancel={close}/>}
    {panel === 'import' && <SubjectImport {...{dirtyRef,getCsrfToken}} onImported={imported} onCancel={close}/>}
    {panel === 'details' && <SubjectDialog title={current.code} onCancel={close}>
      <div className="subject-dialog-body">
        <h3>{current.title}</h3>
        <p>{current.lab_units} LAB units · {current.lec_units} LEC units · {current.is_active ? 'Active' : 'Inactive'}</p>
        <Summary subject={current} rates={rates} splitUnits/>
      </div>
      <footer className="subject-controls">
        <button type="button" onClick={close}>Close</button>
        <button type="button" className="primary" onClick={() => open('edit',current)}>Edit subject</button>
      </footer>
    </SubjectDialog>}
    {feedback}
    {!!subjects.length && <div className="subject-filters">
      <label>Search subjects<input type="search" placeholder="Subject code or title" value={search} onChange={e=>filter(setSearch,e.target.value)}/></label>
      <button type="button" className="filter-toggle" aria-expanded={filtersOpen}
        onClick={() => setFiltersOpen(!filtersOpen)}>
        Filter &amp; sort{filterCount ? ' ('+filterCount+')' : ''}<span aria-hidden="true">{filtersOpen ? ' ▴' : ' ▾'}</span>
      </button>
      <label>Component<select aria-label="Component" value={type} onChange={e=>filter(setType,e.target.value)}>
        <option value="all">All types</option><option value="combined">LEC and LAB</option>
        <option value="lec">LEC only</option><option value="lab">LAB only</option><option value="none">No units</option>
      </select></label>
      <label>Status<select aria-label="Status" value={status} onChange={e=>filter(setStatus,e.target.value)}>
        <option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
      </select></label>
      <label className="compact-sort">Sort by
        <select aria-label="Sort by" value={sort.key + ':' + sort.direction} onChange={event => {
          const [key, direction] = event.target.value.split(':')
          setSort({key, direction:Number(direction)})
          go(1)
        }}>
          {columns.flatMap(([key,label]) => [1,-1].map(direction =>
            <option key={key+direction} value={key+':'+direction}>{label} {direction === 1 ? '↑' : '↓'}</option>))}
        </select>
      </label>
    </div>}
    <BulkBar rows={filtered} kind="subjects" {...{selected,setSelected,show:action}}/>
    {!filtered.length ? <p className="empty-records">{subjects.length ? 'No subjects match your filters.' : 'Use Add subject or Import subjects to get started.'}</p> :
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
            {columns.slice(1).map(([key,label]) => <td key={key} data-label={label}>{key === 'weekly_minutes' ? (subject[key] == null ? '—' : duration(subject[key])) : subject[key]}</td>)}
            <td><ActionMenu kind="subjects" row={subject} show={action}/></td>
          </tr>)}</tbody>
        </table>
      </div>}
    {!!filtered.length && <div className="catalog-pager">
      <span role="status">{offset+1}–{offset+visible.length} of {filtered.length} subjects</span>
      <label>Rows<select aria-label="Rows per page" value={size} onChange={e => { setSize(Number(e.target.value));go(1) }}>
        {[10,25,50,100].map(n=><option key={n}>{n}</option>)}
      </select></label>
      <button type="button" disabled={pageNumber === 1} onClick={() => turnPage(pageNumber-1)}>Previous</button>
      <span>{pageNumber} / {pages}</span>
      <button type="button" disabled={pageNumber === pages} onClick={() => turnPage(pageNumber+1)}>Next</button>
    </div>}
  </section>
}

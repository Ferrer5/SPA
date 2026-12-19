import { Fragment, useEffect, useState } from 'react'

function usePublicData(path) {
  const [result, setResult] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/public/' + path, { signal: controller.signal, cache: 'no-store' })
      .then(response => {
        if (!response.ok) throw new Error('This schedule is unavailable. Refresh the page to see current schedules.')
        return response.json()
      })
      .then(data => setResult({ path, data }))
      .catch(error => {
        if (!controller.signal.aborted) setResult({ path, error: error.message })
      })
    return () => controller.abort()
  }, [path])
  return result?.path === path ? result : {}
}

function ScheduleDetails({ path }) {
  const { data, error } = usePublicData(path)
  if (!data) return <p role="status">{error || 'Loading schedule...'}</p>
  return (
    <div className="public-detail">
      {data.class_type_name && <p>{data.student_count} students | {data.class_type_name} | {data.school_year} Term {data.term}</p>}
      {data.meetings.map(m => (
        <p key={m.id}>
          {m.day} {m.start_time.slice(0, 5)}-{m.end_time.slice(0, 5)} | {m.component}
          {m.arrangement ? <> | {m.arrangement} | {m.assignments.map(a => `${a.section} · ${a.code} · ${a.room}`).join(' / ')}</>
            : m.code && <> | {m.code} | {m.section} | {m.room_name}</>}
        </p>
      ))}
      {data.workload_minutes != null && <p>Scheduled teaching time · {Math.floor(data.workload_minutes / 60)}h {data.workload_minutes % 60}m</p>}
    </div>
  )
}

function FolderIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
}
function PrinterIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M7 14h10v7H7z" /></svg>
}
function SearchIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="#4d6178" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
}

function ScheduleList({ semester, kind, search }) {
  const [selected, setSelected] = useState(null)
  const query = '?semester=' + semester
  const { data, error } = usePublicData(kind + '/' + query)
  const teachers = kind === 'teachers'
  const needle = search.trim().toLowerCase()
  const rows = (data || []).map(row => ({
    id: row.id,
    name: teachers ? [row.first_name, row.middle_initial, row.last_name].filter(Boolean).join(' ') : row.name,
    major: row.major || '',
    shift: row.class_type_name || '',
  })).filter(row => (row.name + ' ' + row.major).toLowerCase().includes(needle))
  if (error) return <p className="public-message is-error" role="status">Unable to load schedules. Please refresh and try again.</p>
  if (!data) return <p className="public-message" role="status">Loading schedules...</p>
  if (!rows.length) return <p className="public-message">No matching published schedules.</p>
  const span = teachers ? 2 : 3
  return (
    <table className="public-table">
      <caption className="visually-hidden">{teachers ? 'Published teacher schedules' : 'Published curriculum schedules'}</caption>
      <thead>
        <tr>
          <th scope="col">{teachers ? 'Teacher' : 'Curriculum'}</th>
          {!teachers && <th scope="col">Shift</th>}
          <th scope="col"><span className="visually-hidden">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        {rows.map(row => {
          const base = kind + '/' + row.id + '/'
          const expanded = selected === row.id
          const shiftKey = row.shift.trim().toLowerCase()
          const shiftClass = shiftKey === 'day' ? ' shift-day' : shiftKey === 'night' ? ' shift-night' : ''
          return (
            <Fragment key={row.id}>
              <tr className="public-card">
                <td>
                  <div className="public-name">
                    <FolderIcon />
                    <span><strong>{row.name}</strong>{row.major && <small>{row.major}</small>}</span>
                  </div>
                </td>
                {!teachers && <td className="public-shift"><span className={'shift-badge' + shiftClass}>{row.shift || 'Not set'}</span></td>}
                <td className="public-actions">
                  <button type="button" aria-expanded={expanded} aria-label={(expanded ? 'Hide ' : 'View ') + row.name}
                    onClick={() => setSelected(expanded ? null : row.id)}>{expanded ? 'Hide' : 'View'}</button>
                  <a href={'/api/public/' + base + 'print/' + query} target="_blank" rel="noreferrer"><PrinterIcon />Print / Save PDF</a>
                </td>
              </tr>
              {expanded && (
                <tr className="public-detail-row">
                  <td colSpan={span}><ScheduleDetails path={base + (teachers ? 'schedule/' : '') + query} /></td>
                </tr>
              )}
            </Fragment>
          )
        })}
      </tbody>
    </table>
  )
}

export default function PublishedSchedules() {
  const { data: terms, error } = usePublicData('semesters/')
  const [choice, setChoice] = useState('')
  const [kind, setKind] = useState('curricula')
  const [search, setSearch] = useState('')
  const semester = terms?.find(term => String(term.id) === choice)?.id ?? terms?.[0]?.id
  const teachers = kind === 'teachers'
  const chooseKind = next => {
    if (next === kind) return
    setKind(next)
    setSearch('')
  }
  return (
    <section className="public-shell">
      <div className="public-top">
        <div>
          <h1>Published Schedules</h1>
          <p>Choose a semester, then open or print a schedule.</p>
        </div>
        {semester != null && !error && (
          <label className="term-picker public-term">
            <span className="visually-hidden">School year and semester</span>
            <select value={semester} onChange={event => setChoice(event.target.value)}>
              {terms.map(term => <option key={term.id} value={term.id}>{term.label}</option>)}
            </select>
          </label>
        )}
      </div>
      {error && <p className="public-message is-error" role="status">Unable to load semesters. Please refresh and try again.</p>}
      {!terms && !error && <p className="public-message" role="status">Loading semesters...</p>}
      {terms?.length === 0 && <p className="public-message">No published schedules yet.</p>}
      {semester != null && !error && (
        <div className="public-panel">
          <div className="public-toolbar">
            <div className="segmented" role="group" aria-label="Schedule type">
              <button type="button" aria-pressed={!teachers} onClick={() => chooseKind('curricula')}>Curriculum</button>
              <button type="button" aria-pressed={teachers} onClick={() => chooseKind('teachers')}>Teachers</button>
            </div>
            <label className="public-search">
              <SearchIcon />
              <input type="search" aria-label={teachers ? 'Search teacher' : 'Search curriculum'}
                placeholder={teachers ? 'Search teacher' : 'Search curriculum'}
                value={search} onChange={event => setSearch(event.target.value)} />
            </label>
          </div>
          <ScheduleList key={`${kind}:${semester}`} semester={semester} kind={kind} search={search} />
        </div>
      )}
    </section>
  )
}

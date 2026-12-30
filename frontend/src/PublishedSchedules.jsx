import { Fragment, useEffect, useRef, useState } from 'react'
import calendar from './assets/schedule-calendar.svg'
import ScheduleWeek from './ScheduleWeek'
import { ListSkeleton, WeekSkeleton } from './ScheduleSkeleton'

function usePublicData(path) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/public/' + path, { signal: controller.signal, cache: 'no-store' })
      .then(response => {
        if (!response.ok) throw new Error()
        return response.json()
      })
      .then(data => {
        if (!controller.signal.aborted) setResult({ path, data })
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ path, error: true })
      })
    return () => controller.abort()
  }, [path, attempt])
  const retry = () => {
    setResult(null)
    setAttempt(value => value + 1)
  }
  return { ...(result?.path === path ? result : {}), retry }
}

function LoadError({ children, retry }) {
  return (
    <div className="public-message is-error">
      <span role="alert">{children}</span>
      <button type="button" className="public-retry" onClick={retry}>Try again</button>
    </div>
  )
}

function ScheduleDetails({ path }) {
  const { data, error, retry } = usePublicData(path)
  if (error) return <LoadError retry={retry}>This schedule is unavailable. It may have been withdrawn.</LoadError>
  if (!data) return <WeekSkeleton />
  return <ScheduleWeek data={data} />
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

function ScheduleList({ semester, kind, search, clearSearch }) {
  const [selected, setSelected] = useState(null)
  const query = '?semester=' + semester
  const { data, error, retry } = usePublicData(kind + '/' + query)
  const teachers = kind === 'teachers'
  const needle = search.trim().toLowerCase()
  const rows = (data || []).map(row => ({
    id: row.id,
    name: teachers ? [row.first_name, row.middle_initial, row.last_name].filter(Boolean).join(' ') : row.name,
    program: [row.program_code, row.program_title].filter(Boolean).join(' — '),
    major: row.major || '',
    shift: row.class_type_name || '',
  })).filter(row => (row.name + ' ' + row.program + ' ' + row.major).toLowerCase().includes(needle))
  if (error) return <LoadError retry={retry}>Unable to load schedules.</LoadError>
  if (!data) return <ListSkeleton teachers={teachers} />
  if (!data.length) return <p className="public-message" role="status">No {teachers ? 'teacher' : 'curriculum'} schedules are published for this semester.</p>
  if (!rows.length) return (
    <div className="public-message no-results">
      <span role="status">No matching published schedules.</span>
      <button type="button" className="public-retry" onClick={clearSearch}>Clear search</button>
    </div>
  )
  const span = teachers ? 2 : 3
  return (
    <table className="public-table">
      <caption className="visually-hidden">{teachers ? 'Published teacher schedules' : 'Published curriculum schedules'}</caption>
      <thead>
        <tr>
          <th scope="col">
            {teachers ? 'Teacher' : 'Curriculum'}
            <span role="status" className="result-count">{needle && rows.length + ' of '}{data.length} {data.length === 1 ? 'schedule' : 'schedules'}</span>
          </th>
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
              <tr className={expanded ? 'public-card is-open' : 'public-card'}>
                <td>
                  <div className="public-name">
                    <FolderIcon />
                    <span><strong>{row.name}</strong>{row.program && <small>{row.program}</small>}{row.major && <small>Major: {row.major}</small>}</span>
                  </div>
                </td>
                {!teachers && <td className="public-shift"><span className={'shift-badge' + shiftClass}>{row.shift || 'Not set'}</span></td>}
                <td className="public-actions">
                  <button type="button" aria-expanded={expanded} aria-label={(expanded ? 'Hide ' : 'View ') + row.name}
                    aria-controls={expanded ? 'schedule-' + row.id : undefined}
                    onClick={() => setSelected(expanded ? null : row.id)}>
                    {expanded ? 'Hide' : 'View'}
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m3 6 5 5 5-5" /></svg>
                  </button>
                  <a href={'/api/public/' + base + 'print/' + query} target="_blank" rel="noreferrer">
                    <PrinterIcon />Print / Save PDF<span className="visually-hidden"> for {row.name} (opens in a new tab)</span>
                  </a>
                </td>
              </tr>
              {expanded && (
                <tr className="public-detail-row">
                  <td colSpan={span} id={'schedule-' + row.id}><ScheduleDetails path={base + (teachers ? 'schedule/' : '') + query} /></td>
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
  const { data: terms, error, retry } = usePublicData('semesters/')
  const searchField = useRef(null)
  const [choice, setChoice] = useState('')
  const [kind, setKind] = useState('curricula')
  const [search, setSearch] = useState('')
  const semester = terms?.find(term => String(term.id) === choice)?.id ?? terms?.[0]?.id
  const loadingTerms = !terms && !error
  const teachers = kind === 'teachers'
  const clearSearch = () => {
    setSearch('')
    searchField.current.focus()
  }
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
          <p>{semester != null ? 'Choose a semester, then open or print a schedule.' : 'View and print class and teacher schedules.'}</p>
        </div>
        {loadingTerms && <div className="skeleton-term" aria-hidden="true" />}
        {semester != null && !error && (
          <label className="term-picker public-term">
            <span className="visually-hidden">School year and semester</span>
            <select value={semester} onChange={event => setChoice(event.target.value)}>
              {terms.map(term => <option key={term.id} value={term.id}>{term.label}</option>)}
            </select>
          </label>
        )}
      </div>
      {loadingTerms && <div className="public-panel"><ListSkeleton initial /></div>}
      {(error || terms?.length === 0) && (
        <div className="public-panel public-empty">
          <img src={calendar} alt="" width="280" height="156" />
          {error ? <LoadError retry={retry}>Unable to load semesters. Check your connection.</LoadError>
            : <>
              <h2>No published schedules yet</h2>
              <p>Class and teacher schedules will appear here once the Campus Director publishes them.</p>
              <button type="button" className="public-retry" onClick={retry}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 10a8.2 8.2 0 1 0-1.6 7M20 4v6h-6" />
                </svg>
                Check again
              </button>
            </>}
        </div>
      )}
      {semester != null && !error && (
        <div className="public-panel">
          <div className="public-toolbar">
            <div className="segmented" role="group" aria-label="Schedule type">
              <button type="button" aria-pressed={!teachers} onClick={() => chooseKind('curricula')}>Curriculum</button>
              <button type="button" aria-pressed={teachers} onClick={() => chooseKind('teachers')}>Teachers</button>
            </div>
            <label className="public-search">
              <SearchIcon />
              <input ref={searchField} type="search" aria-label={teachers ? 'Search teacher' : 'Search curriculum'}
                placeholder={teachers ? 'Search teacher' : 'Search name or program'}
                value={search} onChange={event => setSearch(event.target.value)} />
            </label>
          </div>
          <ScheduleList key={`${kind}:${semester}`} semester={semester} kind={kind} search={search} clearSearch={clearSearch} />
        </div>
      )}
    </section>
  )
}

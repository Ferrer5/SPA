import { useEffect, useState } from 'react'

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

function ScheduleList({ semester, kind }) {
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(null)
  const query = '?semester=' + semester
  const { data, error } = usePublicData(kind + '/' + query)
  const teachers = kind === 'teachers'
  const rows = (data || []).map(row => ({
    id: row.id,
    name: teachers ? [row.first_name, row.middle_initial, row.last_name].filter(Boolean).join(' ') : row.name,
    major: row.major || '',
  })).filter(row => (row.name + ' ' + row.major).toLowerCase().includes(search.trim().toLowerCase()))
  return (
    <div className="public-results">
      <div className="public-search">
        <input type="search" placeholder={teachers ? 'Search teacher' : 'Search curriculum'}
          value={search} onChange={event => { setSearch(event.target.value); setSelected(null) }} />
      </div>
      {!data && <p role="status">{error || 'Loading schedules...'}</p>}
      {data && !rows.length && <p>No matching published schedules.</p>}
      {rows.map(row => {
        const base = kind + '/' + row.id + '/'
        const expanded = selected === row.id
        return (
          <article className="public-card" key={row.id}>
            <button type="button" aria-expanded={expanded}
              onClick={() => setSelected(expanded ? null : row.id)}>{row.name}</button>
            <a href={'/api/public/' + base + 'print/' + query} target="_blank" rel="noreferrer">Print / Save PDF</a>
            {expanded && <ScheduleDetails path={base + (teachers ? 'schedule/' : '') + query} />}
          </article>
        )
      })}
    </div>
  )
}

export default function PublishedSchedules() {
  const { data: terms, error } = usePublicData('semesters/')
  const [choice, setChoice] = useState('')
  const [kind, setKind] = useState('curricula')
  const semester = choice || terms?.[0]?.id
  return (
    <section className="public-shell">
      <h1>Published Schedules</h1>
      {!terms && <p role="status">{error || 'Loading semesters...'}</p>}
      {terms?.length === 0 && <p>No published schedules yet.</p>}
      {semester && <>
        <label className="term-picker">School year and semester
          <select value={semester} onChange={event => setChoice(event.target.value)}>
            {terms.map(term => <option key={term.id} value={term.id}>{term.label}</option>)}
          </select>
        </label>
        <div className="schedule-folders">
          <button type="button" aria-pressed={kind === 'curricula'} onClick={() => setKind('curricula')}>Curriculum Schedules</button>
          <button type="button" aria-pressed={kind === 'teachers'} onClick={() => setKind('teachers')}>Teacher Schedules</button>
        </div>
        <ScheduleList key={kind + semester} semester={semester} kind={kind} />
      </>}
    </section>
  )
}

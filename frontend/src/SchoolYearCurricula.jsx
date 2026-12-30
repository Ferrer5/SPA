import { useEffect, useState } from 'react'
import { CheckIcon, FolderIcon, PlusIcon, SearchIcon, WarnIcon } from './icons'

function readiness(row) {
  const { subject_count: total, scheduled_subject_count: done, schedule_state: state } = row
  if (!Number.isInteger(total) || !Number.isInteger(done) || done < 0 || done > total) return null
  if (state === 'empty' && done === 0) return state
  if (state === 'partial' && total > 0 && done < total) return state
  if (state === 'complete' && done > 0) {
    // A zero-hour assignment contributes no scheduled meeting to the count.
    const items = row.curriculum_subjects
    if (!Array.isArray(items) || items.length !== total) return null
    const valid = items.every(item => item && [item.copied_lec_hours, item.copied_lab_hours]
      .every(hours => Number.isFinite(hours) && hours >= 0))
    if (valid && items.filter(item => item.copied_lec_hours || item.copied_lab_hours).length === done) return state
  }
  return null
}

const labels = { empty: 'No schedule yet', partial: 'Partly scheduled', complete: 'Schedule ready' }

function CurriculumCard({ row, state, type, onOpen }) {
  const ready = state === 'complete'
  const shift = type?.trim().toLowerCase()
  return (
    <button type="button" className={ready ? 'curriculum-card' : 'curriculum-card needs'}
      onClick={() => onOpen(row.id)}>
      <span className="curriculum-card-head">
        <span className="curriculum-folder-icon"><FolderIcon /></span>
        <span className="curriculum-card-info">
          <strong>{row.name}</strong>
          {row.major && <small>Major: {row.major}</small>}
          {row.program_title && <small>{row.program_title}</small>}
          {row.student_count != null && <small>{row.student_count} students</small>}
        </span>
        {type && <span className={'class-type-badge ' + (['day', 'night'].includes(shift) ? shift : '')}>{type}</span>}
      </span>
      <span className={ready ? 'schedule-state ready' : 'schedule-state warning'}>
        {ready ? <CheckIcon /> : <WarnIcon />}
        {labels[state] ?? 'Schedule status unavailable'}
      </span>
    </button>
  )
}

export default function SchoolYearCurricula({
  year, terms, semesterId, onBack, onSelect, onOpen, onExpired, onCreate,
  classTypes, search, onSearch, filter, onFilter, message,
}) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!semesterId) return
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      try {
        const response = await fetch(`/api/management/semesters/${semesterId}/curricula/`, { credentials: 'include', signal })
        if (signal.aborted) return
        if ([401, 403].includes(response.status)) return onExpired()
        const data = await response.json()
        if (signal.aborted) return
        if (!response.ok || !Array.isArray(data)) {
          setError(typeof data?.detail === 'string' ? data.detail : 'Could not load this semester.')
          return
        }
        setRows(data)
      } catch {
        if (!signal.aborted) setError('Could not load this semester.')
      }
    }
    load()
    return () => controller.abort()
  }, [semesterId, attempt, onExpired])

  const cards = (rows ?? []).map(row => ({ row, state: readiness(row) }))
  const needs = state => state === 'empty' || state === 'partial'
  const query = (search ?? '').trim().toLowerCase()
  const visible = cards.filter(({ row, state }) =>
    (filter === 'all' || (filter === 'needs' ? needs(state) : state === 'complete')) &&
    [row.name, row.program_code, row.program_title, row.major].some(value => value?.toLowerCase().includes(query)))
  const filters = [
    ['all', 'All', cards.length],
    ['needs', 'Needs schedule', cards.filter(card => needs(card.state)).length],
    ['ready', 'Ready', cards.filter(card => card.state === 'complete').length],
  ]

  return (
    <div className="academic-page curriculum-folders">
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        Director / <button type="button" onClick={onBack}>School Years</button> / <strong>{year.name}</strong>
      </nav>
      <h1>{year.name}</h1>
      <p className="academic-description">Open a curriculum to see or build its schedule. Amber means the schedule is not finished.</p>
      {terms.length === 0 ? <p>No semesters available for this school year.</p> : (
        <>
          <div className="curriculum-toolbar">
            <div className="semester-switch" role="group" aria-label="Semester">
              {terms.map(term => (
                <button type="button" key={term.id}
                  aria-pressed={semesterId === term.id} onClick={() => onSelect(term.id)}>
                  {term.label || (term.term === '1' ? '1st Semester' : term.term === '2' ? '2nd Semester' : 'Term '+term.term)}
                </button>
              ))}
            </div>
            <label className="curriculum-search">
              <SearchIcon />
              <input type="search" aria-label="Search curricula" placeholder="Search curricula"
                value={search} onChange={event => onSearch(event.target.value)} />
            </label>
          </div>
          {error ? (
            <p role="alert">{error} <button type="button" onClick={() => {
              setError('')
              setAttempt(n => n + 1)
            }}>Retry</button></p>
          ) : !rows ? <p role="status">Loading curricula…</p> : (
            <>
              <div className="curriculum-filter-row">
                <div className="filter-chips" role="group" aria-label="Scheduling status">
                  {filters.map(([id, label, count]) => (
                    <button key={id} type="button" className={id + '-filter'} aria-pressed={filter === id}
                      onClick={() => onFilter(id)}>{label} ({count})</button>
                  ))}
                </div>
                <button type="button" className="new-curriculum-button" onClick={onCreate}><PlusIcon /> New curriculum</button>
              </div>
              {message && <p role="status" className="status-message">{message}</p>}
              {!rows.length ? <p>No curricula in this semester yet.</p> : !visible.length && (
                <p>No curricula match your search or filter. <button type="button" onClick={() => {
                  onSearch('')
                  onFilter('all')
                }}>Clear filters</button></p>
              )}
              <div className="curriculum-grid">
                {visible.map(({ row, state }) => (
                  <CurriculumCard key={row.id} row={row} state={state} onOpen={onOpen}
                    type={classTypes.find(type => type.id === row.class_type)?.name} />
                ))}
                <button type="button" className="curriculum-card is-new" onClick={onCreate}><PlusIcon /> New curriculum</button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

import { CalendarIcon, ChevronIcon } from './icons'

export default function SchoolYearsPage({ years, name, onNameChange, onCreate, saving, error, onOpen, onRetry }) {
  return (
    <div className="academic-page">
      <nav className="breadcrumbs" aria-label="Breadcrumb">Director / <strong>School Years</strong></nav>
      <h1>School Years</h1>
      <p className="academic-description">Choose a school year to see its curricula.</p>
      <form className="school-year-form" onSubmit={onCreate}>
        <label htmlFor="school-year">Add a school year</label>
        <div className="year-input-group">
          <input id="school-year" value={name} onChange={e => onNameChange(e.target.value)}
            placeholder="e.g. 2027-2028" required disabled={saving} />
          <button type="submit" className="year-add-button" disabled={saving}>{saving ? 'Adding…' : 'Add'}</button>
        </div>
      </form>
      {error && <p role="alert" className="status-message">{error} {onRetry && <button type="button" onClick={onRetry}>Retry</button>}</p>}
      {!years.length && !error && <p>No school years yet.</p>}
      <div className="year-list">
        {[...years].sort((a, b) => b.name.localeCompare(a.name)).map(year => (
          <button key={year.id} type="button" className="year-row" onClick={() => onOpen(year)}>
            <span className="year-icon"><CalendarIcon /></span>
            <span className="year-details">
              <strong>{year.name}</strong>
              <small>{year.semester_count} {year.semester_count === 1 ? 'semester' : 'semesters'} · {year.curriculum_count} {year.curriculum_count === 1 ? 'curriculum' : 'curricula'}
                {year.needs_schedule_count > 0 && ` · ${year.needs_schedule_count} need${year.needs_schedule_count === 1 ? 's' : ''} a schedule`}
              </small>
            </span>
            <span className="year-action">Open curricula</span>
            <ChevronIcon className="year-chevron" />
          </button>
        ))}
      </div>
    </div>
  )
}

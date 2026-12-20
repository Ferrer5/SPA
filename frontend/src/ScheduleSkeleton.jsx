import './ScheduleSkeleton.css'

function Loading({ label, children }) {
  return (
    <>
      <span className="visually-hidden" role="status">{label}</span>
      <div className="schedule-skeleton" aria-hidden="true">{children}</div>
    </>
  )
}

export function WeekSkeleton() {
  return (
    <Loading label="Loading schedule…">
      <div className="skeleton-summary" />
      {[0, 1].map(index => (
        <div key={index} className="week-day skeleton-day">
          <div className="skeleton-weekday" />
          <div className="skeleton-lines" />
        </div>
      ))}
    </Loading>
  )
}

export function ListSkeleton({ initial = false, teachers = false }) {
  return (
    <Loading label={initial ? 'Loading semesters…' : 'Loading schedules…'}>
      {initial && (
        <div className="public-toolbar">
          <div className="skeleton-switch" />
          <div className="skeleton-search" />
        </div>
      )}
      <div className="skeleton-head" />
      {[0, 1, 2].map(index => (
        <div key={index} className="skeleton-row">
          <div className="skeleton-identity">
            <div className="skeleton-icon" />
            <div className={teachers ? 'skeleton-name' : 'skeleton-lines'} />
          </div>
          {!teachers && <div className="skeleton-shift" />}
          <div className="skeleton-actions" />
        </div>
      ))}
    </Loading>
  )
}

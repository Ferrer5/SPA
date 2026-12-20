import { useEffect, useRef, useState } from 'react'
import calendar from './assets/schedule-calendar.svg'
import './DirectorWorkspace.css'

const sections = [
  ['director', 'School Year', 'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4M8 15h2m4 0h2'],
  ['curriculums', 'Curriculums', 'M2 6h8l2 2h10v12H2zM2 11h20'],
  ['teachers', 'Teachers', 'M15 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M8.5 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8M16 4a4 4 0 0 1 0 7m1 3q5 0 5 6'],
  ['subjects', 'All Subjects', 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14'],
  ['rooms', 'Rooms', 'M2 21h20M5 21V3h14v18M14 12h1'],
  ['import', 'Subject Import', 'M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5'],
  ['settings', 'School Settings', 'M4 7h4m4 0h8M4 17h8m4 0h4M8 4h4v6H8zM12 14h4v6h-4z'],
]

function Icon({ id }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={sections.find(([key]) => key === id)[2]} />
    </svg>
  )
}

export function DirectorNav({ view, navigate }) {
  const current = view === 'curriculum' ? 'curriculums' : view
  const [open, setOpen] = useState(false)
  const toggle = useRef(null)
  return (
    <aside className="director-sidebar" onKeyDown={event => {
      if (open && event.key === 'Escape') {
        setOpen(false)
        toggle.current.focus()
      }
    }}>
      <strong>Campus Director</strong>
      <button type="button" ref={toggle} aria-expanded={open} aria-controls="director-links"
        onClick={() => setOpen(!open)}>{open ? 'Close menu' : 'Menu'}</button>
      <nav id="director-links" aria-label="Director folders">
        {sections.map(([key, label]) => (
          <button key={key} type="button" aria-current={key === current ? 'page' : undefined}
            onClick={() => {
              setOpen(false)
              if (key !== view) navigate(key)
              else toggle.current.focus()
            }}>
            <Icon id={key} />{label}
          </button>
        ))}
      </nav>
    </aside>
  )
}

export function Overview({ teachers, subjects, rooms, navigate }) {
  const records = { teachers, subjects, rooms }
  return (
    <div className="director-stats">
      {Object.entries(records).map(([key, rows]) => (
        <button type="button" key={key} onClick={() => navigate(key)}>
          <Icon id={key} />
          <span><strong>{rows.filter(row => row.is_active).length}</strong>Active {key}</span>
        </button>
      ))}
    </div>
  )
}

export function EmptyRecords({ children, illustrated }) {
  return (
    <div className="empty-records">
      {illustrated && <img src={calendar} alt="" width="144" height="80" />}
      {children}
    </div>
  )
}

export function WorkspaceSkeleton() {
  return (
    <div className="director-layout" aria-label="Director workspace">
      <div className="workspace-menu-placeholder schedule-skeleton" aria-hidden="true">
        {sections.map(([key]) => <span key={key} />)}
      </div>
      <div className="director-main">
        <div className="director-loading" role="status">
          Loading workspace…
          <div className="schedule-skeleton dashboard-placeholder" aria-hidden="true">
            <div className="placeholder-title" />
            <div className="placeholder-stats"><span /><span /><span /></div>
            <div className="placeholder-heading" />
            <div className="placeholder-form" />
            <div className="placeholder-heading" />
            <div className="placeholder-record" />
          </div>
        </div>
      </div>
    </div>
  )
}

export function DirectorLoading({ children, grid = false, fields = false }) {
  const layout = grid ? 'loading-grid' : fields ? 'loading-fields' : 'loading-records'
  return (
    <div role="status" className="director-loading">
      {children}
      <div aria-hidden="true" className={'schedule-skeleton ' + layout}>
        {!grid && <><span /><span /><span /></>}
        {fields && <><span /><span /><span /></>}
      </div>
    </div>
  )
}

export function RecordForm({ onSubmit, children, ...props }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setFailed(false)
    try {
      await onSubmit(event)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <form {...props} aria-busy={busy} onSubmit={submit}>{children}</form>
      {busy && <span className="visually-hidden" role="status">Processing…</span>}
      {failed && <p role="alert">Could not confirm the result. Check the records before trying again.</p>}
    </>
  )
}

export function RecordList({ rows, name, children, empty }) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const visible = rows.filter(row => name(row).toLowerCase().includes(query))
  return (
    <>
      {!!rows.length && <div className="record-search">
        <input type="search" placeholder="Search records" aria-label="Search records"
          value={search} onChange={event => setSearch(event.target.value)} />
        <span role="status">{visible.length} of {rows.length}</span>
      </div>}
      <div className="master-list">
        {visible.map(children)}
        {!visible.length && <EmptyRecords>{rows.length ? 'No matching records.' : empty}</EmptyRecords>}
      </div>
    </>
  )
}

export function EditorRegion({ children }) {
  const region = useRef(null)
  useEffect(() => {
    region.current.focus({ preventScroll: true })
    region.current.scrollIntoView({ block: 'start' })
  }, [])
  return <div className="editor-region" tabIndex={-1} ref={region}>{children}</div>
}

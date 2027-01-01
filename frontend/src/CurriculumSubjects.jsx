import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { ChevronIcon, SearchIcon } from './icons'

function subjectRows(subjects, assignments) {
  const catalog = new Map(subjects.map(subject => [Number(subject.id), subject]))
  const rows = new Map()
  for (const item of assignments) {
    const id = Number(item.subject)
    const master = catalog.get(id)
    rows.set(id, {
      id, code: item.subject_code || master?.code, title: item.subject_title || master?.title,
      lec_units: item.copied_lec_units, lab_units: item.copied_lab_units,
      total_units: item.copied_lec_units + item.copied_lab_units,
      is_active: master?.is_active,
    })
  }
  for (const [id, subject] of catalog) {
    if (subject.is_active && !rows.has(id)) rows.set(id, { ...subject, id })
  }
  return [...rows.values()]
}

function RemovalDialog({ review, published, onCancel, onConfirm }) {
  const dialog = useRef(null)
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])
  return (
    <dialog ref={dialog} className="subject-removal" aria-labelledby="remove-heading" onCancel={onCancel}>
      <h2 id="remove-heading">Remove selected subjects?</h2>
      <ul>
        {review.removals.map((row, index) => (
          <li key={index}>
            <strong>{row.code} — {row.title}</strong>
            <div>{row.meeting_count} scheduled {row.meeting_count === 1 ? 'meeting' : 'meetings'}
              {row.teacher_count > 0 && ' · ' + row.teacher_count + (row.teacher_count === 1 ? ' teacher' : ' teachers')}
            </div>
          </li>
        ))}
      </ul>
      <p>Removing these subjects also deletes their teacher assignments and scheduled meetings.</p>
      {published && <p>This changes the published schedule immediately.</p>}
      <div className="wizard-actions">
        <button type="button" className="wizard-button secondary" onClick={onCancel}>Cancel</button>
        <button type="button" className="wizard-button primary" onClick={onConfirm}>Remove and confirm</button>
      </div>
    </dialog>
  )
}

export default function CurriculumSubjects({ curriculum, subjects, guard, getCsrfToken, onBack, onConfirmed }) {
  const assignments = curriculum.curriculum_subjects
  const [selectedIds, setSelectedIds] = useState(() => new Set(assignments.map(item => Number(item.subject))))
  const [search, setSearch] = useState('')
  const [pending, setPending] = useState(false)
  const [review, setReview] = useState(null)
  const [error, setError] = useState('')
  const submitting = useRef(false)
  const rows = subjectRows(subjects, assignments)
  const query = search.trim().toLowerCase()
  const visible = rows.filter(row => (row.code + ' ' + row.title).toLowerCase().includes(query))
  const units = rows.reduce((sum, row) => selectedIds.has(row.id) ? sum + row.total_units : sum, 0)
  const dirty = selectedIds.size !== assignments.length || assignments.some(item => !selectedIds.has(Number(item.subject)))

  useImperativeHandle(guard, () => ({
    canLeave: () => !pending && (!dirty || window.confirm('Discard unsaved subject selections?')),
  }), [dirty, pending])

  useEffect(() => {
    if (!dirty && !pending) return
    function warn(event) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, pending])

  function toggle(id) {
    if (submitting.current) return
    setError('')
    setSelectedIds(previous => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function confirm(confirmation) {
    if (submitting.current || !selectedIds.size) return
    submitting.current = true
    setPending(true)
    setReview(null)
    setError('')
    try {
      const csrf = await fetch('/api/csrf/', { credentials: 'include' })
      if (!csrf.ok) throw new Error()
      const response = await fetch('/api/management/curricula/' + curriculum.id + '/subjects/sync/', {
        method: 'PUT', credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
        body: JSON.stringify({
          digest: curriculum.schedule_digest, subject_ids: [...selectedIds],
          assignments: assignments.map(item => [Number(item.id), Number(item.subject)]),
          confirmation,
        }),
      })
      if ([401, 403].includes(response.status)) {
        setError('Your session may have expired. Log in again in another tab and retry here.')
        return
      }
      const body = await response.json()
      if (response.status === 409 && body.confirmation && body.removals) {
        setReview(body)
      } else if (!response.ok) {
        setError(body.detail || 'Unable to confirm subjects.')
      } else {
        if (body.id !== curriculum.id || body.semester !== curriculum.semester || !Array.isArray(body.curriculum_subjects)) {
          throw new Error()
        }
        onConfirmed(body)
      }
    } catch {
      setError('Could not verify the selection. Check your connection and retry.')
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  return (
    <>
      <div className="subjects-layout">
        <div className="subjects-main">
          <label className="subject-search">
            <SearchIcon />
            <input type="search" placeholder="Search subject code or title" aria-label="Search subject code or title"
              value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          <div className="subject-table-wrapper">
            <table className="subject-selection-table" aria-label="Curriculum subjects">
              <thead>
                <tr>
                  <th scope="col" aria-label="Select"></th>
                  {['Code', 'Title', 'LEC', 'LAB', 'Units'].map(label => <th scope="col" key={label}>{label}</th>)}
                </tr>
              </thead>
              <tbody>
                {visible.map(row => {
                  const checked = selectedIds.has(row.id)
                  return (
                    <tr className={checked ? 'is-selected' : ''} key={row.id} onClick={() => toggle(row.id)}>
                      <td><input type="checkbox" checked={checked} disabled={pending}
                        aria-label={row.code + ' — ' + row.title + (row.is_active ? '' : ' (inactive)')}
                        onChange={() => toggle(row.id)} onClick={event => event.stopPropagation()} /></td>
                      <td>{row.code}{!row.is_active && <small>Inactive</small>}</td>
                      <td>{row.title}</td>
                      <td>{row.lec_units}</td>
                      <td>{row.lab_units}</td>
                      <td>{row.total_units}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {!visible.length && <p role="status">No matching subjects.</p>}
          </div>
        </div>
        <aside className="subjects-summary" aria-label="Selection summary">
          <span className="subjects-summary-label">Selected</span>
          <div aria-live="polite" aria-atomic="true">
            <div className="subjects-summary-count">{selectedIds.size} {selectedIds.size === 1 ? 'subject' : 'subjects'}</div>
            <div className="subjects-summary-units">{units} {units === 1 ? 'unit' : 'units'} in total</div>
          </div>
          <button className="confirm-subjects" type="button" disabled={pending || !selectedIds.size}
            onClick={() => confirm()}>{pending ? 'Confirming…' : 'Confirm subjects'}</button>
          {error && <div role="alert" className="field-error">{error}</div>}
          <span className="subjects-summary-note">After you confirm, only these subjects stay on the curriculum.</span>
        </aside>
      </div>
      <button className="subjects-back" type="button" disabled={pending} onClick={onBack}>
        <ChevronIcon /> Back to details
      </button>
      {review && <RemovalDialog review={review} published={review.published}
        onCancel={() => setReview(null)} onConfirm={() => confirm(review.confirmation)} />}
    </>
  )
}

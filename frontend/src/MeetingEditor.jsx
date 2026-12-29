import { useEffect, useRef, useState } from 'react'
import AvailabilityGrid, { ConflictNotice } from './AvailabilityGrid'
import { DirectorLoading } from './DirectorWorkspace'
import SharedSession, { SharedReview } from './SharedSession'
import { invitation, minimumMinutes, sessionLabels, validDuration } from './sharedProposal'
import { clock, days, findConflicts, minutes, useAvailability } from './availability'

function duration(meeting) {
  return minutes(meeting.end_time) - minutes(meeting.start_time)
}

function balance(subject, meetings, component, editingId) {
  const allowance = Math.round(subject[component === 'LEC' ? 'copied_lec_hours' : 'copied_lab_hours'] * 60)
  return meetings.reduce((left, row) =>
    row.id !== editingId && row.component === component ? left - duration(row) : left, allowance)
}

function hours(value) {
  const n = Math.abs(value)
  return `${Math.floor(n / 60)}h ${n % 60}m${value < 0 ? ' over' : ''}`
}

function interval(row) {
  return `${row.start_time.slice(0, 5)}–${row.end_time.slice(0, 5)}`
}

function newMeeting(subject, rows, dayStart, initial) {
  const component = initial?.component || (balance(subject, rows, 'LEC') > 0 || !Number(subject.copied_lab_hours) ? 'LEC' : 'LAB')
  return {
    instructor: subject[component.toLowerCase() + '_instructor'] || '', room: '', component, day: initial?.day || 'Monday', start_time: initial?.start_time || dayStart,
    duration_minutes: Math.max(0, balance(subject, rows, component)) || '',
  }
}

export default function MeetingEditor({ subject, semester, dayStart = '07:00', teachers, rooms, getCsrfToken, onRefresh, onClearStatus, initial, onBusy, onChange }) {
  const listUrl = `/api/management/curriculum-subjects/${subject.id}/meetings/`
  const { copied_lec_hours, copied_lab_hours, lec_instructor, lab_instructor } = subject
  const [rows, setRows] = useState([])
  const [original, setOriginal] = useState(null)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [manageGroup, setManageGroup] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [revision, setRevision] = useState(0)
  const heading = useRef(null)
  const editing = Boolean(original)
  const shared = Boolean(original?.shared_session)
  const availability = useAvailability(subject.id, form, original)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(listUrl, { credentials: 'include', signal: controller.signal })
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!controller.signal.aborted) {
          setRows(data)
          const row = data.find(m => m.id === initial?.meetingId)
          if (initial?.meetingId && !row) {
            setError('This meeting changed. Close and refresh the schedule.')
            return
          }
          setOriginal(row || null)
          setForm(row ? {
            instructor:row.instructor, room:row.room, component:row.component, day:row.day,
            start_time:row.start_time.slice(0,5), duration_minutes:duration(row),
          } : newMeeting({ copied_lec_hours, copied_lab_hours, lec_instructor, lab_instructor }, data, dayStart, initial))
        }
      } catch {
        if (!controller.signal.aborted) setError('Could not load meetings. Reopen the curriculum to retry.')
      }
    }
    load()
    return () => controller.abort()
  }, [listUrl, copied_lec_hours, copied_lab_hours, lec_instructor, lab_instructor, dayStart, revision, initial])

  if (!form) return error ? <p role="alert">{error}</p> : <DirectorLoading fields>Loading meetings…</DirectorLoading>

  const available = component => balance(subject, rows, component, original?.id)
  const length = Number(form.duration_minutes)
  const validLength = validDuration(length)
  const conflicts = findConflicts(availability.data, form)
  const start = minutes(form.start_time)
  const blocked = validLength && availability.data?.breaks?.find(p => start < p.end && start + length > p.start)
  const offer = !blocked && !shared && validLength && length <= available(form.component)
    ? invitation(subject, form, conflicts, availability.data?.section, original?.id) : null
  const outside = availability.data && validLength &&
    (start < availability.data.start || start + length > availability.data.end)
  const exceeds = validLength && length > available(form.component)
  const canSave = !outside && !exceeds && !busy && !shared && availability.data && !conflicts.length && !blocked &&
    form.instructor && form.room && form.start_time && validLength
  const end = validLength ? clock(minutes(form.start_time) + length) : '—'
  const after = component => available(component) - (validLength && component === form.component ? length : 0)

  function clearMessages() {
    setDismissed(false)
    onClearStatus()
    setNotice('')
    setError('')
  }

  async function groupSaved() {
    setManageGroup(false)
    setOriginal(null)
    setForm(null)
    setRevision(n => n + 1)
    availability.refresh()
    setNotice('Shared schedule updated.')
    await onRefresh()
  }

  function change(field, value) {
    clearMessages()
    const next = { ...form, [field]: value }
    if (!editing && field === 'component') {
      next.duration_minutes = Math.max(0, available(value)) || ''
      next.instructor = subject[value.toLowerCase() + '_instructor'] || ''
    }
    setForm(next)
  }

  function open(row) {
    clearMessages()
    availability.refresh()
    setOriginal(row)
    setForm({
      instructor: row.instructor, room: row.room, component: row.component, day: row.day,
      start_time: row.start_time.slice(0, 5), duration_minutes: duration(row),
    })
    heading.current.focus()
  }

  function cancel() {
    clearMessages()
    setOriginal(null)
    setForm(newMeeting(subject, rows, dayStart))
  }

  async function submit(method) {
    if (sending.current || shared) return
    const removing = method === 'DELETE'
    if (!removing && !canSave) return
    if (removing && !window.confirm(
      `Delete the saved ${subject.subject_code} ${original.component} meeting on ${original.day}, ${interval(original)}? This cannot be undone.`
    )) return

    sending.current=true
    onBusy?.(true)
    setBusy(true)
    clearMessages()
    let saved = false
    try {
      const csrf = await fetch('/api/csrf/', { credentials: 'include' })
      if (!csrf.ok) throw new Error()
      const response = await fetch(editing ? `/api/management/meetings/${original.id}/` : listUrl, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
        body: JSON.stringify(removing ? {digest:initial?.digest} :
          {...form, duration_minutes:length, digest:initial?.digest}),
      })
      availability.refresh()
      if (!response.ok) {
        const body = await response.json()
        setError(body.detail || 'The meeting could not be changed.')
        return
      }
      saved = true
      const updated = rows.filter(row => row.id !== original?.id)
      if (!removing) updated.push(await response.json())
      setRows(updated)
      setOriginal(null)
      setForm(newMeeting(subject, updated, dayStart, initial))
      setNotice(removing ? 'Meeting deleted.' : 'Meeting saved.')
      if (!await onRefresh(removing ? 'Meeting deleted.' : 'Meeting saved.')) throw new Error()
    } catch {
      setError(saved ? 'Change saved. Reopen the curriculum to refresh its status.'
        : 'Unable to confirm the change. Reopen the curriculum before retrying.')
    } finally {
      sending.current=false
      onBusy?.(false)
      setBusy(false)
    }
  }

  if (manageGroup) return <SharedSession semester={semester} subject={subject} draft={form} original={original}
    teachers={teachers} rooms={rooms} getCsrfToken={getCsrfToken}
    onSaved={groupSaved} onCancel={() => setManageGroup(false)} />

  return (
    <section className="scheduling-panel" aria-label="Meeting editor">
      <h2 tabIndex={-1} ref={heading}>{shared ? 'Shared meeting' : editing ? 'Edit meeting' : 'New meeting'} · {subject.subject_code}</h2>
      <p>{subject.subject_title}</p>
      {shared && <p role="note">{sessionLabels[original.session_type]} · This meeting cannot be changed individually.</p>}
      {offer && !dismissed && <SharedReview key={JSON.stringify(offer)} payload={offer} getCsrfToken={getCsrfToken}
        onCancel={() => setDismissed(true)} onSaved={groupSaved} />}
      <form aria-busy={busy} onSubmit={event => { event.preventDefault(); submit(editing ? 'PATCH' : 'POST') }}>
        <fieldset disabled={busy || shared} className="p2-form meeting-fields">
          <label>Instructor
            <select aria-label="instructor" disabled={!!initial} required value={form.instructor} onChange={e => change('instructor', e.target.value)}>
              <option value="">Select instructor</option>
              {teachers.filter(t => t.is_active || t.id === original?.instructor).map(t =>
                <option key={t.id} value={t.id} disabled={!t.is_active}>{t.first_name} {t.last_name}{!t.is_active && ' (inactive)'}</option>)}
            </select>
          </label>
          <label>Room
            <select aria-label="room" required value={form.room} onChange={e => change('room', e.target.value)}>
              <option value="">Select room</option>
              {rooms.filter(r => r.is_active || r.id === original?.room).map(r =>
                <option key={r.id} value={r.id} disabled={!r.is_active}>{r.name}{!r.is_active && ' (inactive)'}</option>)}
            </select>
          </label>
          <label>Component
            <select aria-label="component" disabled={!!initial} value={form.component} onChange={e => change('component', e.target.value)}>
              <option disabled={!Number(copied_lec_hours)}>LEC</option>
              <option disabled={!Number(copied_lab_hours)}>LAB</option>
            </select>
          </label>
          <label>Day
            <select aria-label="day" value={form.day} onChange={e => change('day', e.target.value)}>
              {days.map(day => <option key={day}>{day}</option>)}
            </select>
          </label>
          <label>Start time
            <input type="time" aria-label="Start time" required step="60" value={form.start_time} onChange={e => change('start_time', e.target.value)} />
          </label>
          <label>Duration in minutes
            <input type="number" aria-label="Duration in minutes" required min={minimumMinutes} step="1" value={form.duration_minutes} onChange={e => change('duration_minutes', e.target.value)} />
          </label>
        </fieldset>
        {!validLength && <p role="alert">Enter at least {minimumMinutes} whole minutes.</p>}
        <div className="meeting-summary" aria-live="polite">
          <strong>End time {end}</strong>
          <span>{shared ? 'Remaining' : 'Remaining after save'} · LEC {hours(after('LEC'))} · LAB {hours(after('LAB'))}</span>
        </div>
        {availability.failed ? (
          <p role="alert">Availability unavailable. <button type="button" onClick={availability.refresh}>Retry</button></p>
        ) : null}
        <ConflictNotice conflicts={conflicts} data={availability.data} form={form} />
        {error && !conflicts.length && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <div className="meeting-actions">
          {outside && <p role="alert">Choose a time within the class hours.</p>}
          {exceeds && <p role="alert">Only {hours(available(form.component))} remains for this component.</p>}
          {blocked && <p role="alert">The selected time overlaps {blocked.name}. Choose a different time or duration.</p>}
          {!shared && !busy && !form.room && <p className="button-note">Choose an available room before saving.</p>}
          {!shared && <button type="submit" disabled={!canSave}>{editing ? 'Save Changes' : 'Save Meeting'}</button>}
          {offer && dismissed && <button type="button" onClick={() => setDismissed(false)}>Review shared schedule</button>}
          <button type="button" disabled={busy} onClick={() => setManageGroup(true)}>
            {shared ? 'Edit Shared Session' : 'Create Shared Session'}
          </button>
          {editing && !initial && <button type="button" disabled={busy} onClick={cancel}>Cancel</button>}
          {editing && !shared && <button type="button" className="delete-meeting" disabled={busy} onClick={() => submit('DELETE')}>Delete Meeting</button>}
        </div>
      </form>
      {!availability.failed && !availability.data && <DirectorLoading grid>Checking availability…</DirectorLoading>}
      {availability.data && (
        <AvailabilityGrid data={availability.data} form={form} conflicts={conflicts} disabled={busy || shared}
          onPick={(day, start_time) => {
            clearMessages()
            onChange?.()
            setForm({ ...form, day, start_time })
          }} />
      )}
      {!initial && <><h3>Saved meetings</h3>
      <div className="meeting-grid">
        {days.map(day => (
          <div key={day}>
            <strong>{day}</strong>
            {rows.filter(row => row.day === day).sort((a, b) => a.start_time.localeCompare(b.start_time)).map(row => (
              <button type="button" key={row.id} disabled={busy} aria-pressed={row.id === original?.id} onClick={() => open(row)}>
                {interval(row)} {row.component}{row.shared_session && ' · Shared · ' + sessionLabels[row.session_type]}
              </button>
            ))}
          </div>
        ))}
      </div></>}
    </section>
  )
}

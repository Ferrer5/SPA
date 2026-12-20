import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import AvailabilityGrid, { ConflictNotice } from './AvailabilityGrid'
import { UsersIcon } from './icons'
import SharedSession, { SharedOpportunity } from './SharedSession'
import { invitation, minimumMinutes, sessionLabels, validDuration } from './sharedProposal'
import { days, findConflicts, minutes, timeRange, useAvailability } from './availability'

function duration(meeting) {
  return minutes(meeting.end_time) - minutes(meeting.start_time)
}

function balance(subject, meetings, component, editingId) {
  const allowance = subject[component === 'LEC' ? 'copied_lec_hours' : 'copied_lab_hours'] * 60
  return meetings.reduce((left, row) =>
    row.id !== editingId && row.component === component ? left - duration(row) : left, allowance)
}

function hours(value, full = false) {
  const whole = Math.floor(value / 60)
  const rest = value % 60
  const unit = full ? ' hour' : ' hr'
  return [whole && whole + unit + (whole === 1 ? '' : 's'),
    rest && rest + (full ? (rest === 1 ? ' minute' : ' minutes') : ' min')].filter(Boolean).join(' ') || '0 min'
}

function interval(row) {
  return `${row.start_time.slice(0, 5)}–${row.end_time.slice(0, 5)}`
}

function newMeeting(subject, rows) {
  const component = balance(subject, rows, 'LEC') > 0 || !subject.copied_lab_hours ? 'LEC' : 'LAB'
  return {
    instructor: '', room: '', component, day: '', start_time: '',
    duration_minutes: Math.max(0, balance(subject, rows, component)) || '',
  }
}

function savedForm(row) {
  return {
    instructor: row.instructor, room: row.room, component: row.component, day: row.day,
    start_time: row.start_time.slice(0, 5), duration_minutes: duration(row),
  }
}

export default function MeetingEditor({
  subject, semester, dayStart = '07:00', teachers, rooms, getCsrfToken, onRefresh, onClearStatus,
  onSaving, onUncertain, editorRef, onClose,
}) {
  const listUrl = `/api/management/curriculum-subjects/${subject.id}/meetings/`
  const { copied_lec_hours, copied_lab_hours } = subject
  const [rows, setRows] = useState([])
  const [original, setOriginal] = useState(null)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [manageGroup, setManageGroup] = useState(false)
  const [revision, setRevision] = useState(0)
  const controls = useRef(null)
  const editing = Boolean(original)
  const shared = Boolean(original?.shared_session)
  const availability = useAvailability(subject.id, form, original)
  const initial = original ? savedForm(original) : newMeeting(subject, rows)
  const dirty = manageGroup || (form && Object.keys(initial).some(key => String(initial[key]) !== String(form[key])))
  function canDiscard() {
    return !busy && (!dirty || window.confirm('Discard unsaved schedule changes?'))
  }
  useImperativeHandle(editorRef, () => ({ canClose: canDiscard }))
  useEffect(() => {
    if (!dirty && !busy) return
    function warn(event) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, busy])

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(listUrl, { credentials: 'include', signal: controller.signal })
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!controller.signal.aborted) {
          setRows(data)
          setForm(newMeeting({ copied_lec_hours, copied_lab_hours }, data))
        }
      } catch {
        if (!controller.signal.aborted) setError('Could not load meetings. Reopen the curriculum to retry.')
      }
    }
    load()
    return () => controller.abort()
  }, [listUrl, copied_lec_hours, copied_lab_hours, revision])

  if (!form) return error ? <p role="alert">{error}</p> : <p role="status">Loading meetings…</p>

  const available = component => balance(subject, rows, component, original?.id)
  const length = Number(form.duration_minutes)
  const validLength = validDuration(length)
  const start = minutes(form.start_time)
  const end = start + length
  const windowHours = availability.data
  const remaining = available(form.component)
  const teacher = teachers.find(t => t.id === Number(form.instructor))
  const room = rooms.find(r => r.id === Number(form.room))
  const conflicts = findConflicts(windowHours, form)
  let issue = ''
  if (!shared) {
    if (remaining <= 0 && !editing) issue = 'No time remaining for this component. Edit a saved meeting to change it.'
    else if (!validLength) issue = 'Enter at least ' + minimumMinutes + ' whole minutes.'
    else if (length > remaining) issue = 'Duration exceeds the remaining ' + form.component + ' balance.'
    else if (start < 780 && end > 720) issue = 'Meetings cannot overlap lunch (12:00–1:00 PM).'
    else if (windowHours && (start < windowHours.start || end > windowHours.end || end >= 1440)) {
      issue = 'Stay within class hours (' + timeRange(windowHours.start, windowHours.end) + '). Choose another start or shorter duration.'
    } else if ((teacher && !teacher.is_active) || (room && !room.is_active)) {
      issue = 'Choose an active teacher and room.'
    }
  }
  const offer = !shared && !issue
    ? invitation(subject, form, conflicts, windowHours?.section, original?.id) : null
  const chosen = form.day && form.start_time && validLength && end < 1440
  const canSave = !busy && !shared && windowHours && !conflicts.length && !issue &&
    teacher?.is_active && room?.is_active && chosen
  const components = ['LEC', 'LAB'].filter(c => subject['copied_' + c.toLowerCase() + '_hours'] > 0 || original?.component === c)

  function clearMessages() {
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
    if (!await onRefresh()) setError('Shared schedule saved. Refresh the checklist to see updated totals.')
  }

  function change(field, value) {
    clearMessages()
    const next = { ...form, [field]: value }
    if (field === 'instructor' || field === 'room') availability.refresh()
    if (field === 'component') {
      if (form.component === value) return
      next.duration_minutes = original?.component === value ? duration(original) : Math.max(0, available(value)) || ''
      availability.refresh()
    }
    setForm(next)
  }

  function open(row) {
    if (!canDiscard()) return
    clearMessages()
    availability.refresh()
    setOriginal(row)
    setForm(savedForm(row))
    controls.current.focus()
    controls.current.scrollIntoView({ block: 'nearest' })
  }

  function reset() {
    if (!canDiscard()) return
    clearMessages()
    setOriginal(null)
    setForm(newMeeting(subject, rows))
  }

  async function submit(method) {
    if (busy || shared) return
    const removing = method === 'DELETE'
    if (!removing && !canSave) return
    if (removing && !window.confirm(
      `Delete the saved ${subject.subject_code} ${original.component} meeting on ${original.day}, ${interval(original)}? This cannot be undone.`
    )) return

    setBusy(true)
    onSaving?.(true)
    clearMessages()
    let saved = false
    try {
      const csrf = await fetch('/api/csrf/', { credentials: 'include' })
      if (!csrf.ok) throw new Error()
      const response = await fetch(editing ? `/api/management/meetings/${original.id}/` : listUrl, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
        body: removing ? undefined : JSON.stringify({ ...form, duration_minutes: length }),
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
      setForm(newMeeting(subject, updated))
      setNotice(removing ? 'Meeting deleted.' : 'Meeting saved.')
      if (!await onRefresh()) throw new Error()
    } catch {
      onUncertain?.()
      setError(saved ? 'Change saved. Reopen the curriculum to refresh its status.'
        : 'Unable to confirm the change. Reopen the curriculum before retrying.')
    } finally {
      setBusy(false)
      onSaving?.(false)
    }
  }

  if (manageGroup) return <SharedSession semester={semester} subject={subject} draft={{ ...form, day: form.day || 'Monday', start_time: form.start_time || dayStart }} original={original}
    teachers={teachers} rooms={rooms} getCsrfToken={getCsrfToken}
    onSaved={groupSaved} onCancel={() => setManageGroup(false)} />

  return (
    <section className="scheduling-panel" aria-label="Meeting editor">
      {rows.length > 0 && (
        <div className="meeting-grid" aria-label="Saved meetings">
          <strong>Saved meetings</strong>
          {days.flatMap(day => rows.filter(row => row.day === day).sort((a, b) => a.start_time.localeCompare(b.start_time)).map(row => (
            <button type="button" key={row.id} disabled={busy} aria-pressed={row.id === original?.id} onClick={() => open(row)}>
              {day.slice(0, 3)} {interval(row)} · {row.component}{row.shared_session && <span className="shared-class-badge">
                <UsersIcon /> Shared class · {sessionLabels[row.session_type]}</span>}
            </button>
          )))}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {shared && <p role="note">{sessionLabels[original.session_type]} · This meeting cannot be changed individually.</p>}
      <form onSubmit={event => { event.preventDefault(); submit(editing ? 'PATCH' : 'POST') }}>
        <fieldset className="schedule-controls" disabled={busy || shared} tabIndex={-1} ref={controls}>
          <label className="schedule-control">Teacher
            <select aria-label="Teacher" required value={form.instructor} onChange={e => change('instructor', e.target.value)}>
              <option value="">Choose a teacher</option>
              {teachers.filter(t => t.is_active || t.id === original?.instructor).map(t =>
                <option key={t.id} value={t.id} disabled={!t.is_active}>
                  {[t.first_name, t.middle_initial, t.last_name].filter(Boolean).join(' ')}{!t.is_active && ' (inactive)'}
                </option>)}
            </select>
          </label>
          <label className="schedule-control">Room
            <select aria-label="room" required value={form.room} onChange={e => change('room', e.target.value)}>
              <option value="">Choose a room</option>
              {rooms.filter(r => r.is_active || r.id === original?.room).map(r =>
                <option key={r.id} value={r.id} disabled={!r.is_active}>{r.name}{!r.is_active && ' (inactive)'}</option>)}
            </select>
          </label>
          <div className="component-switch" role="group" aria-label="Component and remaining time">
            {components.map(c => (
              <button key={c} type="button" aria-pressed={form.component === c}
                title={c + ' · ' + hours(subject['copied_' + c.toLowerCase() + '_hours'] * 60) + ' required'}
                onClick={() => change('component', c)}>{c} · {hours(Math.max(0, available(c)))}</button>
            ))}
          </div>
        </fieldset>
        <p className="schedule-instructions">Click a time or a day, in any order. The end time is calculated automatically.
          {validLength && ' This class ends after ' + hours(length, true) + '.'}</p>
        {offer && <SharedOpportunity key={JSON.stringify(offer)} payload={offer} getCsrfToken={getCsrfToken}
          onRetry={availability.refresh} onSaved={groupSaved} />}
        <ConflictNotice conflicts={conflicts} data={windowHours} form={form} />
        {availability.failed ? (
          <p role="alert">Availability unavailable. <button type="button" onClick={availability.refresh}>Retry</button></p>
        ) : !windowHours ? <p role="status">Checking availability…</p> : (
          <AvailabilityGrid data={windowHours} form={form} code={subject.subject_code} conflicts={conflicts}
            invalid={Boolean(issue)} disabled={busy || shared} onPick={(day, start_time) => {
              clearMessages()
              setForm({ ...form, day, start_time })
            }} />
        )}
        <fieldset className="precise-meeting" disabled={busy || shared}>
          <label>Day
            <select aria-label="day" value={form.day} onChange={e => change('day', e.target.value)}>
              <option value="">Choose a day</option>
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
        <div className="schedule-tools">
          <button type="button" disabled={busy} onClick={() => setManageGroup(true)}>
            {shared ? 'Edit Shared Session' : 'Create Shared Session'}
          </button>
          {editing && <button type="button" disabled={busy} onClick={reset}>Stop editing</button>}
          {editing && !shared && <button type="button" className="delete-meeting" disabled={busy} onClick={() => submit('DELETE')}>Delete Meeting</button>}
        </div>
        {issue && <p role={remaining <= 0 && !editing ? "status" : "alert"}>{issue}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="schedule-dialog-footer">
          <div className="schedule-selection-summary" aria-live="polite">
            {conflicts.length > 0 ? <span className="conflict-summary">
              Schedule conflict. Choose another time, day or available resource.
            </span> : <>
            {chosen && <strong>Selected: {form.day} {timeRange(start, end)} ({hours(length, true)})</strong>}
            {chosen && teacher && room
              ? <span>with {[teacher.first_name, teacher.middle_initial, teacher.last_name].filter(Boolean).join(' ')} · {room.name}</span>
              : <span>Choose a teacher, room, day and start time.</span>}
            {chosen && !issue && !shared && <small>Remaining after save · {components.map(c =>
              c + ' ' + hours(Math.max(0, available(c) - (c === form.component ? length : 0)))).join(' · ')}</small>}
            </>}
          </div>
          <div className="schedule-dialog-actions">
            <button type="button" className="wizard-button secondary" disabled={busy} onClick={onClose}>Cancel</button>
            {!shared && <button type="submit" className="wizard-button primary" disabled={!canSave}>
              {busy ? 'Saving…' : 'Save this schedule'}
            </button>}
          </div>
        </div>
      </form>
    </section>
  )
}

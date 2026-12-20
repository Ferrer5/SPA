import { useEffect, useRef, useState } from 'react'
import { clock, days, findConflicts, minutes, timeRange, useAvailability } from './availability'
import AvailabilityGrid, { ConflictNotice } from './AvailabilityGrid'
import { member, minimumMinutes, proposal, sessionLabels, validDuration } from './sharedProposal'
import './SharedSession.css'

const root = '/api/management/shared-sessions/'

function failure(value) {
  if (typeof value === 'string') return value
  return Object.entries(value || {}).map(([key, item]) =>
    (isNaN(Number(key)) ? key + ' ' : '') + failure(item)).join(' ')
}

async function request(url, token, body, method = 'POST', signal) {
  const response = await fetch(url, {
    method, signal, credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-CSRFToken': token },
    body: JSON.stringify(body),
  })
  if (response.status === 204) return
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw new Error(failure(data?.detail || data) || 'Refresh the schedule and try again.')
  return data
}


function Participants({ rows, before, after, proposedId }) {
  return rows.map(row => {
    const previous = before.find(item => item.curriculum_subject === row.curriculum_subject)
    const removed = !after.some(item => item.curriculum_subject === row.curriculum_subject)
    const proposed = !previous || proposedId === row.curriculum_subject
    const changed = previous && (previous.room !== row.room || previous.instructor !== row.instructor ||
      previous.day !== row.day || previous.start !== row.start || previous.end !== row.end || previous.component !== row.component)
    return (
      <div className={'shared-participant' + (proposed || changed ? ' proposed' : '')} key={row.curriculum_subject}>
        <div>
          <strong>{row.section}</strong>
          <div>{row.code} · {row.title} · {row.component}</div>
          <div>{row.room_name} · {row.status}</div>
          {changed && <small>Previously {previous.teacher} · {previous.component} · {previous.day} {previous.start}–{previous.end} · {previous.room_name}</small>}
        </div>
        <strong>{removed ? 'Remove meeting' : proposed ? 'Proposed' : changed ? 'Existing · change' : 'Existing'}</strong>
      </div>
    )
  })
}

function ReviewDetails({ review, proposedId }) {
  const { before, after, action } = review
  const row = after[0] || before[0]
  const removed = before.filter(item => !after.some(next => next.curriculum_subject === item.curriculum_subject))
  const type = after.length ? review.session_type : review.previous_type
  const start = minutes(row.start)
  const end = minutes(row.end)
  return (
    <div className="shared-review">
      <div className="shared-review-summary">
        <div>Session type<strong>{sessionLabels[type] || 'Independent meeting'}</strong></div>
        <div>Teacher<strong>{row.teacher}</strong></div>
        <div>Schedule<strong>{row.day} · {timeRange(start, end)}</strong></div>
        <div>Duration<strong>{formatMinutes(end - start)}</strong></div>
      </div>
      {after.length > 0 && <section>
        <h3>Participating curricula</h3>
        <Participants rows={after} before={before} after={after} proposedId={proposedId} />
      </section>}
      {removed.length > 0 && <section>
        <h3>Meetings to remove</h3>
        <p>{removed[0].teacher} · {removed[0].day} {removed[0].start}–{removed[0].end}</p>
        <Participants rows={removed} before={before} after={after} />
        <p>These meetings will be deleted. Incomplete published schedules will return to draft.</p>
      </section>}
      <p>{action === 'delete' ? 'Deleting this session requires Director authorization and cannot be undone.'
        : action === 'dissolve' ? 'Authorize removal of the shared session and keep the remaining meeting as an independent class.'
        : 'Director authorization is required. Each curriculum receives the full duration. The teacher’s workload counts it once.'}</p>
    </div>
  )
}

export function SharedOpportunity({ payload, getCsrfToken, onSaved, onRetry }) {
  const [preview, setPreview] = useState(null)
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState(false)
  const serialized = JSON.stringify(payload)
  const token = getCsrfToken()
  useEffect(() => {
    const controller = new AbortController()
    request(root + 'preview/', token, JSON.parse(serialized), 'POST', controller.signal)
      .then(result => {
        if (controller.signal.aborted) return
        const { before, after } = result.review
        // A newly joined participant must never be dropped by a stale invitation.
        if (before.every(old => after.some(next => next.curriculum_subject === old.curriculum_subject))) {
          setPreview(result)
        } else setFailed(true)
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [serialized, token])

  if (failed) return <p role="status">Shared teaching could not be verified. <button type="button" onClick={onRetry}>Refresh availability</button></p>
  if (!preview) return null
  return (
    <div className="shared-opportunity">
      <div>
        <strong>Shared teaching available</strong>
        <p>This teacher has a matching class. Review the {payload.session_type === 'combined' ? 'combined class' : 'rotating room arrangement'} before authorizing it.</p>
      </div>
      <button type="button" className="wizard-button secondary" onClick={() => setOpen(true)}>Review shared session</button>
      {open && <SharedReview payload={payload} verified={preview} getCsrfToken={getCsrfToken}
        proposedId={payload.participants.at(-1).curriculum_subject}
        onCancel={() => { setOpen(false); onRetry() }} onSaved={onSaved} />}
    </div>
  )
}

export function SharedReview({ payload, getCsrfToken, onCancel, onSaved, verified, proposedId }) {
  const dialog = useRef(null)
  const submitting = useRef(false)
  const [preview, setPreview] = useState(verified)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const serialized = JSON.stringify(payload)
  const token = getCsrfToken()
  useEffect(() => {
    const controller = new AbortController()
    const node = dialog.current
    node.showModal()
    if (!verified) {
      request(root + 'preview/', token, JSON.parse(serialized), 'POST', controller.signal)
        .then(result => { if (!controller.signal.aborted) setPreview(result) })
        .catch(e => { if (!controller.signal.aborted) setError(e.message) })
    }
    return () => { controller.abort(); node.close() }
  }, [serialized, token, verified])

  async function confirm() {
    if (!preview || submitting.current || error) return
    submitting.current = true
    setSaving(true)
    try {
      const url = payload.session_id ? root + payload.session_id + '/' : root
      const method = payload.delete ? 'DELETE' : payload.session_id ? 'PATCH' : 'POST'
      await request(url, token, { confirmation: preview.confirmation }, method)
      await onSaved()
    } catch (e) {
      setError(e.message)
      setSaving(false)
    }
  }

  const review = preview?.review
  const action = payload.delete ? 'Delete Shared Session' : review?.action === 'dissolve' ? 'Confirm removal' : 'Authorize shared session'
  return (
    <dialog ref={dialog} className="share-review" aria-labelledby="review-title"
      onCancel={e => { e.preventDefault(); e.stopPropagation(); if (!saving) onCancel() }}>
      <h2 id="review-title">{payload.delete ? 'Delete shared session' : 'Shared Teaching Session'}</h2>
      {error && <p role="alert">{error}</p>}
      {!review && !error && <p role="status">Checking all sections and rooms…</p>}
      {review && <ReviewDetails review={review} proposedId={proposedId} />}
      <div className="wizard-actions">
        <button type="button" className="wizard-button secondary" disabled={saving} onClick={onCancel}>Cancel</button>
        {review && <button type="button" className={'wizard-button primary' + (payload.delete ? ' delete-meeting' : '')}
          onClick={confirm} disabled={saving || Boolean(error)}>{saving ? 'Saving…' : action}</button>}
      </div>
    </dialog>
  )
}

function formatMinutes(n) {
  const abs = Math.abs(n)
  return Math.floor(abs / 60) + 'h ' + abs % 60 + 'm' + (n < 0 ? ' over' : '')
}

function Participant({ entry, form, type, initial, choices, rooms, update, remove, canRemove }) {
  const item = choices.find(s => s.id === entry.curriculum_subject)
  const credit = initial.find(p => p.curriculum_subject === item?.id)
  const remaining = component => Math.round(item[component.toLowerCase() + '_remaining'] * 60)
  return (
    <div className="share-member">
      <label>Section and subject
        <select required value={entry.curriculum_subject || ''} onChange={e => update(member(e.target.value, entry.room))}>
          <option value="">Select section and subject</option>
          {choices.map(s => <option value={s.id} key={s.id}>{s.section} · {s.subject_code} · {s.subject_title}</option>)}
        </select>
      </label>
      {type === 'rotating' && <RoomField rooms={rooms} value={entry.room} change={room => update({ ...entry, room })} />}
      <button type="button" disabled={!canRemove} onClick={remove}>Remove section</button>
      {item && <div className="projected">{['LEC', 'LAB'].map(component => {
        const left = remaining(component)
        const after = left + (credit?.component === component ? credit.duration : 0)
          - (form.component === component ? Number(form.duration_minutes) : 0)
        return <span key={component} className={after < 0 ? 'over' : ''}>
          {component} remaining {formatMinutes(left)} → {formatMinutes(after)} after
        </span>
      })}</div>}
    </div>
  )
}

function RoomField({ rooms, value, change }) {
  return <label>Classroom<select required value={value || ''} onChange={e => change(Number(e.target.value))}>
    <option value="">Choose classroom</option>
    {rooms.filter(r => r.is_active).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
  </select></label>
}

function MemberGrid({ entry, form, type, sessionId, update }) {
  const selected = { ...form, room: type === 'rotating' ? entry.room : form.room }
  const availability = useAvailability(entry.curriculum_subject, selected, null)
  if (availability.failed) return <p role="alert">Could not load availability. <button type="button" onClick={availability.refresh}>Retry</button></p>
  if (!availability.data) return <p>Checking availability…</p>
  const data = { ...availability.data, bookings: availability.data.bookings.filter(row =>
    row.id !== entry.meeting && (!sessionId || row.shared_session !== sessionId)) }
  const conflicts = findConflicts(data, selected)
  return <>
    <ConflictNotice conflicts={conflicts} data={data} form={selected} />
    <AvailabilityGrid data={data} form={selected} conflicts={conflicts} onPick={(day, start_time) => update({ day, start_time })} />
  </>
}

export default function SharedSession({ semester, subject, original, draft, teachers, rooms, getCsrfToken, onSaved, onCancel }) {
  const sessionId = original?.shared_session || undefined
  const [choices, setChoices] = useState([])
  const [type, setType] = useState(original?.session_type || 'combined')
  const [form, setForm] = useState(draft)
  const [initial, setInitial] = useState([])
  const [members, setMembers] = useState([])
  const [review, setReview] = useState(null)
  const [error, setError] = useState('')
  const [active, setActive] = useState(0)
  const edit = changes => setForm({ ...form, ...changes })
  useEffect(() => {
    const controller = new AbortController()
    const read = url => request(url, '', undefined, 'GET', controller.signal)
    async function load() {
      const [sections, group] = await Promise.all([
        read(`/api/management/semesters/${semester}/curricula/`),
        sessionId ? read(root + sessionId + '/') : null,
      ])
      if (controller.signal.aborted) return
      setChoices(sections.flatMap(s => s.curriculum_subjects.map(item => ({ ...item, section: s.name }))))
      if (group) {
        const duration = minutes(group.end_time) - minutes(group.start_time)
        const entries = group.participants.map(p => member(p.curriculum_subject, p.assigned_room || group.room))
        setType(group.session_type)
        setMembers(entries)
        setInitial(entries.map(p => ({ ...p, component: group.component, duration })))
        setForm({ ...group, start_time: group.start_time.slice(0, 5), duration_minutes: duration, room: group.room || entries[0].room })
      } else {
        const first = member(subject.id, draft.room, original?.id)
        if (original) setInitial([{ ...first, component: original.component, duration: minutes(original.end_time) - minutes(original.start_time) }])
        setMembers([first, member(0, 0)])
      }
    }
    load().catch(e => { if (!controller.signal.aborted) setError(e.message) })
    return () => controller.abort()
  }, [semester, sessionId, subject.id, draft.room, original])

  function changeMember(index, entry) {
    setMembers(members.map((p, i) => i === index ? entry : p))
    setActive(index)
  }

  const selected = members[active]
  const validLength = validDuration(form.duration_minutes)
  return (
    <section className="share-editor" aria-label="Shared session editor">
      <h2>{sessionId ? 'Edit Shared Session' : 'Create Shared Session'}</h2>
      {error && <p role="alert">{error}</p>}
      {!members.length && <button type="button" onClick={onCancel}>Cancel</button>}
      {members.length > 0 && <form onSubmit={event => {
        event.preventDefault()
        if (validLength) setReview(proposal(form, members, type, sessionId))
      }}>
        <div className="p2-form meeting-fields">
          <label>Shared-session type<select value={type} onChange={e => setType(e.target.value)}>
            {Object.entries(sessionLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <label>Instructor<select aria-label="Instructor" required value={form.instructor} onChange={e => edit({ instructor: e.target.value })}>
            <option value="">Choose instructor</option>
            {teachers.filter(t => t.is_active).map(t => <option key={t.id} value={t.id}>{t.first_name} {t.last_name}</option>)}
          </select></label>
          {type === 'combined' && <RoomField rooms={rooms} value={form.room} change={room => edit({ room })} />}
          <label>Component<select value={form.component} onChange={e => edit({ component: e.target.value })}>
            <option>LEC</option><option>LAB</option>
          </select></label>
          <label>Day<select value={form.day} onChange={e => edit({ day: e.target.value })}>
            {days.map(day => <option key={day}>{day}</option>)}
          </select></label>
          <label>Start time<input type="time" required value={form.start_time} onChange={e => edit({ start_time: e.target.value })} /></label>
          <label>Duration in minutes<input type="number" min={minimumMinutes} step="1" required value={form.duration_minutes}
            onChange={e => edit({ duration_minutes: e.target.value })} /></label>
        </div>
        <div className="meeting-summary">
          <strong>{sessionLabels[type]} · {form.start_time}–{clock(minutes(form.start_time) + Number(form.duration_minutes))}</strong>
          <span>Full time per section · Instructor workload {formatMinutes(Number(form.duration_minutes))}</span>
        </div>
        {!validLength && <p role="alert">Enter at least {minimumMinutes} whole minutes.</p>}
        {original && !sessionId && <p>Keep the original meeting’s instructor, room, component and interval to convert it.</p>}
        <h3>Participating sections</h3>
        {members.map((p, i) => <Participant key={i} entry={p} form={form} type={type} initial={initial}
          choices={choices} rooms={rooms} update={entry => changeMember(i, entry)}
          canRemove={members.length > (sessionId ? 1 : 2)}
          remove={() => { setMembers(members.filter((_, j) => i !== j)); setActive(0) }} />)}
        <button type="button" onClick={() => { setActive(members.length); setMembers([...members, member(0, 0)]) }}>+ Add section</button>
        {members.length === 1 && <p role="note">The remaining section will keep its meeting as an independent class.</p>}
        <div className="meeting-actions">
          <button type="submit" disabled={!validLength}>Review shared schedule</button>
          <button type="button" onClick={onCancel}>Cancel</button>
          {sessionId && <button className="delete-meeting" type="button"
            onClick={() => setReview({ session_id: sessionId, delete: true })}>Delete Shared Session</button>}
        </div>
        <label>Check availability for <select value={active} onChange={e => setActive(Number(e.target.value))}>
          {members.map((m, i) => <option key={i} value={i}>{choices.find(c => c.id === m.curriculum_subject)?.section || 'Select a section'}</option>)}
        </select></label>
        {Boolean(selected?.curriculum_subject) && <MemberGrid key={selected.curriculum_subject} entry={selected}
          form={form} type={type} sessionId={sessionId} update={edit} />}
      </form>}
      {review && <SharedReview payload={review} getCsrfToken={getCsrfToken} onCancel={() => setReview(null)} onSaved={onSaved} />}
    </section>
  )
}

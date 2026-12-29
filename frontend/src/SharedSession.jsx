import { useEffect, useRef, useState } from 'react'
import { clock, days, findConflicts, minutes, useAvailability } from './availability'
import AvailabilityGrid, { ConflictNotice } from './AvailabilityGrid'
import { DirectorLoading } from './DirectorWorkspace'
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


function AssignmentTable({ rows }) {
  return (
    <div className="group-table-wrap">
      <table>
        <thead><tr><th>Section</th><th>Subject</th><th>Classroom</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.curriculum_subject}>
          <td>{row.section}</td><td>{row.code} · {row.component}</td><td>{row.room_name}
            {rows.some(r => r.day !== row.day || r.start !== row.start || r.end !== row.end || r.instructor !== row.instructor)
              && <div>{row.teacher} · {row.day} · {row.start}–{row.end}</div>}
          </td>
        </tr>)}</tbody>
      </table>
    </div>
  )
}

export function SharedReview({ payload, getCsrfToken, onCancel, onSaved }) {
  const dialog = useRef(null)
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const sending = useRef(false)
  const serialized = JSON.stringify(payload)
  const token = getCsrfToken()
  useEffect(() => {
    const controller = new AbortController()
    const node = dialog.current
    node.showModal()
    request(root + 'preview/', token, JSON.parse(serialized), 'POST', controller.signal)
      .then(result => { if (!controller.signal.aborted) setPreview(result) })
      .catch(e => { if (!controller.signal.aborted) setError(e.message) })
    return () => { controller.abort(); node.close() }
  }, [serialized, token])

  async function confirm() {
    if (!preview || sending.current || error) return
    sending.current=true
    setSaving(true)
    try {
      const url = payload.session_id ? root + payload.session_id + '/' : root
      const method = payload.delete ? 'DELETE' : payload.session_id ? 'PATCH' : 'POST'
      await request(url, token, { confirmation: preview.confirmation }, method)
      await onSaved()
    } catch (e) {
      setError(e.message)
      sending.current=false
      setSaving(false)
    }
  }

  const review = preview?.review
  const rotating = payload.session_type === 'rotating'
  const dissolve = payload.participants?.length === 1
  const title = payload.delete ? 'Delete Shared Session' : dissolve ? 'Return to an independent meeting'
    : rotating ? 'Instructor Assigned to Multiple Rooms' : 'Confirm Combined Class'
  const action = payload.delete ? 'Delete Shared Session' : dissolve ? 'Confirm Removal'
    : rotating ? 'Authorize Shared Schedule' : 'Confirm Combined Class'
  const message = payload.delete ? 'Delete all the meetings listed below? This cannot be undone.'
    : dissolve ? 'Remove the other sections and keep the remaining meeting as an independent class?'
      : !review?.before.length ? 'Review all participating sections, classrooms and hours before authorizing this schedule.'
      : rotating ? 'This instructor is already scheduled in another classroom during this time. Are you sure you want to assign this instructor to multiple classrooms simultaneously?'
        : 'This instructor is already scheduled in the same classroom during this time. Would you like to combine these sections into one shared class?'
  return (
    <dialog ref={dialog} className="share-review" aria-labelledby="review-title"
      onCancel={e => { e.preventDefault(); if (!saving) onCancel() }}>
      <h2 id="review-title">{title}</h2>
      {error && <p role="alert">{error}</p>}
      {!review && !error && <DirectorLoading>Checking all sections and rooms…</DirectorLoading>}
      {review && <>
        <p>{message}</p>
        {['before', 'after'].map(key => {
          const row = review[key][0]
          const type = key === 'before' ? review.previous_type : review.session_type
          return row && <section key={key}>
            <h3>{key === 'before' ? 'Currently scheduled' : 'Proposed schedule'} · {sessionLabels[type] || 'Independent'}</h3>
            <p>{row.teacher} · {row.day} · {row.start}–{row.end}</p>
            <AssignmentTable rows={review[key]} />
          </section>
        })}
      </>}
      <div className="meeting-actions">
        <button type="button" disabled={saving} onClick={onCancel}>Cancel</button>
        {review && <button type="button" className={payload.delete || dissolve ? 'delete-meeting' : 'authorize'}
          onClick={confirm} disabled={saving || Boolean(error)}>{action}</button>}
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
      <button type="button" className="danger" disabled={!canRemove} title={!canRemove ? 'Keep the minimum number of participants.' : undefined} onClick={remove}>Remove section</button>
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
  if (!availability.data) return <DirectorLoading grid>Checking availability…</DirectorLoading>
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
      setChoices(sections.flatMap(s => s.curriculum_subjects.map(item => ({ ...item, section: s.name, status: s.status }))))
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

  const published = choices.filter(s => s.status === 'Published' &&
    initial.some(m => m.curriculum_subject === s.id))
  if (published.length) return (
    <section className="share-editor" aria-label="Shared session editor">
      <h2>Shared session is read-only</h2>
      <p role="alert">Unpublish {published.map(s => s.section).join(', ')} before changing this shared session.</p>
      <button type="button" onClick={onCancel}>Back to meeting</button>
    </section>
  )

  const eligible = choices.filter(s => initial.some(m => m.curriculum_subject === s.id) ||
    (s[form.component.toLowerCase()+'_instructor'] === Number(form.instructor) && s.status === 'Draft'))
  const selected = members[active]
  const validLength = validDuration(form.duration_minutes)
  return (
    <section className="share-editor" aria-label="Shared session editor">
      <h2>{sessionId ? 'Edit Shared Session' : 'Create Shared Session'}</h2>
      {!members.length && !error && <DirectorLoading fields>Loading shared session…</DirectorLoading>}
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
          <label>Instructor<select aria-label="Instructor" required disabled={!!draft.instructor} value={form.instructor} onChange={e => edit({ instructor: e.target.value })}>
            <option value="">Choose instructor</option>
            {teachers.filter(t => t.is_active).map(t => <option key={t.id} value={t.id}>{t.first_name} {t.last_name}</option>)}
          </select></label>
          {type === 'combined' && <RoomField rooms={rooms} value={form.room} change={room => edit({ room })} />}
          <label>Component<select disabled={!!draft.component} value={form.component} onChange={e => edit({ component: e.target.value })}>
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
        <p>To add a section, assign this instructor to its {form.component} component in Step 3 first.</p>
        {members.map((p, i) => <Participant key={i} entry={p} form={form} type={type} initial={initial}
          choices={eligible} rooms={rooms} update={entry => changeMember(i, entry)}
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

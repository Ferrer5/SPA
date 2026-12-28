import { Fragment, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { CalendarIcon, CheckIcon, UsersIcon } from './icons'
import ScheduleDialog from './ScheduleDialog'
import MeetingEditor from './MeetingEditor'

function duration(hours) {
  if (!Number.isFinite(hours)) return 'Unavailable'
  const minutes = Math.round(hours * 60)
  const whole = Math.floor(minutes / 60)
  return [whole && whole + (whole === 1 ? ' hr' : ' hrs'), minutes % 60 && minutes % 60 + ' min']
    .filter(Boolean).join(' ') || '0 min'
}

function clock(value) {
  const [hour, minute] = value.split(':')
  return (Number(hour) % 12 || 12) + ':' + minute + (Number(hour) >= 12 ? ' PM' : ' AM')
}

function Meeting({ row }) {
  const start = clock(row.start_time)
  const end = clock(row.end_time)
  const from = start.slice(-2) === end.slice(-2) ? start.slice(0, -3) : start
  return (
    <div className="checklist-meeting" data-meeting-id={row.id}>
      <span>{row.component} · {row.day.slice(0, 3)} {from}–{end} · {row.room_name || 'Room unavailable'}</span>
      <span>{row.instructor_name || 'Instructor unavailable'}
        {row.shared_session && <span className="shared-class-badge"><UsersIcon /> Shared class</span>}
      </span>
      {row.shared_session && <details className="shared-meeting-info">
        <summary>View shared session</summary>
        <strong>Shared session #{row.shared_session}</strong>
        <ul>{row.shared_participants?.map(p => (
          <li key={p.id}>{p.section} · {p.code} · {p.component} · {p.room}</li>
        ))}</ul>
      </details>}
    </div>
  )
}

function Stat({ label, value, note }) {
  return (
    <div className="schedule-stat">
      <span className="schedule-stat-label">{label}</span>
      <strong className="schedule-stat-value">{value ?? '—'}</strong>
      {note && <span className="schedule-stat-note">{note}</span>}
    </div>
  )
}

const statuses = {
  complete: 'Scheduled', empty: 'Needs teacher and schedule', partial: 'Partly scheduled', invalid: 'Invalid schedule',
}

function unitLabel(item) {
  const units = Number.isFinite(item.copied_lec_units) && Number.isFinite(item.copied_lab_units)
    ? item.copied_lec_units + item.copied_lab_units : null
  return units === null ? 'Units unavailable' : units + (units === 1 ? ' unit' : ' units')
}

function SubjectCard({ item, disabled, expanded, onOpen }) {
  const state = item.schedule_state
  const complete = state === 'complete'
  const requirements = [unitLabel(item)]
  if (item.copied_lec_hours !== 0) requirements.push('LEC ' + duration(item.copied_lec_hours))
  if (item.copied_lab_hours !== 0) requirements.push('LAB ' + duration(item.copied_lab_hours))
  return (
    <article className={'schedule-subject-card' + (complete ? '' : ' needs')} aria-labelledby={'subject-' + item.id}>
      <div className="schedule-subject-info">
        <strong id={'subject-' + item.id}>{[item.subject_code, item.subject_title].filter(Boolean).join(' · ')}</strong>
        <small>{requirements.join(' · ')}</small>
      </div>
      <div className="schedule-meeting-details">
        {item.meetings?.map(row => <Meeting key={row.id} row={row} />)}
        {state === 'partial' && <span>Remaining LEC {duration(item.lec_remaining)} · LAB {duration(item.lab_remaining)}</span>}
        {state === 'invalid' && <span className="field-error">{item.schedule_error || 'Review the saved schedule.'}</span>}
      </div>
      <div className="schedule-subject-actions">
        <button type="button" className={complete ? 'wizard-button secondary' : 'schedule-assign-button'}
          disabled={disabled} aria-haspopup="dialog" aria-expanded={expanded} aria-describedby={'subject-' + item.id} onClick={onOpen}>
          <CalendarIcon />
          {complete ? 'Edit schedule' : state === 'invalid' ? 'Review schedule' : 'Select the Teacher and Schedule'}
        </button>
        <span className={complete ? 'checklist-complete' : 'checklist-needed'}>
          {complete && <CheckIcon />}{statuses[state] ?? 'Readiness unavailable'}
        </span>
      </div>
    </article>
  )
}

function ready(data) {
  return data?.schedule_ready === true && data.schedule_state === 'complete' &&
    data.subject_count > 0 && data.subject_count === data.scheduled_subject_count &&
    data.subject_count === data.curriculum_subjects?.length &&
    data.curriculum_subjects.every(item => item.schedule_state === 'complete')
}

function ScheduleSummary({ data }) {
  const fields = [
    ['Curriculum', data.name],
    ['School year', data.school_year_name],
    ['Semester', data.semester_label || (data.semester_term === '1' ? '1st Semester' : data.semester_term === '2' ? '2nd Semester' : 'Term '+data.semester_term)],
    ['Class type', data.class_type_name],
    ['Subjects', data.scheduled_subject_count + ' of ' + data.subject_count + ' scheduled'],
    ['Total units', data.total_units],
    ['Hours per week', data.hours_per_week],
    ['Preparations', data.preparations],
    ['Publication status', data.status],
  ]
  return <>
    <div className="confirm-summary">
      {fields.map(([label, value]) => (
        <div key={label} className="confirm-summary-row"><span>{label}</span><strong>{value}</strong></div>
      ))}
    </div>
    {data.status === 'Draft' && <p className="confirm-draft-note">This schedule will remain a draft until you publish it.</p>}
  </>
}

function ConfirmSchedule({ data, busy, onBack, onConfirm }) {
  const dialog = useRef(null)
  useEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])
  return (
    <dialog className="schedule-confirm-dialog" ref={dialog} aria-labelledby="confirm-title"
      onCancel={event => { event.preventDefault(); if (!busy) onBack() }}>
      <h2 id="confirm-title">Confirm schedule</h2>
      <p>Review the schedule details before continuing.</p>
      <ScheduleSummary data={data} />
      <div className="wizard-actions">
        <button className="wizard-button secondary" type="button" disabled={busy} onClick={onBack}>Back to editing</button>
        <button className="wizard-button primary" type="button" disabled={busy} onClick={onConfirm}>
          {busy ? 'Checking…' : 'Confirm and preview'}
        </button>
      </div>
    </dialog>
  )
}

function readinessFailure(data) {
  if (!data) return 'Could not revalidate the saved schedule. Refresh the checklist and retry.'
  if (!data.curriculum_subjects.length) return 'Select at least one subject before confirming.'
  const reasons = data.curriculum_subjects.filter(item => item.schedule_state !== 'complete').map(item => {
    const remaining = ['LEC', 'LAB'].filter(c => item[c.toLowerCase() + '_remaining'] > 0)
      .map(c => c + ' ' + duration(item[c.toLowerCase() + '_remaining'])).join(' and ')
    return item.subject_code + ' — ' + (item.schedule_error || (remaining ? 'Still requires ' + remaining + '.' : 'Check saved meetings.'))
  })
  return reasons.join(' ') || 'Scheduling readiness is unavailable.'
}

export default function CurriculumSchedule({
  curriculum, teachers, rooms, dayStart, getCsrfToken, guard, onEditSubjects, onRefresh, onResult, message, onClearStatus,
}) {
  const [selected, setSelected] = useState(null)
  const trigger = useRef(null)
  const editor = useRef(null)
  const [saving, setSaving] = useState(false)
  const [checking, setChecking] = useState(false)
  const [stale, setStale] = useState(false)
  const [review, setReview] = useState(null)
  const [failure, setFailure] = useState('')
  const pending = useRef(false)
  const confirmButton = useRef(null)
  const request = useRef(0)
  const busy = saving || checking
  useImperativeHandle(guard, () => ({ canLeave: () => !busy }), [busy])
  const items = curriculum.curriculum_subjects
  const total = curriculum.subject_count
  const scheduled = curriculum.scheduled_subject_count
  const known = Number.isInteger(total) && total === items.length && Number.isInteger(scheduled) &&
    scheduled >= 0 && scheduled <= total
  const percentage = known && total ? Math.round(scheduled / total * 100) : 0
  const complete = ready(curriculum) && !stale
  const missing = total - scheduled
  const summary = stale || !known ? 'Scheduling readiness is unavailable.'
    : !total ? 'Select subjects to start scheduling.'
    : complete ? 'Every subject is scheduled.'
    : !missing ? 'Review scheduling readiness.'
    : missing + (missing === 1 ? ' subject still needs' : ' subjects still need') + ' a teacher and schedule.'

  function closeSchedule() {
    if (!busy && (!editor.current || editor.current.canClose())) setSelected(null)
  }

  async function refresh(action) {
    if (pending.current) return false
    pending.current = true
    const current = ++request.current
    setChecking(true)
    setFailure('')
    onClearStatus()
    try {
      const data = await onRefresh()
      if (request.current !== current) return false
      setStale(!data)
      if (action === 'review' || action === 'confirm') {
        if (!ready(data)) {
          setReview(null)
          setFailure('Schedule confirmation failed. ' + readinessFailure(data))
        } else if (action === 'review') {
          setReview(data)
        } else {
          setReview(null)
          if (JSON.stringify(review) !== JSON.stringify(data)) {
            const changed = data.curriculum_subjects.filter(item =>
              JSON.stringify(item) !== JSON.stringify(review.curriculum_subjects.find(old => old.id === item.id)))
            const names = changed.map(item => item.subject_code).join(', ')
            setFailure('The saved schedule changed' + (names ? ' for ' + names : '') + '. Review it again before confirming.')
          } else {
            onResult()
          }
        }
      }
      return Boolean(data)
    } catch {
      if (request.current === current) {
        setStale(true)
        setReview(null)
        setFailure(readinessFailure(null))
      }
      return false
    } finally {
      pending.current = false
      if (request.current === current) setChecking(false)
    }
  }

  return (
    <>
      <div className="schedule-stats">
        <Stat label="Total Units" value={curriculum.total_units} />
        <Stat label="Hours Per Week" value={curriculum.hours_per_week} note="Based on saved subject requirements" />
        <Stat label="Preparations" value={curriculum.preparations} note="Counted automatically" />
        <Stat label="Scheduled" value={known ? scheduled + ' of ' + total : null} />
      </div>
      <div className="schedule-progress" role="progressbar" aria-label="Subjects scheduled"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={known && !stale ? percentage : undefined}>
        <div className="schedule-progress-fill" style={{ width: percentage + '%' }} />
      </div>
      <div className="schedule-subject-list">
        {items.map(item => (
          <Fragment key={item.id}>
            <SubjectCard item={item} disabled={busy} expanded={selected === item.id} onOpen={event => {
              trigger.current = event.currentTarget
              setSelected(item.id)
              setFailure('')
              onClearStatus()
            }} />
            {selected === item.id && (
              <ScheduleDialog trigger={trigger} busy={busy} onClose={closeSchedule}
                subtitle={[curriculum.name, [item.subject_code, item.subject_title].filter(Boolean).join(' '),
                  unitLabel(item)].join(' · ')}>
                <MeetingEditor editorRef={editor} onClose={closeSchedule} subject={item} semester={curriculum.semester} dayStart={dayStart}
                  teachers={teachers} rooms={rooms} getCsrfToken={getCsrfToken} onClearStatus={onClearStatus}
                  onSaving={setSaving} onUncertain={() => setStale(true)} onRefresh={() => refresh('meeting')} />
              </ScheduleDialog>
            )}
          </Fragment>
        ))}
      </div>
      <div className="schedule-footer">
        <div className="schedule-footer-message" role="status">{summary}</div>
        <div className="schedule-footer-actions">
          <button type="button" disabled={busy} className="wizard-button secondary" onClick={onEditSubjects}>Edit subjects</button>
          <button ref={confirmButton} type="button" disabled={!complete || busy} className="wizard-button primary"
            onClick={() => refresh('review')}>{checking ? 'Checking…' : 'Confirm and create schedule'}</button>
        </div>
      </div>
      <p className="schedule-publication">Publication status · {curriculum.status}</p>
      {message && <p role="status">{message}</p>}
      {(stale || !known) && <button type="button" className="wizard-button secondary" disabled={busy}
        onClick={() => refresh('retry')}>Refresh schedule</button>}
      {failure && <p role="alert" className="field-error">{failure}</p>}
      {review && <ConfirmSchedule data={review} busy={busy}
        onBack={() => {
          setReview(null)
          requestAnimationFrame(() => confirmButton.current?.focus())
        }} onConfirm={() => refresh('confirm')} />}
    </>
  )
}

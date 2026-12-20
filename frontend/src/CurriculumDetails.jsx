import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { ChevronIcon, InfoIcon } from './icons'

const roles = [['maker', 'Prepared by'], ['checker', 'Certified True & Correct'], ['approver', 'Approved']]
const snapshots = roles.flatMap(([role]) => [role + '_full_name', role + '_position'])

function initialValues(curriculum, defaults, types) {
  const day = types.find(type => type.name.trim().toLowerCase() === 'day')
  const source = curriculum ?? defaults
  return {
    name: curriculum?.name ?? '',
    class_type: curriculum?.class_type ?? day?.id ?? '',
    major: curriculum?.major ?? '',
    student_count: String(curriculum?.student_count ?? ''),
    adviser: curriculum?.adviser ?? '',
    assignment: curriculum?.assignment ?? '',
    ...Object.fromEntries(snapshots.map(key => [key, source[key] ?? ''])),
  }
}

function signatoryErrors(values) {
  const errors = {}
  for (const key of snapshots) {
    const text = values[key].trim()
    if (!/\p{L}/u.test(text) || /[\p{C}\p{Z}]/u.test(text.replaceAll(' ', '')) || text.length > 200) {
      errors[key] = 'Enter a name or position containing at least one letter, up to 200 characters.'
    }
  }
  return errors
}

function Field({ label, error, children }) {
  return <label className="curriculum-field">
    {label}
    {children}
    {error}
  </label>
}

export default function CurriculumDetails({
  curriculum, defaults, semesterId, teachers, classTypes, onName, onCancel, onSaved, guard, getCsrfToken,
}) {
  const [initial] = useState(() => initialValues(curriculum, defaults, classTypes))
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [expanded, setExpanded] = useState(() => Object.keys(signatoryErrors(initial)).length > 0)
  const form = useRef(null)
  const submitting = useRef(false)
  const dirty = !saved && Object.keys(initial).some(key => values[key] !== initial[key])
  useImperativeHandle(guard, () => ({
    canLeave: () => !saving && (!dirty || window.confirm('Discard unsaved curriculum details?')),
  }), [dirty, saving])

  useEffect(() => {
    if (!dirty && !saving) return
    function warn(event) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, saving])

  function change(key, value) {
    if (key === 'name') onName(value)
    setValues(previous => ({ ...previous, [key]: value }))
    setErrors(previous => ({ ...previous, [key]: undefined, detail: undefined }))
  }

  function report(messages) {
    setErrors(messages)
    if (snapshots.some(key => messages[key])) setExpanded(true)
    requestAnimationFrame(() => {
      const first = form.current?.querySelector('[aria-invalid="true"]')
      const target = first?.querySelector('button') ?? first ?? form.current?.querySelector('[role="alert"]')
      target?.focus()
    })
  }

  async function submit(event) {
    event.preventDefault()
    if (submitting.current || saved) return
    const issues = curriculum ? {} : signatoryErrors(values)
    if (!values.name.trim()) issues.name = 'Enter a curriculum name.'
    if (!classTypes.some(type => type.id === values.class_type)) issues.class_type = 'Choose a class type.'
    if (!teachers.some(t => t.id === values.adviser && (t.is_active || t.id === curriculum?.adviser))) {
      issues.adviser = 'Choose an available teacher.'
    }
    if (!form.current.elements.student_count.validity.valid) issues.student_count = 'Enter a whole number of zero or more.'
    if (Object.keys(issues).length) return report(issues)

    const payload = { ...values, student_count: Number(values.student_count) }
    if (curriculum) snapshots.forEach(key => delete payload[key])
    const path = curriculum ? 'curricula/' + curriculum.id : 'semesters/' + semesterId + '/curricula'
    submitting.current = true
    setSaving(true)
    setErrors({})
    let confirmed = false
    try {
      const csrf = await fetch('/api/csrf/', { credentials: 'include' })
      if ([401, 403].includes(csrf.status)) return report({ detail: 'Log in again in another tab, then retry here.' })
      if (!csrf.ok) throw new Error()
      const response = await fetch('/api/management/' + path + '/', {
        method: curriculum ? 'PATCH' : 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
        body: JSON.stringify(payload),
      })
      if ([401, 403].includes(response.status)) {
        return report({ detail: 'Your session may have expired. Log in again in another tab, then retry here.' })
      }
      confirmed = response.ok
      const body = await response.json()
      if (!confirmed) {
        const messages = {}
        for (const [key, message] of Object.entries(body)) {
          messages[Object.hasOwn(values, key) ? key : 'detail'] = Array.isArray(message) ? message.join(' ') : String(message)
        }
        return report(Object.keys(messages).length ? messages : { detail: 'Could not save curriculum details.' })
      }
      if (!body.id || body.semester !== semesterId || !Array.isArray(body.curriculum_subjects)) throw new Error()
      onSaved(body)
    } catch {
      setSaved(confirmed)
      report({ detail: confirmed
        ? 'Saved. Return to the semester and open the curriculum to continue.'
        : 'Could not confirm the save. Check your connection and the semester before retrying.' })
    } finally {
      submitting.current = confirmed
      setSaving(false)
    }
  }

  function feedback(key) {
    return errors[key] && <span className="field-error" id={key + '-error'}>{errors[key]}</span>
  }

  function validation(key) {
    return errors[key] ? { 'aria-invalid': true, 'aria-describedby': key + '-error' } : {}
  }

  function input(key, label, placeholder) {
    const count = key === 'student_count'
    const snapshot = snapshots.includes(key)
    return <Field label={label} error={feedback(key)}>
      <input name={key} placeholder={placeholder} type={count ? 'number' : 'text'}
        {...(count ? { min: 0, step: 1 } : { maxLength: key === 'name' ? 100 : 200 })}
        required={count || key === 'name' || (snapshot && !curriculum)} readOnly={snapshot && !!curriculum}
        value={values[key]} onChange={event => change(key, event.target.value)} {...validation(key)} />
    </Field>
  }

  return (
    <form ref={form} onSubmit={submit} noValidate>
      {curriculum?.status === 'Published' && <p>Saved changes will appear on the published curriculum.</p>}
      <fieldset className="wizard-fields" disabled={saving || saved}>
        <div className="curriculum-details-grid">
          {input('name', 'Curriculum name', 'e.g. BSIT-2A')}
          <div className="curriculum-field">
            <span id="type-label">Class type</span>
            <div role="group" aria-labelledby="type-label" className="class-type-switch"
              tabIndex={-1} {...validation('class_type')}>
              {classTypes.map(type => (
                <button type="button" key={type.id} aria-pressed={values.class_type === type.id}
                  onClick={() => change('class_type', type.id)}>{type.name}</button>
              ))}
            </div>
            {feedback('class_type')}
          </div>
          {input('major', 'Major', 'e.g. Information Technology')}
          {input('student_count', 'Number of students', 'e.g. 40')}
          <Field label="Adviser" error={feedback('adviser')}>
            <select name="adviser" required value={values.adviser} {...validation('adviser')}
              onChange={event => change('adviser', Number(event.target.value) || '')}>
              <option value="">Choose a teacher</option>
              {teachers.filter(t => t.is_active || t.id === curriculum?.adviser).map(t => (
                <option key={t.id} value={t.id} disabled={!t.is_active}>
                  {[t.first_name, t.middle_initial, t.last_name].filter(Boolean).join(' ')}{!t.is_active && ' (inactive)'}
                </option>
              ))}
            </select>
          </Field>
          {input('assignment', 'Assignment', 'e.g. Ground and Classroom Cleaning')}
        </div>
        <p className="preparations-note"><InfoIcon />
          No. of preparations is counted for you from the subjects you pick next, so you do not need to enter it.
        </p>
        <details className="signatory-panel" open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
          <summary>Signatories</summary>
          {roles.map(([role, label]) => (
            <fieldset key={role}>
              <legend>{label}</legend>
              {input(role + '_full_name', 'Full name')}
              {input(role + '_position', 'Position')}
            </fieldset>
          ))}
        </details>
      </fieldset>
      {errors.detail && <p tabIndex={-1} className="field-error" role="alert">{errors.detail}</p>}
      <div className="wizard-actions">
        <button className="wizard-button secondary" type="button" onClick={onCancel} disabled={saving}>
          {saved ? 'Return to semester' : 'Cancel'}
        </button>
        <button className="wizard-button primary" type="submit" disabled={saving || saved}>
          {saving ? 'Saving…' : 'Next: choose subjects'} <ChevronIcon />
        </button>
      </div>
    </form>
  )
}

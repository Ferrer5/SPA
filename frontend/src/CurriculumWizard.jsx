import { useEffect, useState } from 'react'
import { CheckIcon } from './icons'
import CurriculumSchedule from './CurriculumSchedule'
import CurriculumSubjects from './CurriculumSubjects'
import CurriculumDetails from './CurriculumDetails'

const steps = ['Details', 'Subjects', 'Teacher & Schedule']

function Progress({ current }) {
  return (
    <ol className="wizard-stepper" aria-label="Curriculum creation progress">
      {steps.map((label, index) => (
        <li key={label} className={'wizard-step ' + (index === current ? 'active' : index < current ? 'completed' : '')}
          aria-current={index === current ? 'step' : undefined}>
          <span className="step-circle">{index < current ? <CheckIcon /> : index + 1}</span>
          <span>{label}</span>
          {index < steps.length - 1 && <span className="step-connector" />}
        </li>
      ))}
    </ol>
  )
}

function NewDetails(props) {
  const [defaults, setDefaults] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch('/api/management/signatory-defaults/', {
          credentials: 'include', signal: controller.signal,
        })
        if (!response.ok) throw new Error()
        setDefaults(await response.json())
      } catch {
        if (controller.signal.aborted) return
        setError('Signatory defaults unavailable. Check your login or enter the names and positions below.')
        setDefaults({})
      }
    }
    load()
    return () => controller.abort()
  }, [])
  if (!defaults) return <p role="status">Loading signatories…</p>
  return <>
    {error && <p role="alert">{error}</p>}
    <CurriculumDetails {...props} defaults={defaults} />
  </>
}

export default function CurriculumWizard({ year, semester, navigate, current, curriculum, subjects, onBack, onConfirmed, ...props }) {
  const [name, setName] = useState(curriculum?.name ?? '')
  const term = semester.label || (semester.term === '1' ? '1st Semester' : semester.term === '2' ? '2nd Semester' : 'Term '+semester.term)
  const Details = curriculum ? CurriculumDetails : NewDetails
  return (
    <div className="curriculum-wizard">
      <nav className="breadcrumbs academic-crumbs" aria-label="Breadcrumb">
        Director / <button type="button" onClick={() => navigate('director')}>School Years</button> /{' '}
        <button type="button" onClick={() => navigate('schoolyear')}>{year.name}</button> / {curriculum?.name ?? 'New curriculum'}
      </nav>
      {current === 2 ? <>
        <h1 className="schedule-heading">{[curriculum.name, curriculum.program_title].filter(Boolean).join(' · ')}</h1>
        <div className="schedule-metadata">
          {curriculum.student_count != null && <span>{curriculum.student_count} students</span>}
          {curriculum.major && <span>Major: {curriculum.major}</span>}
          {curriculum.assignment && <span>Assignment: {curriculum.assignment}</span>}
          {curriculum.adviser_name && <span>Adviser: {curriculum.adviser_name}</span>}
        </div>
      </> : <h1 className="curriculum-heading">{(current ? curriculum.name : name.trim()) || 'New curriculum'} · {term}</h1>}
      <Progress current={current} />
      {current === 2 && <CurriculumSchedule curriculum={curriculum} {...props} />}
      {current === 0 && <Details {...props} curriculum={curriculum} semesterId={semester.id}
        onName={setName} onCancel={() => navigate('schoolyear')} />}
      {current === 1 && <CurriculumSubjects curriculum={curriculum} subjects={subjects}
        guard={props.guard} getCsrfToken={props.getCsrfToken} onBack={onBack} onConfirmed={onConfirmed} />}
    </div>
  )
}

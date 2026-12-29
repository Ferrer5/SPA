import { useEffect, useRef, useState } from 'react'
import { request, teacherName } from './actionClient'
import { directorData } from './managementResponses'
import { components, duration, firstIncomplete, progress, readyToPublish, roles, signed, steps, syncSubjects } from './curriculumFlow'
import SubjectPicker from './SubjectPicker'
import CurriculumInstructors from './CurriculumInstructors'
import PlotSchedule from './PlotSchedule'

function Details({ section, programs, teachers, classTypes, defaults, form, onChange, readonly }) {
  const value = key => {
    const saved = section?.[key]
    if (!readonly && !saved && defaults[key]) return defaults[key]
    return saved ?? ''
  }
  return <>
    <h2>Curriculum details</h2>
    <form ref={form} onChange={onChange} onInvalid={e => { if (e.target.closest('details')) e.target.closest('details').open = true }} onSubmit={e => e.preventDefault()}>
      <fieldset className="flow-fields" disabled={readonly}>
        <label>Curriculum name<input name="name" required maxLength={100} defaultValue={value('name')} placeholder="BSIT 1-A"/></label>
        <label>Program<select aria-label="Program" name="program" defaultValue={value('program')}>
          <option value="">Unassigned</option>
          {programs.map(p => <option key={p.id} value={p.id}>{p.program_code} — {p.program_title}</option>)}
        </select></label>
        <label>Major<input name="major" maxLength={200} defaultValue={value('major')}/></label>
        <label>Students<input name="student_count" required type="number" min="0" defaultValue={value('student_count')}/></label>
        <label>Class type<select aria-label="Class type" name="class_type" required defaultValue={value('class_type')}>
          <option value="">Choose class type</option>
          {classTypes.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
        <label>Adviser<select aria-label="Adviser" name="adviser" required defaultValue={value('adviser')}>
          <option value="">Choose adviser</option>
          {teachers.filter(t => t.is_active || section?.adviser === t.id).map(t =>
            <option key={t.id} value={t.id}>{teacherName(t)}</option>)}
        </select></label>
        <label>Assignment<input name="assignment" maxLength={200} defaultValue={value('assignment')}/></label>
      </fieldset>
      <details open={!signed(section || defaults)}>
        <summary>Schedule signatories</summary>
        <p>These names and positions will appear on the official schedule.</p>
        {roles.map(([role,title]) => <fieldset className="flow-fields signatures" key={role} disabled={readonly}>
          <legend>{title}</legend>
          {['full_name','position'].map(field => {
            const key = role+'_'+field
            return <label key={field}>{field === 'full_name' ? 'Full name' : 'Position'}
              <input required name={key} defaultValue={value(key)} maxLength={200}/>
            </label>
          })}
        </fieldset>)}
      </details>
    </form>
  </>
}

function Review({ section, rows, go, action, refresh, busy, publishable }) {
  const stats = progress(rows)
  const problems = section.curriculum_subjects.filter(s => s.schedule_error)
  const checks = [
    [signed(section), 'Details and schedule signatories',0],
    [!!rows.length, section.subject_count+' subjects · '+section.total_units+' units',1],
    [rows.length && stats.assigned === rows.length, stats.assigned+' of '+rows.length+' components assigned',2],
    [rows.length && rows.every(r => r.left === 0), duration(stats.booked)+' of '+duration(stats.required)+' scheduled',3],
    [!problems.length && stats.booked > 0, 'Meeting times, breaks and booking conflicts',3],
  ]
  return <>
    <div className="flow-heading"><h2>{section.status === 'Published' ? 'Published schedule' : publishable ? 'Ready to publish' : 'Review schedule'}</h2>
      <button className="secondary" disabled={busy} onClick={() => refresh('Schedule checks updated.')}>Recheck</button>
    </div>
    <p>{section.class_type_name} · {section.student_count} students · Adviser {section.adviser_name}</p>
    <ul className="review-list">{checks.map(([ok,title,index]) => <li key={title}>
      <span className={ok ? 'check-pass' : 'check-review'}>{ok ? 'Pass' : 'Review'}</span>
      <span>{title}</span><button className="flow-link" disabled={busy} onClick={() => go(index)}>{steps[index]}</button>
    </li>)}</ul>
    {problems.map(s => <p role="alert" key={s.id}>{s.subject_code} · {s.schedule_error}</p>)}
    <div className="flow-tools">
      <button className="secondary" disabled={busy} onClick={() => action('print')}>Preview / Print</button>
      <button className="secondary" disabled={busy} onClick={() => action('validate')}>View checks by subject</button>
    </div>
  </>
}

export default function CurriculumWorkspace({ section, entryStep, semesterId, termYear, term, locked, signatoryDefaults,
  programs, subjects, setSubjects, teachers, rooms, classTypes, loadSignatoryDefaults, dirtyRef, savingRef, onSaved,
  getCsrfToken, feedback, notify, showAction, exit }) {
  const readonly = locked || section?.status === 'Published'
  const [step,setStep] = useState(() => {
    if (readonly) return 4
    if (entryStep == null) return firstIncomplete(section)
    if (entryStep >= 2 && !section?.curriculum_subjects.length) return 1
    if (entryStep === 3 && !components(section).length) return 1
    if (entryStep === 3 && components(section).some(r => !r.instructor)) return 2
    return entryStep
  })
  const [config,setConfig] = useState(null)
  const [retry,setRetry] = useState(0)
  const [picks,setPicks] = useState(null)
  const [edits,setEdits] = useState({})
  const [changed,setChanged] = useState(false)
  const [busy,setBusy] = useState(false)
  const form = useRef(null)
  const heading = useRef(null)
  const picked = picks ?? section?.curriculum_subjects.map(i => i.subject) ?? []
  const rows = components(section,edits)
  const assigned = rows.length > 0 && rows.every(r => r.instructor)
  const publishable = !!section && readyToPublish(section)
  const shift = classTypes.find(s => s.id === section?.class_type)
  const action = key => showAction('curricula',key,[section])
  useEffect(() => {
    const controller = new AbortController()
    Promise.all(['scheduling-settings','break-periods'].map(path => directorData(path,controller.signal)))
      .then(([rates,breaks]) => {if (!controller.signal.aborted) setConfig({rates,breaks})})
      .catch(() => {if (!controller.signal.aborted) setConfig(false)})
    return () => controller.abort()
  },[retry])
  useEffect(() => {
    heading.current.focus({preventScroll:true})
    window.scrollTo(0,0)
  },[step])
  function mark(value) {
    dirtyRef.current=value
    setChanged(value)
    notify('')
  }
  function lock(value) {
    savingRef.current=value
    setBusy(value)
  }
  async function refresh(message) {
    if (busy) return false
    lock(true)
    try {
      onSaved(await request('curricula/'+section.id+'/'))
      if (message) notify(message,true)
      return true
    } catch (error) {
      notify('Reopen the curriculum to refresh. '+error.message)
      return false
    } finally {lock(false)}
  }
  async function persist() {
    const url = 'semesters/'+semesterId+'/curricula/'
    if (step === 0) {
      const fields = Object.fromEntries(new FormData(form.current))
      fields.program ||= null
      if (!section) return request(url,'POST',fields)
      await request('actions/curricula/','POST',{action:'details',ids:[section.id],digest:section.schedule_digest,...fields})
    }
    if (step === 1) return syncSubjects(section,picked)
    if (step === 2) {
      const assignments = {}
      for (const row of rows) {
        if (Object.hasOwn(edits,row.key)) {
          assignments[row.item.id] ||= {}
          assignments[row.item.id][row.kind] = row.instructor
        }
      }
      await request('actions/curricula/','POST',{action:'instructors',ids:[section.id],digest:section.schedule_digest,assignments})
    }
    return request('curricula/'+section.id+'/')
  }
  async function go(next) {
    if (savingRef.current) return
    const stay = step === next
    notify('')
    if (!readonly && step <= 2 && (changed || !section || (step === 0 && !signed(section)))) {
      if (step === 0 && !form.current.reportValidity()) return
      if (step === 1 && !picked.length && !stay) {
        if (next !== 0 || !window.confirm('Discard the empty selection and return to details?')) return
        setPicks(null)
        mark(false)
        setStep(0)
        return
      }
      lock(true)
      try {
        const saved = await persist()
        if (!saved) return
        onSaved(saved)
        setPicks(null)
        setEdits({})
        mark(false)
        if (step === 0) loadSignatoryDefaults().catch(() => notify('Draft saved. Reopen the workspace to refresh signatory defaults.'))
        if (step === 2 && next === 3 && components(saved).some(r => !r.instructor)) {
          notify('Finish assigning instructors before plotting.')
          return
        }
        notify('Draft saved.',true)
      } catch (error) {
        notify(error.message)
        heading.current.scrollIntoView({block:'start'})
        return
      } finally {lock(false)}
    } else if (next === 4 && !stay && !await refresh()) return
    if (next === 3 && !readonly && !assigned) {
      notify('Assign every required component before plotting.')
      setStep(section.curriculum_subjects.length ? 2 : 1)
    } else if (!stay) setStep(next)
  }
  const reachable = index => {
    if (readonly || index <= step) return true
    if (step === 0) return index === 1 || (section && !changed && (index === 2 ? !!picked.length : assigned))
    if (step === 1) return index === 2 ? !!picked.length : !changed && assigned
    if (step === 2) return assigned && index === 3
    return true
  }
  const canAdvance = reachable(step+1)
  return <section className="director-main flow">
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <button onClick={exit} disabled={busy}>Curriculums</button> / {termYear?.name} · {term?.label}
    </nav>
    <div className="flow-heading">
      <h1 ref={heading} tabIndex={-1}>{section?.name || 'New curriculum'}</h1>
      <span className="record-status" data-status={section?.status}>{section?.status || 'New draft'}</span>
    </div>
    <nav aria-label="Curriculum steps" className="flow-steps">
      {steps.map((title,index) => <button key={title} disabled={busy || !reachable(index)}
        aria-current={step === index ? 'step' : undefined} onClick={() => index !== step && go(index)}>
        <span>{index+1}</span>{title}
      </button>)}
    </nav>
    {feedback}
    {readonly && <p>{locked ? 'This year is read-only.' : 'Unpublish this schedule to make changes.'}</p>}
    <fieldset className="flow-stage" disabled={busy}>
      {step === 0 && <Details {...{section,programs,teachers,classTypes,form,readonly}} defaults={signatoryDefaults}
        onChange={() => mark(true)}/>}
      {(step === 1 || step === 3) && !config && (config === false ?
        <p role="alert">Settings unavailable. <button onClick={() => {setConfig(null);setRetry(retry+1)}}>Retry</button></p> :
        <p role="status">Loading campus settings…</p>)}
      {step === 1 && config && <SubjectPicker {...{section,subjects,setSubjects,picked,readonly,notify,dirtyRef}}
        rates={config.rates} change={ids => {
          setPicks(ids)
          mark(ids.length !== section.curriculum_subjects.length || section.curriculum_subjects.some(i => !ids.includes(i.subject)))
        }}/>}
      {step === 1 && !readonly && !picked.length && <p role="status">{changed ?
        'Save the draft to review removing all subjects, or select subjects to continue.' :
        'Choose at least one subject to continue.'}</p>}
      {step === 2 && <CurriculumInstructors {...{section,teachers,rows,readonly}} assign={(keys,value) => {
        const next = {...edits}
        for (const key of keys) {
          const row = rows.find(r => r.key === key)
          if (row.item[row.kind+'_instructor'] === value) delete next[key]
          else next[key]=value
        }
        setEdits(next)
        mark(!!Object.keys(next).length)
      }}/>}
      {step === 3 && config && shift && <PlotSchedule {...{section,rows,shift,teachers,rooms,dirtyRef,savingRef,notify,refresh,getCsrfToken}}
        readonly={readonly || !assigned} breaks={config.breaks.filter(b => b.class_type === section.class_type)}/>}
      {step === 4 && <Review {...{section,rows,go,action,refresh,busy,publishable}}/>}
    </fieldset>
    <footer className="flow-footer">
      <button className="secondary" disabled={busy} onClick={step === 0 ? exit : () => go(step-1)}>{step === 0 ? 'Cancel' : changed && (step !== 1 || picked.length) ? 'Save & back' : 'Back'}</button>
      <span role="status">{busy ? 'Working…' : changed ? 'Unsaved changes' : !readonly && section ? 'Saved' : ''}</span>
      {!readonly && step <= 2 && <button className="secondary" onClick={() => go(step)}
        disabled={busy || (!changed && !!section && !(step === 0 && !signed(section)))}>Save draft</button>}
      {step < 4 && <button className="primary" disabled={busy || !canAdvance} onClick={() => go(step+1)}>Next · {steps[step+1]}</button>}
      {step === 4 && !readonly && <button className="primary" disabled={!publishable || busy} onClick={() => action('publish')}>Review &amp; publish</button>}
      {step === 4 && !locked && readonly && <button className="secondary" disabled={busy} onClick={() => action('unpublish')}>Unpublish</button>}
      {step === 4 && <button className="secondary" disabled={busy} onClick={exit}>Done</button>}
    </footer>
  </section>
}

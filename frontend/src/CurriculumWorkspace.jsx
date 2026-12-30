import { useEffect, useRef, useState } from 'react'
import { request, teacherName } from './actionClient'
import { directorData } from './managementResponses'
import { components, firstIncomplete, hasSignatures, readyToPublish, roles, signed, steps, syncSubjects } from './curriculumFlow'
import SubjectPicker from './SubjectPicker'
import CurriculumInstructors from './CurriculumInstructors'
import ScheduleReview from './ScheduleReview'
import PlotSchedule from './PlotSchedule'

function Details({ section, programs, teachers, classTypes, defaults, form, onChange, readonly }) {
  const assigned = signed(defaults)
  const [useDefaults,setUseDefaults] = useState(() => assigned && (!section || roles.every(([role]) =>
    ['full_name','position'].every(key => section[role+'_'+key] === defaults[role+'_'+key]))))
  const value = key => {
    const saved = section?.[key]
    if (!readonly && !saved && defaults[key]) return defaults[key]
    return saved ?? ''
  }
  const [programId, setProgramId] = useState(value('program'))
  const selected = programs.find(p => String(p.id) === String(programId))
  return <>
    <h2>Curriculum details</h2>
    <form ref={form} onChange={onChange} onInvalid={e => { if (e.target.closest('details')) e.target.closest('details').open = true }} onSubmit={e => e.preventDefault()}>
      <fieldset className="flow-fields" disabled={readonly}>
        <label>Curriculum name<input name="name" required maxLength={100} defaultValue={value('name')} placeholder="BSIT - 1A"/></label>
        <label className="curriculum-program">Program
          <span className="program-selection">
            <select aria-label="Program" name="program" value={programId} onChange={e => setProgramId(e.target.value)}>
              <option value="">Unassigned</option>
              {programs.map(p => <option key={p.id} value={p.id}>{p.program_code} — {p.program_title}</option>)}
            </select>
            <span aria-hidden="true">{selected ? selected.program_code+' — '+selected.program_title : 'Unassigned'}</span>
          </span>
        </label>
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
        <label>Major<input name="major" maxLength={200} placeholder="Optional" defaultValue={value('major')}/></label>
        <label className="section-assignment">Assignment<input name="assignment" maxLength={200} placeholder="Optional" defaultValue={value('assignment')}/></label>
      </fieldset>
      <details open={!signed(section || defaults)}>
        <summary>Schedule signatories</summary>
        <p>Changes here affect this curriculum only. Set defaults in School Settings → Signatories.</p>
        {!readonly && assigned && <label className="ink-choice">
          <input type="checkbox" checked={useDefaults} onChange={e => {
            setUseDefaults(e.target.checked)
            if (e.target.checked) for (const [role] of roles) for (const field of ['full_name','position']) {
              const key = role+'_'+field
              form.current.elements.namedItem(key).value = defaults[key]
            }
          }}/>Use school default signatories
        </label>}
        {roles.map(([role,title]) => <fieldset className="flow-fields signatures" key={role} disabled={readonly}>
          <legend>{title}</legend>
          {['full_name','position'].map(field => {
            const key = role+'_'+field
            return <label key={field}>{field === 'full_name' ? 'Full name' : 'Position'}
              <input required name={key} readOnly={assigned && useDefaults} defaultValue={value(key)} maxLength={200}/>
            </label>
          })}
        </fieldset>)}
      </details>
    </form>
  </>
}

export default function CurriculumWorkspace({ section, entryStep, semesterId, termYear, term, locked, signatoryDefaults,
  programs, subjects, setSubjects, teachers, rooms, classTypes, loadSignatoryDefaults, dirtyRef, savingRef, onSaved,
  getCsrfToken, feedback, notify, showAction, exit }) {
  const readonly = locked || section?.status === 'Published'
  const [step,setStep] = useState(() => {
    if (readonly) return 4
    if (entryStep == null) return firstIncomplete(section)
    if (entryStep === 4) return 4
    if (entryStep >= 2 && !section?.curriculum_subjects.length) return 1
    if (entryStep === 3 && !components(section).length) return 1
    if (entryStep === 3 && components(section).some(r => !r.instructor)) return 2
    return entryStep
  })
  const [config,setConfig] = useState(null)
  const [retry,setRetry] = useState(0)
  const [picks,setPicks] = useState(null)
  const [edits,setEdits] = useState({})
  const [detailsChanged,setDetailsChanged] = useState(false)
  const [busy,setBusy] = useState(false)
  const form = useRef(null)
  const heading = useRef(null)
  const picked = picks ?? section?.curriculum_subjects.map(i => i.subject) ?? []
  const rows = components(section,edits)
  const assigned = rows.length > 0 && rows.every(r => r.instructor)
  const publishable = !!section && readyToPublish(section)
  const shift = classTypes.find(s => s.id === section?.class_type)
  const [signatureReview,setSignatureReview] = useState(null)
  const signedCopy = !!section && hasSignatures(section) && signatureReview === section.schedule_digest
  const chooseCopy = checked => setSignatureReview(checked ? section.schedule_digest : null)
  const action = key => showAction('curricula',key,[section],key === 'publish' && signedCopy)
  useEffect(() => {
    const controller = new AbortController()
    Promise.all(['scheduling-settings','break-periods'].map(path => directorData(path,controller.signal)))
      .then(([rates,breaks]) => {if (!controller.signal.aborted) setConfig({rates,breaks})})
      .catch(() => {if (!controller.signal.aborted) setConfig(false)})
    return () => controller.abort()
  },[retry])
  useEffect(() => {
    heading.current.focus({preventScroll:true})
    heading.current.closest('.director-main')?.scrollTo(0,0)
    window.scrollTo(0,0)
  },[step])
  const pendingSubjects = picks !== null
  const pendingTeachers = Object.keys(edits).length > 0
  const changed = detailsChanged || pendingSubjects || pendingTeachers
  const pending = pendingSubjects || pendingTeachers
  const needDetails = step === 0 && (!section || !signed(section) || detailsChanged)
  useEffect(() => {
    dirtyRef.current = changed
  },[changed,dirtyRef])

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

  // Back is navigation only. Save draft also commits pending edits retained
  // from a later step. After each write, use the returned version for the next.
  async function persist(all) {
    let current = section
    async function update(action,values) {
      const response = await request('actions/curricula/','POST',{
        action,ids:[current.id],digest:current.schedule_digest,...values,
      })
      return response.section
    }
    if (needDetails) {
      const fields = Object.fromEntries(new FormData(form.current))
      fields.program ||= null
      current = section ? await update('details',fields) :
        await request('semesters/'+semesterId+'/curricula/','POST',fields)
      onSaved(current)
      setDetailsChanged(false)
      loadSignatoryDefaults().catch(() => notify('Draft saved. Reopen the workspace to refresh signatory defaults.'))
    }
    if (pendingSubjects && (all || step === 1)) {
      current = await syncSubjects(current,picked)
      if (!current) return null
      onSaved(current)
      setPicks(null)
      const kept = new Set(components(current).map(r => r.key))
      setEdits(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => kept.has(key))))
    }
    if (pendingTeachers && (all || step === 2)) {
      const assignments = {}
      for (const row of components(current,edits)) {
        if (!Object.hasOwn(edits,row.key)) continue
        assignments[row.item.id] ||= {}
        assignments[row.item.id][row.kind] = row.instructor
      }
      if (Object.keys(assignments).length) {
        current = await update('instructors',{assignments})
        onSaved(current)
      }
      setEdits({})
    }
    return current
  }

  async function finishDraft() {
    if (savingRef.current) return
    lock(true)
    let verified = false
    try {
      const latest = await request('curricula/'+section.id+'/')
      onSaved(latest)
      verified = latest.status === 'Draft' && latest.schedule_digest === section.schedule_digest
      if (!verified) notify('This schedule changed. Review the updated checks.')
    } catch (err) { notify(err.message) }
    finally { lock(false) }
    if (verified) {
      exit()
      notify(section.name+' saved as a draft. Reopen it to continue.',true)
    }
  }

  async function go(next) {
    if (savingRef.current) return
    notify('')
    if (next < step || readonly) {
      setStep(next)
      return
    }
    const stay = next === step
    if (needDetails && !form.current.reportValidity()) return
    if (needDetails || (step === 1 && pendingSubjects) || (step === 2 && pendingTeachers) || (stay && pending)) {
      lock(true)
      try {
        const saved = await persist(stay)
        if (!saved) return
        if (next === 3 && components(saved).some(r => !r.instructor)) {
          notify('Finish assigning instructors before plotting.')
          return
        }
        notify('Draft saved.',true)
      } catch (error) {
        notify(error.message)
        heading.current.scrollIntoView({block:'start'})
        return
      } finally { lock(false) }
    } else if (next === 4 && !stay && !await refresh()) return
    if (!stay) setStep(next)
  }

  function blocked(index) {
    if (busy) return 'Please wait for the current request.'
    if (readonly || index <= step) return ''
    if (step === 0 && index >= 2 && pendingSubjects) return 'Review your pending subject selection first.'
    if (index > 1 && needDetails) return 'Complete Details first.'
    if (index >= 2 && !picked.length) return 'Choose at least one subject.'
    if (index >= 3 && pendingSubjects) return 'Save the selected subjects first.'
    if (index >= 3 && !assigned && step <= 2) return 'Assign every required LEC and LAB instructor first.'
    if (pendingTeachers && (index === 4 || (index === 3 && step !== 2))) return 'Save instructor assignments first.'
    return ''
  }
  const nextReason = blocked(step+1)
  const completed = [section && !needDetails && signed(section), picked.length && !pendingSubjects,
    assigned && !pendingTeachers && !pendingSubjects, section?.schedule_ready && !changed, publishable && !changed]
  const draftReason = !needDetails && !changed ? 'All changes are saved.' : ''
  return <section className="director-main flow">
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <button onClick={exit} disabled={busy}>Curriculums</button> / {termYear?.name} · {term?.label}
    </nav>
    <div className="flow-heading">
      <h1 ref={heading} tabIndex={-1}>{section?.name || 'New curriculum'}</h1>
      <span className="record-status" data-status={section?.status}>{section?.status || 'New draft'}</span>
    </div>
    <nav aria-label="Curriculum steps" className="flow-steps">
      {steps.map((title,index) => <button key={title} data-complete={!!completed[index]} aria-label={title} title={index === step ? 'Current step' : blocked(index) || undefined} disabled={!!blocked(index) || index === step}
        aria-current={step === index ? 'step' : undefined} onClick={() => index !== step && go(index)}>
        <span aria-hidden="true">{completed[index] && index !== step ? '✓' : index+1}</span>
        {title}
      </button>)}
    </nav>
    {feedback}
    {readonly && <p>{locked ? 'This year is read-only.' : 'Unpublish this schedule to make changes.'}</p>}
    <fieldset className="flow-stage" disabled={busy}>
      {step === 0 && <Details {...{section,programs,teachers,classTypes,form,readonly}} defaults={signatoryDefaults}
        onChange={() => {setDetailsChanged(true); notify('')}}/>}
      {(step === 1 || step === 3) && !config && (config === false ?
        <p role="alert">Settings unavailable. <button onClick={() => {setConfig(null);setRetry(retry+1)}}>Retry</button></p> :
        <p role="status">Loading campus settings…</p>)}
      {step === 1 && config && <SubjectPicker {...{section,subjects,setSubjects,picked,readonly,notify,dirtyRef}}
        rates={config.rates} pending={changed} change={ids => {
          setPicks(ids.length !== section.curriculum_subjects.length ||
            section.curriculum_subjects.some(i => !ids.includes(i.subject)) ? ids : null)
          notify('')
        }}/>}
      {step === 1 && !readonly && !picked.length && <p role="status">{pendingSubjects ?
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
        notify('')
      }}/>}
      {step === 3 && !readonly && !assigned && <p className="button-note">
        Plotting is unavailable until you assign the required instructors.
        <button className="flow-link" onClick={() => go(picked.length ? 2 : 1)}>Review assignments</button>
      </p>}
      {step === 3 && config && shift && <PlotSchedule {...{section,rows,shift,teachers,rooms,dirtyRef,savingRef,notify,refresh,getCsrfToken}}
        readonly={readonly || !assigned} breaks={config.breaks.filter(b => b.class_type === section.class_type)}/>}
      {step === 4 && <ScheduleReview {...{section,go,action,refresh,busy,publishable,readonly,signedCopy,chooseCopy}}/>}
    </fieldset>
    <footer className={step === 4 ? "flow-footer review-footer" : "flow-footer"}>
      <button className="secondary" disabled={busy} onClick={step === 0 ? exit : () => go(step-1)}>{step === 0 ? 'Cancel' : 'Back'}</button>
      <span role="status">{busy ? 'Working…' : changed ? 'Unsaved changes' : !readonly && section ? 'Saved' : ''}</span>
      {!readonly && step <= 2 && <button className="secondary" onClick={() => go(step)}
        title={draftReason || undefined} disabled={busy || !!draftReason}>Save draft</button>}
      {step >= 3 && !readonly && <button className="secondary" disabled={busy} onClick={finishDraft}>Save draft</button>}
      {step < 4 && <button className="primary" title={nextReason || undefined} disabled={!!nextReason}
        onClick={() => go(step+1)}>Next · {steps[step+1]}</button>}
      {step === 4 && !readonly &&
        <button className="primary" aria-describedby={!publishable ? 'publication-help' : undefined}
          disabled={!publishable || busy} onClick={() => action('publish')}>Publish schedule</button>}
      {step === 4 && !locked && readonly && <button className="danger" disabled={busy} onClick={() => action('unpublish')}>Unpublish</button>}
      {step === 4 && readonly && <button className="secondary" disabled={busy} onClick={exit}>Close</button>}
      {!busy && step < 4 && nextReason && <small className="button-note">{nextReason}</small>}
    </footer>
  </section>
}

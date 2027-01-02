import { useEffect, useRef, useState } from 'react'
import { request, teacherLabel } from './actionClient'
import { directorData } from './managementResponses'
import { matchesRoomChange, sectionRooms } from './roomReview'
import { components, firstIncomplete, hasSignatures, readyToPublish, roles, signed, steps, saveDraft } from './curriculumFlow'
import SubjectPicker from './SubjectPicker'
import CurriculumInstructors from './CurriculumInstructors'
import ScheduleReview from './ScheduleReview'
import PlotSchedule from './PlotSchedule'

async function loadRules(signal) {
  const [rates,breaks,shifts] = await Promise.all(
    ['scheduling-settings','break-periods','class-types'].map(path => directorData(path,signal)))
  return {rates,breaks,shifts}
}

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
  const options = section?.status === 'Published' && section.program ?
    [{id:section.program, program_code:section.program_code, program_title:section.program_title}] : programs
  const selected = options.find(p => String(p.id) === String(programId))
  return <>
    <h2>Curriculum details</h2>
    <form ref={form} onChange={onChange} onInvalid={e => { if (e.target.closest('details')) e.target.closest('details').open = true }} onSubmit={e => e.preventDefault()}>
      <fieldset className="flow-fields" disabled={readonly}>
        <label>Curriculum name<input name="name" required maxLength={100} defaultValue={value('name')} placeholder="BSIT - 1A"/></label>
        <label className="curriculum-program">Program
          <span className="program-selection">
            <select aria-label="Program" name="program" value={programId} onChange={e => setProgramId(e.target.value)}>
              <option value="">Unassigned</option>
              {options.map(p => <option key={p.id} value={p.id}>{p.program_code} — {p.program_title}</option>)}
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
            <option key={t.id} value={t.id}>{teacherLabel(t,teachers)}</option>)}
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
  programs, subjects, setSubjects, teachers:liveTeachers, rooms:roomOptions, setRooms, classTypes:initialTypes, loadSignatoryDefaults, dirtyRef, savingRef, onSaved,
  getCsrfToken, feedback, notify, showAction, exit }) {
  const readonly = locked || section?.status === 'Published'
  const teachers = section?.published_teacher_names
    ? liveTeachers.map(t => ({...t,...section.published_teacher_names[t.id]})) : liveTeachers
  const rooms = sectionRooms(section, roomOptions)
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
  // Keep the rates the Director saw when selecting, even across Back and Retry.
  const [pickedRates,setPickedRates] = useState(null)
  const selectionRates = pickedRates ?? config?.rates
  const ratesChanged = pickedRates && config && ['lec_minutes_per_unit','lab_minutes_per_unit']
    .some(key => pickedRates[key] !== config.rates[key])
  const [edits,setEdits] = useState({})
  const [detailsChanged,setDetailsChanged] = useState(false)
  const [busy,setBusy] = useState(false)
  const [roomUnverified,setRoomUnverified] = useState(false)
  const form = useRef(null)
  const heading = useRef(null)
  const picked = picks ?? section?.curriculum_subjects.map(i => i.subject) ?? []
  const rows = components(section,edits)
  const assigned = rows.length > 0 && rows.every(r => r.instructor)
  const publishable = !!section && readyToPublish(section)
  const classTypes = config?.shifts ?? initialTypes
  const shift = section?.published_rules?.shift ?? classTypes.find(s => s.id === section?.class_type)
  const [signatureReview,setSignatureReview] = useState(null)
  const signedCopy = !!section && hasSignatures(section) && signatureReview === section.schedule_digest
  const chooseCopy = checked => setSignatureReview(checked ? section.schedule_digest : null)
  const action = key => showAction('curricula',key,[section],key === 'publish' && signedCopy)
  useEffect(() => {
    if (step !== 1 && step !== 3) return
    const controller = new AbortController()
    loadRules(controller.signal)
      .then(rules => {if (!controller.signal.aborted) setConfig(rules)})
      .catch(() => {if (!controller.signal.aborted) setConfig(false)})
    return () => controller.abort()
  },[retry,step])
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
  async function readRoomState() {
    const [latest,options] = await Promise.all([directorData('curricula/'+section.id), directorData('rooms')])
    if (latest?.id !== section.id || !latest.schedule_digest || !Array.isArray(options)) throw new Error()
    setRooms(options)
    onSaved(latest)
    setRoomUnverified(false)
    return latest
  }

  async function recheckRooms() {
    if (savingRef.current) return false
    lock(true)
    try {
      const latest = await readRoomState()
      const same = latest.schedule_digest === section.schedule_digest
      if (!same || roomUnverified) notify('Schedule and room list refreshed. Review the current rooms before continuing.')
      return same
    } catch {
      setRoomUnverified(true)
      return false
    } finally { lock(false) }
  }

  async function saveRoom(room, meetings) {
    if (readonly || savingRef.current || roomUnverified) return
    lock(true)
    notify('')
    const roomName = rooms.find(r => r.id === room)?.name
    try {
      const result = await request('actions/curricula/', 'POST', {
        action: meetings ? 'apply-room' : 'default-room', ids: [section.id],
        digest: section.schedule_digest, room, room_name:roomName, meetings,
      })
      if (result?.section?.id !== section.id || !result.section.schedule_digest) throw new Error()
      onSaved(result.section)
      notify(result.detail, true)
    } catch (err) {
      // A lost response can mean the transaction already committed. Never
      // resubmit or trust the cached timetable until we have read it back.
      let latest
      try { latest = await readRoomState() }
      catch {
        setRoomUnverified(true)
        return
      }
      if (latest.schedule_digest !== section.schedule_digest) {
        if (latest.default_room === room && room && latest.default_room_name !== roomName) {
          notify('The room changed. Review the updated room name before continuing.')
        } else if ((!err.status || err.status >= 500) && matchesRoomChange(latest,room,meetings)) {
          notify('Room changes confirmed from the saved schedule.',true)
        } else {
          notify('The draft changed. Review the refreshed schedule before continuing.')
        }
        return
      }
      if (err.status && err.status < 500) throw err
      throw new Error('The room change was not found in the saved schedule. Review the selection and try again.')
    } finally { lock(false) }
  }

  async function refresh(message) {
    if (busy) return false
    lock(true)
    try {
      const [latest,rules,options] = await Promise.all([
        directorData('curricula/'+section.id), loadRules(), directorData('rooms'),
      ])
      setRooms(options)
      setConfig(rules)
      onSaved(latest)
      if (message) notify(message,true)
      return true
    } catch (error) {
      notify('Reopen the curriculum to refresh. '+error.message)
      return false
    } finally {lock(false)}
  }

  // One Save draft click commits all pending steps, including edits retained by Back.
  async function persist(all) {
    const details = needDetails ? Object.fromEntries(new FormData(form.current)) : undefined
    if (details) details.program ||= null
    const selection = pendingSubjects && (all || step === 1) ? picked : undefined
    const submitTeams = pendingTeachers && (all || step === 2)
    const assignments = {}
    if (submitTeams) {
      for (const row of rows) {
        if (!Object.hasOwn(edits,row.key) || (selection && !selection.includes(row.item.subject))) continue
        assignments[row.item.id] ||= {}
        assignments[row.item.id][row.kind] = row.instructors
      }
    }
    const current = section ?
      await saveDraft(section, details, selection, Object.keys(assignments).length ? assignments : undefined, {
        subjects, rates:selectionRates,
        accept:({subjects:updated,...rates}) => {
          setSubjects(old => old.map(s => updated[s.id] ? {...s,...updated[s.id]} : s))
          setPickedRates(rates)
          setConfig(old => old && {...old,rates:{...old.rates,...rates}})
        },
      }) :
      await request('semesters/'+semesterId+'/curricula/','POST',details)
    if (!current) return null
    onSaved(current)
    if (details) {
      setDetailsChanged(false)
      loadSignatoryDefaults().catch(() => notify('Draft saved. Reopen the workspace to refresh signatory defaults.'))
    }
    if (selection) {
      setPicks(null)
      setPickedRates(null)
      const kept = new Set(components(current).map(r => r.key))
      setEdits(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => kept.has(key))))
    }
    if (submitTeams) setEdits({})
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
          notify('Finish assigning instructors before scheduling classes.')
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
    if (roomUnverified) return 'Refresh the schedule before continuing.'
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
    {section?.recovered_subjects?.length > 0 && <p role="alert" className="review-changes">
      Check these older subject labels against the original records. Missing details cannot be verified. Signed printouts retain their original values.
      {' '}{section.recovered_subjects.join(', ')}
    </p>}
    {readonly && <p>{locked ? 'This year is read-only.' : 'Unpublish this schedule to make changes.'}</p>}
    {section?.validation?.checks?.room_conflicts?.state === 'attention' &&
      <p role="alert">Room conflict. {locked ? 'This year is read-only.' :
        readonly ? 'Unpublish the section you want to move, then choose a free room or another time in Schedule.' :
        'Choose a free room or another time in Schedule before publishing.'}</p>}
    {roomUnverified && <div className="flow-tools">
      <p role="alert">Could not verify the saved rooms. Reconnect and refresh before making more changes.</p>
      <button className="secondary" disabled={busy} onClick={recheckRooms}>Refresh schedule and rooms</button>
    </div>}
    <fieldset className="flow-stage" disabled={busy || roomUnverified}>
      {step === 0 && <Details {...{section,programs,teachers,classTypes,form,readonly}} defaults={signatoryDefaults}
        onChange={() => {setDetailsChanged(true); notify('')}}/>}
      {(step === 1 || step === 3) && !config && (config === false ?
        <p role="alert">Settings unavailable. <button onClick={() => {setConfig(null);setRetry(retry+1)}}>Retry</button></p> :
        <p role="status">Loading campus settings…</p>)}
      {step === 1 && config && !readonly && <button className="flow-link" type="button"
        onClick={() => setRetry(n => n+1)}>Refresh campus settings</button>}
      {step === 1 && ratesChanged && <p role="alert" className="review-changes">
        Unit conversion changed. Your selection still shows the previous rates. Review the new totals when saving.
      </p>}
      {step === 1 && config && <SubjectPicker {...{section,subjects,setSubjects,picked,readonly,notify,dirtyRef}}
        rates={selectionRates} pending={changed} change={ids => {
          const saved = new Set(section.curriculum_subjects.map(i => i.subject))
          const adding = ids.some(id => !saved.has(id))
          setPickedRates(adding ? selectionRates : null)
          setPicks(adding || ids.length !== saved.size ? ids : null)
          notify('')
        }}/>}
      {step === 1 && !readonly && !picked.length && <p role="status">{pendingSubjects ?
        'Save the draft to review removing all subjects, or select subjects to continue.' :
        'Choose at least one subject to continue.'}</p>}
      {step === 2 && <CurriculumInstructors {...{section,teachers,rows,readonly}} assign={(keys,value) => {
        const next = {...edits}
        for (const key of keys) {
          const row = rows.find(r => r.key === key)
          const ids = typeof value === 'function' ? value(row.instructors) : value
          if (JSON.stringify(row.saved) === JSON.stringify(ids)) delete next[key]
          else next[key]=ids
        }
        setEdits(next)
        notify('')
      }}/>}
      {step === 3 && !readonly && !assigned && <p className="button-note">
        Assign the required instructors before scheduling classes.
        <button className="flow-link" onClick={() => go(picked.length ? 2 : 1)}>Review assignments</button>
      </p>}
      {step === 3 && config && shift && !roomUnverified && <PlotSchedule {...{section,rows,shift,teachers,rooms,dirtyRef,savingRef,notify,refresh,getCsrfToken,saveRoom,recheckRooms,busy}}
        readonly={readonly || !assigned} breaks={section.published_rules?.breaks ?? config.breaks.filter(b => b.class_type === section.class_type)}/>}
      {step === 4 && <ScheduleReview {...{section,go,action,refresh,busy,publishable,readonly,signedCopy,chooseCopy}}/>}
    </fieldset>
    <footer className={step === 4 ? "flow-footer review-footer" : "flow-footer"}>
      <button className="secondary" disabled={busy || roomUnverified} onClick={step === 0 ? exit : () => go(step-1)}>{step === 0 ? 'Cancel' : 'Back'}</button>
      <span role="status">{busy ? 'Working…' : roomUnverified ? 'Save unverified' : changed ? 'Unsaved changes' : !readonly && section ? 'Saved' : ''}</span>
      {!readonly && step <= 2 && <button className="secondary" onClick={() => go(step)}
        title={draftReason || undefined} disabled={busy || !!draftReason}>Save draft</button>}
      {step >= 3 && !readonly && <button className="secondary" disabled={busy || roomUnverified} onClick={finishDraft}>Save draft</button>}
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

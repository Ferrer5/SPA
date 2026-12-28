import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { ArrowLeftIcon, CheckIcon, EditIcon, PrintIcon, UploadIcon } from './icons'

function OfficialPreview({ url, curriculum, onExpired }) {
  const frame = useRef(null)
  const observer = useRef(null)
  const [state, setState] = useState('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (state !== 'loading') return
    const timer = setTimeout(() => setState('failed'), 30000)
    return () => clearTimeout(timer)
  }, [state, attempt])

  useEffect(() => () => observer.current?.disconnect(), [])

  async function loaded(event) {
    const iframe = event.currentTarget
    const doc = iframe.contentDocument
    const sheets = [...(doc?.querySelectorAll('.sheet') || [])]
    observer.current?.disconnect()
    if (!sheets.length || !curriculum.schedule_digest ||
        doc.documentElement.dataset.schedule !== curriculum.schedule_digest ||
        doc.getElementById('curriculum')?.textContent !== curriculum.name ||
        !doc.querySelector('.meeting-block') || [...doc.images].some(img => !img.naturalWidth)) {
      setState('failed')
      // A denied frame may have no accessible document or HTTP status.
      try {
        const response = await fetch('/api/management/status/', { credentials: 'include', cache: 'no-store' })
        if (frame.current && [401, 403].includes(response.status)) onExpired()
      } catch { /* Keep the retry and full-size link available offline. */ }
      return
    }
    await doc.fonts.ready
    if (!iframe.isConnected || iframe.contentDocument !== doc) return
    // Scale only the outer browsing context. The official page and fitting script stay at 100%.
    function fit() {
      const paper = frame.current
      if (!paper || !iframe.isConnected) return
      const width = Math.ceil(Math.max(...sheets.map(sheet => sheet.getBoundingClientRect().width)))
      if (!width) return
      iframe.style.width = width + 'px'
      const height = Math.ceil(Math.max(...sheets.map(sheet => sheet.getBoundingClientRect().bottom + iframe.contentWindow.scrollY)))
      const scale = Math.min(1, paper.clientWidth / width)
      iframe.style.height = height + 'px'
      iframe.style.transform = 'scale(' + scale + ')'
      paper.style.height = Math.ceil(height * scale) + 2 + 'px'
    }
    observer.current = new ResizeObserver(fit)
    observer.current.observe(frame.current)
    sheets.forEach(sheet => observer.current.observe(sheet))
    fit()
    setState('ready')
  }

  return (
    <div className="document-preview">
      <div ref={frame} className="paper-frame">
        {state === 'loading' && <p role="status">Loading official schedule preview…</p>}
        {state === 'failed' ? <div className="preview-error">
          <p role="alert">The schedule preview could not be loaded.</p>
          <button type="button" className="result-button secondary" onClick={() => {
            setAttempt(attempt + 1)
            setState('loading')
          }}>Retry preview</button>
        </div> : <iframe title={'Program by Section for ' + curriculum.name} src={url + '&preview=1'}
          onLoad={loaded} style={{ visibility: state === 'ready' ? 'visible' : 'hidden' }} />}
      </div>
      <a href={url} target="_blank" rel="noreferrer">Open official preview</a>
    </div>
  )
}

function PublishDialog({ curriculum, busy, onCancel, onPublish }) {
  const dialog = useRef(null)
  useEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])
  const rows = [
    ['Curriculum', curriculum.name], ['School year', curriculum.school_year_name],
    ['Semester', curriculum.semester_label || (curriculum.semester_term === '1' ? '1st Semester' : curriculum.semester_term === '2' ? '2nd Semester' : 'Term '+curriculum.semester_term)],
    ['Scheduled subjects', curriculum.scheduled_subject_count],
  ]
  return (
    <dialog ref={dialog} className="schedule-confirm-dialog" aria-labelledby="publish-title"
      onCancel={event => { event.preventDefault(); if (!busy) onCancel() }}>
      <h2 id="publish-title">Publish schedule?</h2>
      <p>Students and teachers will be able to view the schedule for {curriculum.name} on the public page.</p>
      <div className="confirm-summary">
        {rows.map(([label, value]) => <div className="confirm-summary-row" key={label}>
          <span>{label}</span><strong>{value}</strong>
        </div>)}
      </div>
      <div className="wizard-actions">
        <button type="button" disabled={busy} className="wizard-button secondary" onClick={onCancel}>Cancel</button>
        <button type="button" disabled={busy} className="wizard-button primary" onClick={onPublish}>
          {busy ? 'Publishing…' : 'Publish schedule'}
        </button>
      </div>
    </dialog>
  )
}

export default function CurriculumResult({ curriculum, navigate, onEdit, onPublish, onExpired, guard, message }) {
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const heading = useRef(null)
  useImperativeHandle(guard, () => ({ canLeave: () => !pending.current }), [])
  useEffect(() => {
    heading.current.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [])
  const url = '/api/management/curricula/' + curriculum.id + '/print/?semester=' + curriculum.semester
  const published = curriculum.status === 'Published'
  const back = () => navigate('schoolyear')

  async function publish() {
    if (pending.current || published) return
    pending.current = true
    setBusy(true)
    try {
      await onPublish()
    } finally {
      pending.current = false
      setBusy(false)
      setConfirm(false)
    }
  }

  return (
    <section className="curriculum-result">
      <nav className="breadcrumbs academic-crumbs" aria-label="Breadcrumb">
        Director / <button type="button" onClick={() => navigate('director')}>School Years</button> /{' '}
        <button type="button" onClick={back}>{curriculum.school_year_name}</button> / {curriculum.name}
      </nav>
      <h1 className="result-heading" ref={heading} tabIndex={-1}>{curriculum.name} · Program by Section</h1>
      <div role="status" className="result-banner"><CheckIcon />
        {message || 'Schedule confirmed for ' + curriculum.name + '. This is how it will print.'}
      </div>
      <div className="result-layout">
        <OfficialPreview key={curriculum.schedule_digest} url={url} curriculum={curriculum} onExpired={onExpired} />
        <aside className="result-actions" aria-label="Publication and printing">
          <span className={'publication-badge ' + (published ? 'published' : 'draft')}>{curriculum.status}</span>
          <p>{published ? 'Students and teachers can view this schedule on the public page.'
            : 'Only you can see this schedule. Publish it so students and teachers can find it on the public page.'}</p>
          {!published && <button className="result-button primary" type="button" disabled={busy}
            onClick={() => setConfirm(true)}><UploadIcon />Publish schedule</button>}
          <a className="result-button secondary" href={url} target="_blank" rel="noreferrer"><PrintIcon />Print / Save PDF</a>
          <button className="result-button secondary" type="button" disabled={busy} onClick={onEdit}><EditIcon />Edit schedule</button>
          <button className="result-back" type="button" disabled={busy} onClick={back}><ArrowLeftIcon />Back to {curriculum.school_year_name} curricula</button>
        </aside>
      </div>
      {confirm && <PublishDialog curriculum={curriculum} busy={busy} onCancel={() => setConfirm(false)} onPublish={publish} />}
    </section>
  )
}

import { useEffect, useId, useRef, useState } from 'react'
import RecordConflict from './RecordConflict'
import { request } from './actionClient'

function fieldValue(row, field) {
  const raw = row?.[field.key] ?? ''
  if (field.type === 'time') return raw.slice(0,5)
  return String(field.fallback && !raw ? (row?.[field.fallback] ?? '') : raw)
}

// A single modal owns its fields and write request. Closing it discards only
// those inputs, including when opened from Manage terms.
export default function RecordEditor({ title, path, fields, row, fixed, singleton, remove, impact, blocked, onSaved, close }) {
  const dialog = useRef(null)
  const titleId = useId()
  const sending = useRef(false)
  const [previous,setPrevious] = useState(row)
  const [conflict,setConflict] = useState(null)
  function review(current) {
    for (const field of fields) {
      const input = dialog.current.querySelector('form').elements.namedItem(field.key)
      if (input && input.value === fieldValue(previous,field)) input.value = fieldValue(current,field)
    }
    setPrevious(current)
    setConflict(null)
    setProblem('')
  }
  const [busy,setBusy] = useState(false)
  const [problem,setProblem] = useState('')
  const [modified,setModified] = useState(false)
  useEffect(() => {
    const node = dialog.current
    node.showModal()
    node.querySelector(remove ? 'button' : 'input:enabled,select:enabled')?.focus()
    return () => node.close()
  },[remove])
  useEffect(() => {
    if (!modified && !busy) return
    function warn(e) { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload',warn)
    return () => window.removeEventListener('beforeunload',warn)
  },[busy,modified])
  const cancel = () => {
    if (!sending.current) close()
  }
  async function submit(event) {
    event.preventDefault()
    if (blocked || conflict || sending.current || (row && !remove && !modified)) return
    const data = Object.fromEntries(new FormData(event.currentTarget))
    if (!row) Object.assign(data,fixed)
    else data.previous = previous
    sending.current=true
    setBusy(true)
    setProblem('')
    try {
      const result = await request(path+(row && !singleton ? row.id+'/' : ''),
        remove ? 'DELETE' : row ? 'PATCH' : 'POST',data)
      await onSaved(result)
    } catch (err) {
      if (!remove && err.body?.current) setConflict(err.body)
      else setProblem(err.body?.current ? 'The record changed. Reopen it to review before removing.' : err.message)
      sending.current=false
      setBusy(false)
    }
  }
  return <dialog ref={dialog} className="record-editor" aria-labelledby={titleId}
    onCancel={e => {e.preventDefault();e.stopPropagation();cancel()}}>
    <h2 id={titleId}>{title}</h2>
    <form onSubmit={submit} aria-busy={busy} onChange={() => {setModified(true);setProblem('')}}>
      {impact && <p>{impact}</p>}
      <fieldset disabled={busy}>
        {!remove && fields.map(f => {
          const attrs = {name:f.key, 'aria-label':f.label, required:f.required !== false, disabled:!!(row && f.locked),
            defaultValue:fieldValue(row,f)}
          return <label key={f.key}>{f.label}{f.required === false && ' (optional)'}
            {f.options ? <select {...attrs}><option value="">Choose {f.label.toLowerCase()}</option>
              {f.options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select> : <input {...attrs} type={f.type || 'text'} min={f.min} maxLength={f.maxLength} pattern={f.pattern}
              step={f.type === 'number' ? 1 : undefined} placeholder={f.placeholder}/>}
            {attrs.disabled && <small>This value is fixed for an existing record.</small>}
          </label>
        })}
      </fieldset>
      <RecordConflict {...{conflict,previous,review}}/>
      {problem && <p role="alert">{problem}</p>}
      {row && !modified && !remove && <p className="button-note">Change a field to enable Save.</p>}
      <footer>
        <button type="button" className="secondary" disabled={busy} onClick={cancel}>Cancel</button>
        <button className={remove ? 'danger' : 'primary'} disabled={busy || blocked || !!conflict || !!(row && !modified && !remove)} type="submit">
          {busy ? 'Working…' : remove ? 'Remove' : row ? 'Save changes' : 'Save'}
        </button>
      </footer>
    </form>
  </dialog>
}

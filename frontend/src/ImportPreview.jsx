import { Fragment, useState } from 'react'
import { columns } from './subjectFields'

function rowStatus(row) {
  if (row.database_duplicate) return 'Already exists'
  if (row.duplicate_in_file) return 'Duplicate in file'
  if (!row.valid) return 'Check row'
  return row.notes?.length ? 'Review' : 'Valid'
}

function downloadErrors(errors) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([errors.join('\r\n')], {type:'text/plain;charset=utf-8'}))
  link.download = 'subject-import-errors.txt'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

function messagesByRow(errors) {
  const result = new Map()
  for (const message of errors) {
    const match = message.match(/^Row (\d+): /)
    const key = match ? Number(match[1]) : 'file'
    if (!result.has(key)) result.set(key, [])
    result.get(key).push(message)
  }
  return result
}

const reviewFields = [...columns, ['calculated_hours', 'Weekly hours']]

export default function ImportPreview({ preview, busy, fileName, worksheet, onBack, onCancel, onConfirm }) {
  const { rows, errors = [], warnings = [], can_confirm: allowed } = preview
  const [issuesOnly, setIssuesOnly] = useState(false)
  const valid = rows.filter(row => row.valid).length
  const duplicates = rows.filter(row => row.duplicate_in_file || row.database_duplicate).length
  const inactive = rows.filter(row => row.is_active === false).length
  const ready = allowed && rows.length > 0 && valid === rows.length && !errors.length
  const hasErrors = valid !== rows.length
  const issues = rows.filter(r => hasErrors ? !r.valid : r.notes?.length)
  const messages = messagesByRow(errors)
  const visible = issuesOnly ? issues : rows
  return <>
    <div className="subject-dialog-body review-body">
      <div className="review-summary">
        <p className="review-source">{fileName}{worksheet && ' · ' + worksheet}</p>
        <p>{rows.length} detected · {duplicates} duplicate · {inactive} inactive</p>
        <div className="review-tools">
          <strong role="status">{valid} valid {valid === 1 ? 'row' : 'rows'} · {errors.length} {errors.length === 1 ? 'error' : 'errors'}
            {warnings.length > 0 && ' · ' + warnings.length + (warnings.length === 1 ? ' notice' : ' notices')}</strong>
          {!!issues.length && issues.length < rows.length && <label>
            <input type="checkbox" disabled={busy} checked={issuesOnly} onChange={e=>setIssuesOnly(e.target.checked)}/>
            {hasErrors ? 'Errors only' : 'Notices only'} ({issues.length})
          </label>}
          {!!errors.length && <button type="button" className="quiet" onClick={()=>downloadErrors(errors)}>Download error list</button>}
        </div>
        {messages.get('file')?.map((message,i)=><p role="alert" key={i}>{message}</p>)}
        {!ready && <p role="alert">Nothing has been imported. Correct the file and go back to select it again.</p>}
      </div>
      {!!rows.length && <div key={String(issuesOnly)} className="import-results" role="region" aria-label="Subject preview" tabIndex={0}>
        <table aria-label="Subject preview">
          <thead><tr>
            {['Row', ...reviewFields.map(([,label]) => label), 'Status'].map(label =>
              <th key={label} scope="col">{label}</th>)}
          </tr></thead>
          <tbody>{visible.map(row => {
            const problems = messages.get(row.row) || []
            const notes = row.notes || []
            return <Fragment key={row.row}>
              <tr className="review-record">
                <th scope="row">{row.row}</th>
                {reviewFields.map(([key,label]) => <td key={key} data-label={label}>{row[key] ?? '—'}</td>)}
                <td><span className={!row.valid ? 'invalid' : notes.length ? 'review' : 'valid'}>{rowStatus(row)}{row.valid && (row.is_active === false ? ' · Inactive' : ' · Active')}</span></td>
              </tr>
              {(problems.length > 0 || notes.length > 0) && <tr className="review-messages">
                <td colSpan={reviewFields.length+2}>
                  {problems.map((message,i) => <div key={i} className="invalid">{message}</div>)}
                  {notes.map((note,i) => <div key={i} className="review">{note}</div>)}
                </td>
              </tr>}
            </Fragment>
          })}</tbody>
        </table>
      </div>}
    </div>
    <footer className="subject-controls">
      <button type="button" disabled={busy} onClick={onBack}>Back to file</button>
      <button type="button" className="quiet" disabled={busy} onClick={onCancel}>Cancel</button>
      <button type="button" className="primary" disabled={!ready || busy} onClick={onConfirm}>
        {busy ? 'Importing…' : ready ? 'Import ' + rows.length + (rows.length === 1 ? ' subject' : ' subjects') : 'Import subjects'}
      </button>
    </footer>
  </>
}

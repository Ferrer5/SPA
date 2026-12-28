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

export default function ImportPreview({ preview, busy, onConfirm }) {
  const { rows, errors = [], warnings = [], can_confirm: allowed } = preview
  const valid = rows.filter(row => row.valid).length
  const ready = allowed && rows.length > 0 && valid === rows.length && !errors.length
  return (
    <>
      <h2 id="import-preview-heading">Subject preview</h2>
      <p role="status">{valid} valid {valid === 1 ? 'row' : 'rows'} · {errors.length} {errors.length === 1 ? 'error' : 'errors'}
        {warnings.length > 0 && ' · ' + warnings.length + (warnings.length === 1 ? ' notice' : ' notices')}</p>
      {rows.length > 0 && (
        <div className="import-results" role="region" aria-labelledby="import-preview-heading" tabIndex={0}>
          <table aria-labelledby="import-preview-heading">
            <thead>
              <tr>{['Row', ...columns.map(([,label]) => label), 'Weekly hours', 'Status'].map(label =>
                <th key={label} scope="col">{label}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.row}>
                  <th scope="row">{row.row}</th>
                  {columns.map(([key])=><td key={key}>{row[key] ?? '—'}</td>)}
                  <td>{row.calculated_hours ?? '—'}</td>
                  <td><span className={!row.valid ? 'invalid' : row.notes?.length ? 'review' : 'valid'}>{rowStatus(row)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {warnings.length > 0 && <ul className="import-errors import-notes" aria-label="Import notices">
        {warnings.map((warning,i) => <li key={i}>{warning}</li>)}
      </ul>}
      {errors.length > 0 && <ul className="status-message import-errors" aria-label="Import errors">
        {errors.map((error, index) => <li key={index}>{error}</li>)}
      </ul>}
      <div className="subject-controls">
        <button type="button" className="primary" disabled={!ready || busy} onClick={onConfirm}>Confirm Import</button>
        {!!errors.length && <button type="button" onClick={()=>downloadErrors(errors)}>Download error list</button>}
      </div>
    </>
  )
}

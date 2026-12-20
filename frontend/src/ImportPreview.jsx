function rowStatus(row) {
  if (row.database_duplicate) return 'Already exists'
  if (row.duplicate_in_file) return 'Duplicate in file'
  return row.valid ? 'Valid' : 'Check row'
}

export default function ImportPreview({ preview, busy, onConfirm }) {
  const { rows, errors = [], can_confirm: allowed } = preview
  const valid = rows.filter(row => row.valid).length
  const ready = allowed && rows.length > 0 && valid === rows.length && !errors.length
  return (
    <>
      <h2 id="import-preview-heading">Subject preview</h2>
      <p role="status">{valid} valid {valid === 1 ? 'row' : 'rows'} · {errors.length} {errors.length === 1 ? 'error' : 'errors'}</p>
      {rows.length > 0 && (
        <div className="import-results" role="region" aria-labelledby="import-preview-heading" tabIndex={0}>
          <table aria-labelledby="import-preview-heading">
            <thead>
              <tr>{['Row', 'Subject', 'LEC units', 'LAB units', 'Weekly hours', 'Status'].map(label =>
                <th key={label} scope="col">{label}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.row}>
                  <th scope="row">{row.row}</th>
                  <td><strong>{row.code || 'Missing code'}</strong>{row.title || 'Missing title'}</td>
                  <td>{row.lec_units ?? '—'}</td>
                  <td>{row.lab_units ?? '—'}</td>
                  <td>{row.calculated_hours ?? '—'}</td>
                  <td><span className={row.valid ? 'valid' : 'invalid'}>{rowStatus(row)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {errors.length > 0 && (
        <ul className="status-message import-errors" aria-label="Import errors">
          {errors.map((error, index) => <li key={index}>{error}</li>)}
        </ul>
      )}
      <button type="button" disabled={!ready || busy} onClick={onConfirm}>Confirm Import</button>
    </>
  )
}

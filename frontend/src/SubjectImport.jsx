import { useEffect, useRef, useState } from 'react'
import { readImportResponse } from './managementResponses'
import ImportPreview from './ImportPreview'
import SubjectDialog from './SubjectDialog'

const fields = {code:'Subject code', title:'Descriptive title', lab_units:'LAB units', lec_units:'LEC units'}

function suggestedColumns(info) {
  const suggested = {}
  for (const [key, header] of Object.entries(info.suggested_mapping)) {
    const index = info.headers.indexOf(header)
    if (index >= 0 && index === info.headers.lastIndexOf(header)) suggested[key] = String(index)
  }
  return suggested
}

function FilePicker({ file, choose, busy }) {
  const [over, setOver] = useState(false)
  return <div className={'import-file' + (file ? ' chosen' : '') + (over ? ' over' : '')}
    onDragOver={e => { e.preventDefault(); if (!busy) setOver(true) }}
    onDragLeave={() => setOver(false)}
    onDrop={e => {
      e.preventDefault()
      setOver(false)
      if (!busy && e.dataTransfer.files.length) choose(e.dataTransfer.files[0])
    }}>
    <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5"/>
    </svg>
    <div>
      <strong id="subject-filename">{file ? file.name : 'Drop a subject file here'}</strong>
      {!file && <span>Excel (.xlsx) or UTF-8 CSV (.csv)</span>}
    </div>
    <div className="file-actions">
      <label className="choose-file">
        {file ? 'Change file' : 'Choose file'}
        <input type="file" accept=".csv,.xlsx" aria-label={file ? 'Change file' : 'Choose file'}
          aria-describedby="subject-filename" onChange={e => {
            const source = e.target.files[0]
            e.target.value = ''
            if (source) choose(source)
          }}/>
      </label>
      {file && <button type="button" className="quiet" onClick={() => choose(null)}>Remove file</button>}
    </div>
  </div>
}

export default function SubjectImport({ dirtyRef, getCsrfToken, onImported, onCancel }) {
  const [file, setFile] = useState(null)
  const [worksheet, setWorksheet] = useState('')
  const [sheets, setSheets] = useState([])
  const [info, setInfo] = useState(null)
  const [mapping, setMapping] = useState({})
  const [mapColumns, setMapColumns] = useState(false)
  const [busy, setBusy] = useState('')
  const [preview, setPreview] = useState(null)
  const [problem, setProblem] = useState('')
  const pending = useRef(null)
  const custom = info && !info.standard
  const mapped = Object.values(mapping).filter(Boolean)
  const duplicate = new Set(mapped).size !== mapped.length
  const complete = Object.keys(fields).every(key => mapping[key])
  const canPreview = info && (!custom || (mapColumns && complete && !duplicate))
  const saving = busy === 'confirm'

  useEffect(() => () => pending.current?.abort(), [])

  function cancel() {
    if (saving) return
    pending.current?.abort()
    onCancel()
  }

  async function send(step, source = file, sheet = worksheet) {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    const signal = controller.signal
    const form = new FormData()
    form.set('file', source)
    if (sheet) form.set('worksheet', sheet)
    if (step !== 'analyze') {
      form.set('mode', custom ? 'custom' : 'standard')
      if (custom) form.set('mapping', JSON.stringify(mapping))
      if (step === 'confirm') form.set('review', preview.review)
    }
    setProblem('')
    setBusy(step)
    dirtyRef.current = step === 'confirm'
    try {
      await fetch('/api/csrf/', { credentials:'include', signal })
      const response = await fetch('/api/management/import/subjectcodes/' + step + '/', {
        method:'POST', credentials:'include', headers:{'X-CSRFToken':getCsrfToken()}, body:form, signal,
      })
      const body = await readImportResponse(response)
      if (signal.aborted) return
      if (step === 'analyze' && body.worksheets) {
        setSheets(body.worksheets)
        setWorksheet(sheet || body.worksheets[0] || '')
      }
      if (!response.ok) throw new Error(body.detail || body.errors?.[0] || 'Check your file and try again.')
      if (step === 'analyze') {
        setInfo(body)
        setMapping(suggestedColumns(body))
      } else if (step === 'preview') {
        if (!body.rows?.length) throw new Error(body.errors?.[0] || 'Enter subjects below the headers.')
        setPreview(body)
      } else if (body.confirmed) {
        await onImported(body.imported_count)
      } else {
        throw new Error('Import could not be verified. Check the subject list before retrying.')
      }
    } catch (err) {
      if (signal.aborted) return
      setPreview(null)
      setProblem(err instanceof TypeError
        ? (step === 'confirm' ? 'Connection lost. Check the subject list before retrying.' : 'Connection lost. Try again.')
        : err.message)
    } finally {
      pending.current = null
      if (!signal.aborted) {
        dirtyRef.current = false
        setBusy('')
      }
    }
  }

  function choose(source, sheet = '') {
    if (pending.current) return
    setFile(source)
    setWorksheet(sheet)
    if (!sheet) setSheets([])
    setInfo(null)
    setMapColumns(false)
    setMapping({})
    setProblem('')
    if (!source) return
    if (!/\.(xlsx|csv)$/i.test(source.name)) {
      setProblem('Choose an .xlsx workbook or a UTF-8 .csv file.')
      return
    }
    send('analyze', source, sheet)
  }

  return <SubjectDialog title={preview ? 'Review subjects' : 'Choose a file'} step={preview ? 2 : 1}
    variant={preview ? 'review-dialog' : 'upload-dialog'} onCancel={cancel} locked={saving}>
    {preview ? <ImportPreview preview={preview} busy={saving} fileName={file.name} worksheet={worksheet}
      onConfirm={() => send('confirm')} onBack={() => setPreview(null)} onCancel={cancel}/> : <>
      <div className="subject-dialog-body">
        <fieldset disabled={Boolean(busy)}>
          <FilePicker file={file} choose={choose} busy={busy}/>
          {sheets.length > 1 && <label className="sheet-choice">Worksheet
            <select aria-label="Worksheet" value={worksheet} onChange={e => choose(file, e.target.value)}>
              {sheets.map(s => <option key={s}>{s}</option>)}
            </select>
          </label>}
          {busy === 'analyze' && <p role="status">Checking file…</p>}
          {info?.standard && <p className="import-ready" role="status">Template matched{info.headers.length === 11 ? ' · Status included' : ' · 10 columns'}.</p>}
          {custom && <div className="custom-import">
            <p>The columns differ from the template. Change the file or match the columns below.</p>
            <label className="custom-toggle"><input type="checkbox" checked={mapColumns} onChange={e => {
              setMapColumns(e.target.checked)
              setProblem('')
            }}/>Use custom mapping</label>
            {mapColumns && <>
              <div className="mapping-grid">
                {Object.entries({...fields,status:'Status (optional)'}).map(([key,label]) => <label key={key}>{label}
                  <select aria-label={label} value={mapping[key] ?? ''} onChange={e => {
                    setMapping({...mapping, [key]:e.target.value})
                    setProblem('')
                  }}>
                    <option value="">Choose column</option>
                    {info.headers.map((h,i) => <option key={i} value={i}>{i+1} · {h || 'Unnamed'}</option>)}
                  </select>
                </label>)}
              </div>
              {duplicate && <p role="alert">Choose a different column for each field.</p>}
              {!complete && <p role="status">Match all four fields to preview the rows.</p>}
            </>}
          </div>}
          {problem && <p className="status-message" role="alert">{problem}
            {!info && /\.(xlsx|csv)$/i.test(file?.name) &&
              <button className="quiet" type="button" onClick={() => choose(file,worksheet)}>Check file again</button>}
          </p>}
        </fieldset>
        <aside className="template-help">
          <a href="/api/management/import/subjectcodes/template/" download>Download standard XLSX template</a>
          <p>Fill in subject code, title, LAB units and LEC units. Use 0 for an unused component. Optional STATUS accepts Active or Inactive. A blank or missing status defaults to Active.</p>
        </aside>
      </div>
      <footer className="subject-controls">
        <button type="button" onClick={cancel}>Cancel</button>
        <button type="button" className="primary" title={!canPreview ? 'Choose a file and match the required columns first.' : undefined} disabled={Boolean(busy) || !canPreview}
          onClick={() => send('preview')}>{busy === 'preview' ? 'Checking rows…' : 'Preview subjects'}</button>
      </footer>
    </>}
  </SubjectDialog>
}

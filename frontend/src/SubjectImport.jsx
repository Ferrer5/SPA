import { useRef, useState } from 'react'
import { readImportResponse } from './managementResponses'
import ImportPreview from './ImportPreview'

const fields = {code:'Subject code', title:'Descriptive title', lab_units:'LAB units', lec_units:'LEC units'}

export default function SubjectImport({ dirtyRef, getCsrfToken, onImported, onCancel }) {
  const input = useRef(null)
  const [file, setFile] = useState(null)
  const [worksheet, setWorksheet] = useState('')
  const [sheets, setSheets] = useState([])
  const [info, setInfo] = useState(null)
  const [mapping, setMapping] = useState({})
  const [mapColumns, setMapColumns] = useState(false)
  const [busy, setBusy] = useState('')
  const [preview, setPreview] = useState(null)
  const [problem, setProblem] = useState('')
  const custom = info && !info.standard

  async function send(step, source = file, sheet = worksheet) {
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
    try {
      await fetch('/api/csrf/', { credentials:'include' })
      const response = await fetch('/api/management/import/subjectcodes/' + step + '/', {
        method:'POST', credentials:'include', headers:{'X-CSRFToken':getCsrfToken()}, body:form,
      })
      const body = await readImportResponse(response)
      if (step === 'analyze' && body.worksheets) {
        setSheets(body.worksheets)
        setWorksheet(sheet || body.worksheets[0] || '')
      }
      if (!response.ok) throw new Error(body.detail || body.errors?.join(' ') || 'Check your file and try again.')
      if (step === 'analyze') {
        setInfo(body)
        const suggested = {}
        for (const [key, header] of Object.entries(body.suggested_mapping)) {
          const index = body.headers.indexOf(header)
          if (index >= 0 && index === body.headers.lastIndexOf(header)) suggested[key] = String(index)
        }
        setMapping(suggested)
      } else if (step === 'preview') {
        setPreview(body)
      } else if (body.confirmed) {
        await onImported(body.imported_count)
      }
    } catch (err) {
      setPreview(null)
      setProblem(err.message)
    } finally { setBusy('') }
  }

  function choose(source, sheet = '') {
    setFile(source)
    setWorksheet(sheet)
    if (!sheet) setSheets([])
    setPreview(null)
    setInfo(null)
    setMapColumns(false)
    setMapping({})
    setProblem('')
    dirtyRef.current = Boolean(source)
    if (source) send('analyze', source, sheet)
    else input.current.value = ''
  }

  return <div className="subject-panel" aria-busy={Boolean(busy)}>
    <h2>Import subjects</h2>
    <p>Choose an XLSX workbook or UTF-8 CSV file. In the template, fill the yellow columns B, C, F and H. Enter 0 for a component without units.</p>
    <fieldset disabled={Boolean(busy)}>
      <div className="subject-upload">
        <label>Subject file
          <span className="subject-picker">
            <input type="file" accept=".csv,.xlsx" aria-label="Subject file" aria-describedby="subject-filename" ref={input}
              onChange={e => choose(e.target.files[0] || null)}/>
            <span className="choose-file">Choose file</span>
            <span id="subject-filename">{file?.name || 'No file chosen'}</span>
          </span>
        </label>
        {sheets.length > 1 && <label>Worksheet<select aria-label="Worksheet" value={worksheet} onChange={e=>choose(file, e.target.value)}>
          {sheets.map(s => <option key={s}>{s}</option>)}
        </select></label>}
      </div>
      {info?.standard && <p role="status">All ten template columns match. Preview to check the rows and calculated hours.</p>}
      {custom && <div className="custom-import">
        <p>The columns differ from the template. Use the following order or choose custom mapping for an older file.</p>
        <p>{info.expected_headers.join(' · ')}</p>
        <label className="custom-toggle"><input type="checkbox" checked={mapColumns} onChange={e=>{
          setMapColumns(e.target.checked)
          setPreview(null)
          setProblem('')
        }}/>Use custom mapping</label>
        {mapColumns && <div className="mapping-grid">
          {Object.entries(fields).map(([key,label])=><label key={key}>{label}
            <select aria-label={label} value={mapping[key] ?? ''} onChange={e=>{
              setMapping({...mapping, [key]:e.target.value})
              setPreview(null)
              setProblem('')
            }}>
              <option value="">Choose column</option>
              {info.headers.map((h,i)=><option key={i} value={i}>
                {i+1} · {h || 'Unnamed'}
              </option>)}
            </select>
          </label>)}
        </div>}
      </div>}
      {problem && <p className="status-message" role="alert">{problem}</p>}
      <div className="subject-controls">
        <button type="button" className="primary" disabled={!info || (custom && (!mapColumns || Object.keys(fields).some(k=>!mapping[k])))}
          onClick={()=>send('preview')}>{busy === 'analyze' ? 'Checking file…' : busy === 'preview' ? 'Checking rows…' : 'Preview'}</button>
        {file && <button type="button" onClick={()=>choose(null)}>Clear file</button>}
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
      {preview && <ImportPreview preview={preview} busy={Boolean(busy)} onConfirm={()=>send('confirm')}/>}
    </fieldset>
  </div>
}

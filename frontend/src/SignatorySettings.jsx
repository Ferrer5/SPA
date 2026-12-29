import { useEffect, useRef, useState } from 'react'
import { request } from './actionClient'
import { roles } from './curriculumFlow'
import { MoreActions, RecordsTable } from './WorkspaceControls'
import './SignatorySettings.css'

const titles = Object.fromEntries(roles)
const standard = {scale:85,offset_x:0,offset_y:0}
const source = row => '/api/management/schedule-signatories/'+row.role+'/'+row.asset_id+'/'
const place = row => ({scale:row.scale,offset_x:row.offset_x,offset_y:row.offset_y})
const samePerson = (row, person) => row.full_name === person.full_name.trim() && row.position === person.position.trim()

export function SignatureSample({ role, full_name, position, src, layout }) {
  const {scale,offset_x:x,offset_y:y} = layout
  return <div className="ink-sample">
    <div className="ink-paper">
      <span>{titles[role]}:</span>
      <div>{src && <img src={src} alt="Signature preview" style={{width:scale+'%',height:scale+'%',
        left:(100-scale)*(50+x)/100+'%',top:(100-scale)*(50+y)/100+'%'}}/>}</div>
      <strong>{full_name || 'Full name'}</strong>
      <span>{position || 'Position'}</span>
    </div>
  </div>
}

function Editor({ row, intent, data, close, saved }) {
  const dialog = useRef(null)
  const file = useRef(null)
  const sending = useRef(false)
  const [person,setPerson] = useState({full_name:row.full_name,position:row.position})
  const [layout,setLayout] = useState(place(row))
  const [original,setOriginal] = useState(!!row.asset_id)
  const [upload,setUpload] = useState('')
  const [reuse,setReuse] = useState(null)
  const [allowed,setAllowed] = useState(false)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [dirty,setDirty] = useState(false)
  const viewing = intent === 'view'
  const removing = intent === 'remove'
  const match = data.officials.find(o => samePerson(o,person))
  const candidates = data.roles.filter(r => r.role !== row.role && r.asset_id && samePerson(r, person))
  const keep = original && samePerson(row,person)
  const mode = upload ? 'upload' : reuse ? 'reuse' : keep ? 'keep' : 'none'
  const src = upload || (reuse ? source(reuse) : keep ? source(row) : '')
  const attaching = !!(reuse || upload)
  const roleName = titles[row.role]

  useEffect(() => {
    const el = dialog.current
    el.showModal()
    if (intent === 'upload') el.querySelector('.ink-buttons button')?.focus()
    return () => el.close()
  },[intent])
  useEffect(() => {
    if (!dirty && !busy) return
    function warn(e) { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload',warn)
    return () => window.removeEventListener('beforeunload',warn)
  },[dirty,busy])

  function changeAsset(image='', linked=null) {
    setAllowed(false)
    setReuse(linked)
    setUpload(image)
    setOriginal(false)
    setLayout(linked ? place(linked) : standard)
    setDirty(true)
    setError('')
  }
  function identify(next) {
    if (reuse) changeAsset()
    setPerson(next)
    setAllowed(false)
    setOriginal(!!row.asset_id && samePerson(row,next))
    if (!upload) setLayout(samePerson(row,next) ? place(row) : standard)
    setDirty(true)
    setError('')
  }
  async function pick(event) {
    const image = event.target.files[0]
    event.target.value = ''
    if (!image || sending.current) return
    if (!['image/png','image/jpeg'].includes(image.type) || image.size > 1572864) {
      setError('Choose a PNG or JPG up to 1.5 MB.')
      return
    }
    sending.current=true
    setBusy(true)
    try {
      const reader = new FileReader()
      const url = await new Promise((resolve,reject) => {
        reader.onload = () => resolve(reader.result)
        reader.onerror = reject
        reader.readAsDataURL(image)
      })
      const sample = new Image()
      sample.src = url
      await sample.decode()
      if (sample.naturalWidth*sample.naturalHeight > 8000000) throw Error()
      changeAsset(url)
    } catch {setError('Choose a readable PNG or JPG up to 8 megapixels.')}
    finally {sending.current=false; setBusy(false)}
  }
  async function submit(e) {
    e.preventDefault()
    if (sending.current || viewing || (!dirty && !removing) || (attaching && !allowed)) return
    const remove = removing || (!!row.asset_id && !src)
    if (remove && !removing && !window.confirm('Remove the saved signature from this role? Published copies keep their original signatures.')) return
    sending.current=true
    setBusy(true)
    setError('')
    try {
      const next = await request('schedule-signatories/','PUT',{
        role:row.role, revision:data.revision, ...person, ...layout, mode:removing ? 'none' : mode,
        authorized:allowed, confirm_remove:remove, source_role:reuse?.role, image:upload.split(',')[1],
      })
      saved(next,remove ? 'Signature removed.' : roleName+' saved.')
    } catch (err) {setError(err.message)}
    finally {sending.current=false; setBusy(false)}
  }
  function dismiss() { if (!sending.current) close() }
  const sample = <SignatureSample role={row.role} {...person} {...{src,layout}}/>
  return <dialog ref={dialog} className="record-editor ink-editor" aria-labelledby="ink-heading"
    onCancel={e => {e.preventDefault(); e.stopPropagation(); dismiss()}}>
    <h2 id="ink-heading">{viewing ? 'Signature preview' : removing ? 'Remove signature?' : 'Edit signatory'}</h2>
    <div className="ink-role">{roleName}</div>
    <form onSubmit={submit} aria-busy={busy}>
      {viewing || removing ? <>
        {sample}
        {removing && <p>This removes the image for this role only. Other roles and previously published copies keep their signatures.</p>}
      </> : <fieldset disabled={busy}>
        {!!data.officials.length && <label>Official
          <select value={match?.id || ''} onChange={e => {
            const selected = data.officials.find(o => String(o.id) === e.target.value)
            identify({full_name:selected?.full_name || '', position:selected?.position || ''})
          }}>
            <option value="">New official</option>
            {data.officials.map(o => <option key={o.id} value={o.id}>{o.full_name} · {o.position}</option>)}
          </select>
        </label>}
        <div className="ink-person">{['full_name','position'].map(field =>
          <label key={field}>{field === 'full_name' ? 'Full name' : 'Position'}
            <input required maxLength={200} value={person[field]} onChange={e => identify({...person,[field]:e.target.value})}/>
          </label>)}</div>
        {sample}
        <div className="ink-buttons">
          <input hidden ref={file} type="file" accept="image/png,image/jpeg" aria-label="Signature image" onChange={pick}/>
          <button type="button" onClick={() => file.current.click()}>{src ? 'Replace signature' : 'Upload signature'}</button>
          {src && <button className="danger" type="button" onClick={() => changeAsset()}>Remove</button>}
          {candidates.filter(r => r.asset_id !== (reuse || (keep && row))?.asset_id).map(r =>
            <button type="button" key={r.role} onClick={() => changeAsset('',r)}>Reuse from {titles[r.role]}</button>)}
        </div>
        <small>PNG or JPG · up to 1.5 MB and 8 megapixels. A transparent PNG works best.</small>
        {row.asset_id && !src && <small>Saving will remove the previous signature from this role. Published copies stay unchanged.</small>}
        {src && <details className="ink-controls">
          <summary>Adjust size and position</summary>
          {[['scale','Size'],['offset_x','Horizontal'],['offset_y','Vertical']].map(([key,label]) =>
            <label key={key}>{label}
              <input type="range" aria-label={label} min={key==='scale'?30:-50} max={key==='scale'?100:50}
                disabled={key!=='scale' && layout.scale===100}
                value={layout[key]} onChange={e => {setLayout({...layout,[key]:Number(e.target.value)});setDirty(true)}}/>
              <output>{layout[key]}%</output>
            </label>)}
          <button type="button" onClick={() => {setLayout(standard);setDirty(true)}}>Reset position and size</button>
        </details>}
        {attaching && <label className="ink-confirm">
          <input type="checkbox" checked={allowed} onChange={e => setAllowed(e.target.checked)} required/>
          I have permission to use this signature for the {roleName} role.
        </label>}
      </fieldset>}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button type="button" disabled={busy} onClick={dismiss}>{viewing ? 'Close' : 'Cancel'}</button>
        {!viewing && <button type="submit" className={removing ? 'danger' : 'primary'}
          disabled={busy || (!removing && (!dirty || (attaching && !allowed)))}>
          {busy ? 'Working…' : removing ? 'Remove signature' : 'Save changes'}
        </button>}
      </footer>
    </form>
  </dialog>
}

function defaultsFrom(data) {
  return Object.fromEntries(data.roles.flatMap(r => [
    [r.role+'_full_name',r.full_name], [r.role+'_position',r.position],
  ]))
}

export default function SignatorySettings({ notify, setSignatoryDefaults }) {
  const [data,setData] = useState(null)
  const [editor,setEditor] = useState(null)
  const [error,setError] = useState('')
  const [retry,setRetry] = useState(0)
  useEffect(() => {
    let active = true
    request('schedule-signatories/').then(result => { if (active) {setData(result); setSignatoryDefaults(defaultsFrom(result))} })
      .catch(err => {if (active) setError(err.message)})
    return () => {active=false}
  },[retry,setSignatoryDefaults])
  function open(row,intent) {notify(''); setEditor({row,intent})}
  function saved(next,message) {
    setData(next)
    setSignatoryDefaults(defaultsFrom(next))
    setEditor(null)
    notify(message,true)
  }
  return <section className="record-group ink-settings">
    <div className="group-heading"><h2>Schedule signatories</h2>
      <button type="button" disabled={!data && !error} onClick={() => {setData(null);setError('');setRetry(n=>n+1)}}>Refresh</button>
    </div>
    <p>Set the names and positions for new curriculums. Existing sections keep their own details.</p>
    {error ? <p role="alert">{error}</p> : !data ? <p role="status">Loading signatories…</p> :
      <RecordsTable label="Schedule signatories" columns={['Role','Full name','Position','Signature']}
        rows={data.roles.map(r => ({...r,id:r.role}))} cells={r => [titles[r.role],r.full_name || 'Not set',r.position,
          <span key="status" className={'ink-status'+(r.asset_id?' attached':'')}>{r.asset_id?'Uploaded':'Missing'}</span>]}
        actions={row => <>
          <button type="button" onClick={() => open(row,'edit')}>Edit</button>
          <MoreActions name={titles[row.role]} onPick={intent => open(row,intent)}
            choices={row.asset_id ? [['view','Preview signature'],['upload','Replace signature'],['remove','Remove signature']] :
              [['upload','Upload signature']]}/>
        </>}/>}
    <p className="button-note">Signatures are optional. Only the director can authorize signed copies during publication. Public schedules always omit the images.</p>
    {editor && <Editor {...editor} data={data} close={() => setEditor(null)} saved={saved}/>}
  </section>
}

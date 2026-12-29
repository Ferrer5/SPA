import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { SignatureOptions, SignatureStatus } from './SignatureOptions'
import { SignatureSample, SignatoryActions, SignatoryEditor } from './SignatorySettings'
import { hasSignatures } from './curriculumFlow'

const complete = {status:'Draft',signature_images:{available:['maker','approver','checker']}}
const missing = {status:'Draft',signature_images:{available:['maker','checker']}}

describe('Director copy controls', () => {
  it('checks specific roles and identifies missing images', () => {
    expect(hasSignatures(complete)).toBe(true)
    expect(hasSignatures({signature_images:{available:['maker','maker','checker']}})).toBe(false)
    expect(render(<SignatureStatus section={missing}/>)).toContain('Missing for Approved')
  })
  it('defaults to physical signing even when all images are available', () => {
    const html = render(<SignatureOptions sections={[complete]} value={false} confirm/>)
    expect(html).toMatch(/<input [^>]*checked=""[^>]*value="physical"/)
    expect(html).not.toContain('name="consent"')
  })
  it('blocks partial bulk signing and requires explicit authorization for complete selections', () => {
    const blocked = render(<SignatureOptions sections={[complete,missing]} value={false} confirm/>)
    expect(blocked).toMatch(/<input [^>]*disabled=""[^>]*value="signed"/)
    expect(blocked).toContain('You can still publish without them')
    const ready = render(<SignatureOptions sections={[complete,complete]} value confirm/>)
    expect(ready).toMatch(/<input type="checkbox"[^>]*required=""[^>]*name="consent"/)
    expect(ready).toContain('each selected schedule')
    expect(ready).not.toContain('checked="" name="consent"')
  })
  it('reports signed availability only on an authorized publication', () => {
    expect(render(<SignatureStatus section={{...complete,status:'Published'}}/>)).toContain('Signed director copy available')
    expect(render(<SignatureStatus section={{status:'Published'}}/>)).toContain('physical signing')
  })
  it('explains when a published authorization no longer matches the document', () => {
    const section = {status:'Published',signature_images:{available:[],invalid:true}}
    const html = render(<SignatureStatus section={section}/>)
    expect(html).toContain('Signed copy unavailable')
    expect(html).not.toContain('physical signing')
    expect(hasSignatures(section)).toBe(false)
  })
  it('keeps the image inside the preview box and renders names as text', () => {
    const html = render(<SignatureSample role="maker" full_name={'Test <example>'} position="Title" src="/asset/"
      layout={{scale:70,offset_x:50,offset_y:-50}}/>)
    expect(html).toContain('width:70%;height:70%;left:30%;top:0%')
    expect(html).toContain('Test &lt;example&gt;')
  })
})

describe('Signatory actions', () => {
  const row = {role:'maker',full_name:'Test Director',position:'Director',asset_id:7,official_id:1,
    scale:85,offset_x:0,offset_y:0}
  const data = {officials:[]}
  const editor = (intent, options={}) => render(<SignatoryEditor {...{row,data,intent}} {...options}/>)
  it('separates identity fields from the image chooser', () => {
    const edit = editor('edit')
    expect(edit).toContain('Edit signatory')
    expect(edit).toContain('Full name')
    expect(edit).not.toMatch(/type="file"|Choose image|type="range"/)
    for (const action of ['upload','replace']) {
      const html = editor(action, {row:action==='upload' ? {...row,asset_id:null} : row})
      expect(html).toContain(action==='upload' ? 'Upload signature' : 'Replace signature')
      expect(html).toContain('Choose image')
      expect(html).toContain('type="file"')
      expect(html).not.toMatch(/Edit signatory|ink-person|Save changes/)
      expect(html).toMatch(/disabled=""[^>]*>Save signature/)
    }
  })
  it('offers relevant choices for blank, assigned and signed roles', () => {
    const menu = current => render(<SignatoryActions row={current} rows={[row]}/>)
    const blank = menu({...row,full_name:'',asset_id:null})
    expect(blank).toContain('Preview layout')
    expect(blank).not.toContain('Upload signature')
    const ready = menu({...row,role:'approver',asset_id:null})
    expect(ready).toContain('Upload signature')
    expect(ready).toContain('Reuse from Prepared by')
    expect(ready).not.toContain('Remove signature')
    const signed = menu(row)
    for (const label of ['Preview signature','Replace signature','Adjust size and position','Remove signature']) {
      expect(signed).toContain(label)
    }
    expect(signed).not.toContain('Reuse from')
  })
  it('keeps preview read-only and exposes adjustments separately from removal', () => {
    expect(editor('view')).not.toMatch(/<input|type="submit"/)
    expect(editor('adjust')).toContain('Save placement')
    expect(editor('adjust').match(/type="range"/g)).toHaveLength(3)
    expect(editor('remove')).toContain('Remove signature?')
    expect(editor('remove')).not.toMatch(/<input|Save changes/)
    const reuse = editor('reuse',{reuse:{...row,role:'approver'}})
    expect(reuse).toContain('permission to use this signature')
    expect(reuse).not.toContain('type="file"')
  })
})

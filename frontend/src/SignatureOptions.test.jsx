import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { SignatureOptions, SignatureStatus } from './SignatureOptions'
import { SignatureSample } from './SignatorySettings'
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
  it('keeps the image inside the preview box and renders names as text', () => {
    const html = render(<SignatureSample role="maker" full_name={'Test <example>'} position="Title" src="/asset/"
      layout={{scale:70,offset_x:50,offset_y:-50}}/>)
    expect(html).toContain('width:70%;height:70%;left:30%;top:0%')
    expect(html).toContain('Test &lt;example&gt;')
  })
})

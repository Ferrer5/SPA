import { hasSignatures, roles } from './curriculumFlow'

export function SignatureStatus({ section }) {
  const missing = roles.filter(([role]) => !section.signature_images?.available?.includes(role))
  if (section.status === 'Published' && section.signature_images?.invalid) return <p className="ink-availability" role="alert">
    Signed copy unavailable. Unpublish, review and authorize the schedule again.
  </p>
  if (section.status === 'Published') return <p className="ink-availability">
    {missing.length ? 'Published for physical signing.' : 'Signed director copy available in the print preview.'} Public copies are unsigned.
  </p>
  return <p className="ink-availability"><strong>Signature images · {3-missing.length} of 3</strong>
    {!!missing.length && <> — Missing for {missing.map(([,label]) => label).join(', ')}. Check the names, positions and images in School Settings → Signatories.</>}
  </p>
}

export function SignatureOptions({ sections, value, change, confirm }) {
  const ready = sections.length > 0 && sections.every(hasSignatures)
  return <div className="copy-options" role="group" aria-label="Director print options">
    <strong>Director print options</strong>
    <label className="ink-choice"><input type="radio" name="printMode" value="physical" checked={!value} onChange={() => change(false)}/>
      Without signatures · for physical signing</label>
    <label className="ink-choice"><input type="radio" name="printMode" value="signed" checked={value} disabled={!ready} onChange={() => change(true)}/>
      With signatures · director copy only</label>
    {!ready && <small>All three images are required for a signed copy. You can still publish without them.</small>}
    {ready && value && (confirm ?
      <label className="ink-choice"><input type="checkbox" name="consent" required/>
        I have authorization to apply all three signatures to {sections.length === 1 ? 'this schedule' : 'each selected schedule'}.</label> :
      <small>Confirm authorization when publishing. Draft previews and public copies stay unsigned.</small>)}
  </div>
}

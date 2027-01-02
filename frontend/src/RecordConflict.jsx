function display(value) {
  if (typeof value === 'boolean') return value ? 'Active' : 'Inactive'
  return String(value ?? '') || 'Empty'
}

export default function RecordConflict({ conflict, previous, review }) {
  if (!conflict) return null
  const { current, changed } = conflict
  return <div className="review-changes" role="alert">
    <strong>Another save changed this record.</strong>
    <ul>{changed.map(key => <li key={key}>
      {key.replaceAll('_',' ')} · {display(previous[key])} → {display(current[key])}
    </li>)}</ul>
    <p>Your entries are still here. Review will update untouched fields and keep your edits. Check the form before saving again.</p>
    <button type="button" className="secondary" onClick={() => review(current)}>Review latest values</button>
  </div>
}

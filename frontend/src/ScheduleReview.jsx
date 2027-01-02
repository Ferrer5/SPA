import { SignatureOptions, SignatureStatus } from './SignatureOptions'
import { duration, reviewChecks, codeCollisions } from './curriculumFlow'

function result(key, state, report) {
  if (state === 'pending') return key.endsWith('_conflicts') ? 'No meetings yet' : 'Awaiting subjects'
  if (key === 'hours') {
    const {scheduled_minutes:actual, required_minutes:target} = report
    return (actual%60 || target%60) ? duration(actual)+' / '+duration(target) :
      actual/60+' / '+target/60+' hours'
  }
  if (key === 'instructors') return report.assigned+' / '+report.components+' assigned'
  if (state !== 'pass') return 'Needs review'
  return key.endsWith('_conflicts') ? 'None' : 'Complete'
}

export function ScheduleChecks({ section, go, readonly }) {
  const report = section.validation
  if (!reviewChecks.every(([key]) => report?.checks?.[key])) return <p role="alert">Reopen the curriculum to load the schedule checks.</p>
  return <div className="schedule-checks">
    <table aria-label={'Schedule validation for '+section.name}>
      <thead><tr><th scope="col">Validation</th><th scope="col">Result</th></tr></thead>
      <tbody>{reviewChecks.map(([key,label,step]) => {
        const {state, issues} = report.checks[key]
        const ok = state === 'pass'
        return <tr key={key}>
          <th scope="row">{label}</th>
          <td><span className={'check-result '+state}>
            <span aria-hidden="true">{ok ? '✓' : state === 'pending' ? '–' : '!'}</span>
            {result(key,state,report)}
          </span>
          {!!issues.length && <ul>{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
          {state === 'attention' && go && !readonly && <button type="button" className="flow-link"
            aria-label={'Review '+label.toLowerCase()} onClick={() => go(step)}>Review →</button>}
          </td>
        </tr>
      })}</tbody>
    </table>
  </div>
}

export default function ScheduleReview({ section, go, action, refresh, busy, publishable, readonly, signedCopy, chooseCopy }) {
  const duplicates = codeCollisions(section,section.curriculum_subjects.map(s => s.subject))
  return <>
    {duplicates.length > 0 && <p role="alert" className="review-changes">
      Shared printed codes · {duplicates.flat().map(s => s.code+' — '+s.title).join(' · ')}
      {!readonly && <button type="button" onClick={() => go(1)}>Review subjects</button>}
    </p>}
    <div className="flow-heading">
      <h2>{section.status === 'Published' ? 'Published schedule' : publishable ? 'Ready to publish' : 'Review schedule'}</h2>
      <button className="secondary" disabled={busy} onClick={() => refresh('Schedule checks updated.')}>Recheck</button>
    </div>
    <p>{section.class_type_name} · {section.student_count} students · Adviser {section.adviser_name}</p>
    {section.major && <p>Major: {section.major}</p>}
    {section.assignment && <p>Assignment: {section.assignment}</p>}
    <h3>Schedule validation</h3>
    <ScheduleChecks {...{section,go,readonly}}/>
    <SignatureStatus section={section}/>
    {!readonly && <SignatureOptions sections={[section]} value={!!signedCopy} change={chooseCopy}/>}
    <div className="flow-tools">
      <button className="secondary" disabled={busy} onClick={() => action('print')}>Preview official schedule</button>
      <button className="flow-link" disabled={busy} onClick={() => action('validate')}>View checks by subject</button>
    </div>
    {!publishable && !readonly && <p className="button-note" id="publication-help">
      Resolve all highlighted checks before publishing. You can save this draft and return later.
    </p>}
  </>
}

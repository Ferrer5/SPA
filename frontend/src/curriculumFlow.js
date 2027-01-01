import { request } from './actionClient'
import { minutes } from './availability'

export const scheduleLabels = {
  empty: 'Unscheduled', partial: 'Partially scheduled', complete: 'Fully scheduled', invalid: 'Invalid schedule',
}

export const steps = ['Details','Subjects','Instructors','Schedule','Review']
export const roles = [['maker','Prepared by'],['checker','Certified True & Correct'],['approver','Approved']]
export const signed = section => roles.every(([role]) => section?.[role+'_full_name']?.trim() && section[role+'_position']?.trim())

export function hasSignatures(section) {
  return roles.every(([key]) => section.signature_images?.available?.includes(key))
}

export function duration(value) {
  const n = Math.abs(value)
  const text = [n >= 60 && Math.floor(n/60)+'h', (n%60 || !n) && n%60+'m'].filter(Boolean).join(' ')
  return value < 0 ? text+' over' : text
}

export function teamFor(item, kind) {
  return item[kind+'_instructors'] ?? [item[kind+'_instructor']].filter(Boolean)
}

export function components(section, edits = {}) {
  return (section?.curriculum_subjects || []).flatMap(item => ['lec','lab'].map(kind => {
    const key = item.id+'/'+kind
    const required = Math.round(item['copied_'+kind+'_hours']*60)
    const component = kind.toUpperCase()
    const meetings = item.meetings?.filter(m => m.component === component)
    const booked = meetings ? meetings.reduce((n,m) => n + minutes(m.end_time) - minutes(m.start_time),0)
      : item.scheduled_minutes?.[component] ?? (required - Math.round(item[kind+'_remaining']*60))
    const saved = teamFor(item,kind)
    const value = Object.hasOwn(edits,key) ? edits[key] : saved
    const instructors = Array.isArray(value) ? value : [value].filter(Boolean)
    return {key, item, kind, component, saved, instructors, instructor:instructors[0] ?? null, required, booked, left:required-booked, meetings}
  }).filter(c => c.required > 0))
}

export function progress(rows) {
  const total = key => rows.reduce((sum,row) => sum + row[key],0)
  return {assigned:rows.filter(c => c.instructor).length, required:total('required'), booked:total('booked')}
}

export const reviewChecks = [
  ['details','Curriculum details',0],
  ['subjects','Subject assignments',1],
  ['instructors','Instructor assignments',2],
  ['hours','Required weekly hours',3],
  ['instructor_conflicts','Instructor conflicts',3],
  ['room_conflicts','Room conflicts',3],
  ['section_conflicts','Section conflicts',3],
  ['break_conflicts','Break period conflicts',3],
  ['signatories','Signatories',0],
]

export function readyToPublish(section) {
  return section.publish_ready === true && section.schedule_ready && signed(section) &&
    reviewChecks.every(([key]) => section.validation?.checks?.[key]?.state === 'pass')
}

export function firstIncomplete(section) {
  if (!section) return 0
  if (section.status === 'Published') return 4
  const checks = section.validation?.checks
  if (!signed(section) || checks?.details?.state === 'attention' || checks?.signatories?.state === 'attention') return 0
  if (checks?.subjects?.state === 'attention') return 1
  if (!section.curriculum_subjects.length) return 1
  const rows = components(section)
  if (!rows.length) return 1
  if (rows.some(c => !c.instructor) || checks?.instructors?.state === 'attention') return 2
  return section.schedule_ready ? 4 : 3
}

export function subjectOptions(subjects, section, rates) {
  const catalog = new Map(subjects.filter(s => s.is_active).map(s => [s.id, {
    ...s, lec:s.lec_units*rates.lec_minutes_per_unit, lab:s.lab_units*rates.lab_minutes_per_unit,
  }]))
  for (const item of section.curriculum_subjects) {
    catalog.set(item.subject, {
      id:item.subject, code:item.subject_code, title:item.subject_title,
      lec_units:item.copied_lec_units, lab_units:item.copied_lab_units,
      lec:Math.round(item.copied_lec_hours*60), lab:Math.round(item.copied_lab_hours*60),
      is_active:catalog.has(item.subject), saved:true,
    })
  }
  return [...catalog.values()].sort((a,b) => a.code.localeCompare(b.code,undefined,{numeric:true}))
}

export async function saveDraft(section, details, selection, assignments) {
  const commit = confirmation => request('actions/curricula/', 'POST', {
    action:'save-draft', ids:[section.id], digest:section.schedule_digest, details, assignments,
    selection:selection && {
      clear_selection:!selection.length, subject_ids:selection,
      assignments:section.curriculum_subjects.map(i => [i.id,i.subject]),
    },
    confirmation,
  }).then(result => result.section)
  try { return await commit() }
  catch (error) {
    const {removals, confirmation} = error.body || {}
    if (!confirmation || !removals) throw error
    const review = removals.map(r => r.code+' · '+r.teacher_count+' instructors · '+r.meeting_count+' meetings')
    if (!window.confirm('Remove these subjects and their assignments and meetings? This cannot be undone.\n\n'+review.join('\n'))) return null
    return commit(confirmation)
  }
}

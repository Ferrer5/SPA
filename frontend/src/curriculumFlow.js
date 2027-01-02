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

export async function saveDraft(section, details, selection, assignments, catalog) {
  let review = selection && reviewedSubjects(section,selection,catalog.subjects,catalog.rates)
  let confirmation
  let checkedCodes = false
  // Either review may become stale again, even while the confirmation is open.
  for (;;) {
    if (selection && !checkedCodes) {
      const collisions = codeCollisions(section,selection,review).filter(group => group.some(row => !row.saved))
      if (collisions.length) {
        const list = collisions.flat().map(row => (row.saved ? 'Saved' : 'Catalog')+' · '+row.code+' · '+row.title)
        if (!window.confirm('Different subjects share a printed code. Keep these records separate? Cancel to revise the selection.\n\n'+list.join('\n'))) return null
      }
      checkedCodes = true
    }
    try {
      const result = await request('actions/curricula/', 'POST', {
        action:'save-draft', ids:[section.id], digest:section.schedule_digest, details, assignments,
        selection:selection && {
          clear_selection:!selection.length, subject_ids:selection, review,
          assignments:section.curriculum_subjects.map(i => [i.id,i.subject]),
        },
        confirmation,
      })
      return result.section
    } catch (error) {
      const body = error.body || {}
      if (body.selection_review && review) {
        const changes = changedRequirements(review,body.selection_review)
        if (!changes.length) throw error
        if (!window.confirm('Subject requirements changed. Accept the current values and continue saving?\n\n'+changes.join('\n\n'))) return null
        review = body.selection_review
        catalog.accept(review)
        checkedCodes = false
        confirmation = undefined
      } else if (body.confirmation && body.removals) {
        const lines = body.removals.map(r => r.code+' · '+r.title+' · '+r.teacher_count+' instructors · '+r.meeting_count+' meetings')
        if (!window.confirm('Remove these subjects and their assignments and meetings? This cannot be undone.\n\n'+lines.join('\n'))) return null
        confirmation = body.confirmation
      } else throw error
    }
  }
}

export function reviewedSubjects(section, ids, subjects, rates) {
  const saved = new Set(section.curriculum_subjects.map(item => item.subject))
  const catalog = new Map(subjects.map(s => [s.id,s]))
  const selected = {}
  for (const id of ids) {
    if (saved.has(id)) continue
    const subject = catalog.get(id)
    if (!subject || !rates) throw new Error('Reopen Subjects to review the current catalog and conversion rates.')
    const {code,title,lec_units,lab_units} = subject
    selected[id] = {code,title,lec_units,lab_units}
  }
  return {subjects:selected,lec_minutes_per_unit:rates?.lec_minutes_per_unit,lab_minutes_per_unit:rates?.lab_minutes_per_unit}
}

export function codeCollisions(section, ids, review) {
  const records = new Map(section.curriculum_subjects.map(s => [s.subject,{code:s.subject_code,title:s.subject_title,saved:true}]))
  const groups = new Map()
  for (const id of ids) {
    const row = records.get(id) || review.subjects[id]
    if (!row) continue
    const code = row.code.trim().toLowerCase()
    if (!groups.has(code)) groups.set(code,[])
    groups.get(code).push(row)
  }
  return [...groups.values()].filter(group => group.length > 1)
}

function requirements(subject, rates) {
  const {code,title,lec_units,lab_units} = subject
  const lec = rates.lec_minutes_per_unit, lab = rates.lab_minutes_per_unit
  return code+' · '+title+' · LEC '+lec_units+' × '+lec+' min · LAB '+lab_units+' × '+lab+' min · '+duration(lec*lec_units+lab*lab_units)
}

export function changedRequirements(before, after) {
  return Object.entries(after.subjects).flatMap(([id,current]) => {
    const previous = before.subjects[id]
    if (!previous) throw new Error('Reopen Subjects to verify this selection.')
    const from = requirements(previous,before), to = requirements(current,after)
    return from === to ? [] : ['Reviewed · '+from+'\nCurrent · '+to]
  })
}

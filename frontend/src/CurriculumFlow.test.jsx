import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { components, firstIncomplete, progress, readyToPublish, roles, subjectOptions } from './curriculumFlow'
import { days } from './availability'
import RecordEditor from './RecordEditor'
import { recordFields } from './recordFields'
import WeekGrid from './WeekGrid'
import ScheduleWeek from './ScheduleWeek'
import ResourceSchedule from './ResourceSchedule'
import CurriculumWorkspace from './CurriculumWorkspace'
import CurriculumInstructors from './CurriculumInstructors'

const signatures = Object.fromEntries(roles.flatMap(([role]) =>
  [[role+'_full_name','Demo'],[role+'_position','Dean']]))
const item = {id:5, subject:9, subject_code:'CC 111', subject_title:'Introduction to Computing',
  copied_lec_units:2, copied_lab_units:1, copied_lec_hours:2, copied_lab_hours:3,
  lec_instructor:1, lab_instructor:null, meetings:[]}
const draft = {...signatures, status:'Draft', curriculum_subjects:[item],id:8}
const shift = {id:1, name:'Day',starts_at:'07:00:00',ends_at:'19:00:00'}

describe('Curriculum workflow', () => {
  it('keeps optional major and assignment separate from the program in create and edit', () => {
    const programs = [{id:4,program_code:'BIT-CT',program_title:'Industrial Technology – Computer Technology'}]
    for (const section of [null, {...draft,program:4,major:'Old specialization',assignment:'Old duty'}]) {
      const html = renderToStaticMarkup(<CurriculumWorkspace entryStep={0} section={section}
        programs={programs} teachers={[]} classTypes={[shift]} signatoryDefaults={signatures}/>)
      expect(html).toContain('placeholder="BSIT - 1A"')
      expect(html).toContain('BIT-CT — Industrial Technology – Computer Technology')
      for (const field of ['major','assignment']) {
        const input = html.match(new RegExp('<input[^>]*name="'+field+'"[^>]*>'))[0]
        expect(input).toContain('value="'+(section?.[field] ?? '')+'"')
        expect(input).not.toContain('required')
        expect(input).toContain('maxLength="200"')
      }
      for (const name of ['name','program','student_count','class_type','adviser']) {
        expect(html).toContain('name="'+name+'"')
      }
    }
  })
  it('resumes at the first incomplete step, including partial assignments', () => {
    expect(firstIncomplete(null)).toBe(0)
    expect(firstIncomplete({...draft,curriculum_subjects:[]})).toBe(1)
    expect(firstIncomplete(draft)).toBe(2)
    const assigned = {...draft,curriculum_subjects:[{...item,lab_instructor:2}]}
    expect(firstIncomplete(assigned)).toBe(3)
    expect(firstIncomplete({...assigned,schedule_ready:true})).toBe(4)
    expect(firstIncomplete({...draft,status:'Published'})).toBe(4)
  })
  it('keeps distinct codes, excludes zero-hour parts and totals minutes exactly', () => {
    const rows = components({curriculum_subjects:[
      {...item,subject_code:'CC 112',copied_lab_hours:0,copied_lec_hours:1.016667,
        meetings:[{component:'LEC',start_time:'07:00',end_time:'08:01'}]},
      {...item,id:6,subject_code:'CC 112L',copied_lec_hours:0,copied_lab_hours:9},
    ]},{'6/lab':2})
    expect(rows.map(r => [r.item.subject_code,r.component,r.instructor])).toEqual([['CC 112','LEC',1],['CC 112L','LAB',2]])
    expect(progress(rows)).toEqual({assigned:2,required:601,booked:61})
  })
  it('applies changed rates only to new selections and preserves inactive snapshots', () => {
    const rows = subjectOptions([
      {id:9,is_active:false,code:'NEW',lec_units:1,lab_units:2},
      {id:10,is_active:true,code:'OTHER',lec_units:2,lab_units:1},
      {id:11,is_active:false,code:'HIDDEN'},
    ],draft,{lec_minutes_per_unit:45,lab_minutes_per_unit:150})
    expect(rows.map(r => [r.code,r.lec,r.lab])).toEqual([['CC 111',120,180],['OTHER',90,150]])
  })
  it('offers to repair a conflicting assignment only if all bookings agree', () => {
    const teachers = [{id:1,first_name:'Old',is_active:true}, {id:2,first_name:'Booked',is_active:true}]
    const show = ids => {
      const meetings = ids.map(instructor => ({instructor,component:'LEC',start_time:'08:00',end_time:'09:00'}))
      const rows = components({curriculum_subjects:[{...item,meetings}]})
      return renderToStaticMarkup(<CurriculumInstructors section={draft} teachers={teachers} rows={rows}/>)
    }
    expect(show([2])).toContain('Assign Booked to match bookings')
    expect(show([1])).not.toContain('to match bookings')
    expect(show([2,1])).toContain('Different instructors are booked')
    expect(show([2,1])).not.toContain('to match bookings')
  })
  it('blocks plotting while a required component has no instructor', () => {
    const html = renderToStaticMarkup(<CurriculumWorkspace section={draft} teachers={[]} classTypes={[shift]}/>)
    expect(html).toContain('1 of 2 assigned')
    expect(html).toMatch(/<button class="primary"[^>]*disabled=""[^>]*>Next · Schedule/)
    expect(html).toContain('Assign every required LEC and LAB instructor first.')
  })
})

describe('Review and publication', () => {
  const checks = Object.fromEntries(['details','subjects','instructors','hours','instructor_conflicts',
    'room_conflicts','section_conflicts','break_conflicts','signatories'].map(key => [key,{state:'pass',issues:[]}]))
  const validation = {checks, scheduled_minutes:300, required_minutes:300, components:2, assigned:2}
  const ready = {...draft, name:'BSIT 1', validation, publish_ready:true, schedule_ready:true,
    curriculum_subjects:[{...item,lab_instructor:2}]}
  const review = section => renderToStaticMarkup(<CurriculumWorkspace section={section} entryStep={4}
    teachers={[]} classTypes={[shift]}/>)

  it('shows nine checks and all final actions for a complete draft', () => {
    const html = review(ready)
    expect(html.match(/scope="row"/g)).toHaveLength(9)
    for (const text of ['5 / 5 hours','2 / 2 assigned','Back','Preview official schedule','Save draft','Publish schedule']) {
      expect(html).toContain(text)
    }
    expect(readyToPublish(ready)).toBe(true)
  })
  it('requires a full server report, all checks and the saved signatories', () => {
    expect(readyToPublish({...ready, maker_position:''})).toBe(false)
    expect(readyToPublish({...ready, publish_ready:false})).toBe(false)
    expect(readyToPublish({...ready, validation:undefined})).toBe(false)
    for (const key of Object.keys(checks)) {
      const partial = {...checks, [key]:{state:'pending',issues:[]}}
      expect(readyToPublish({...ready, validation:{...validation,checks:partial}})).toBe(false)
      delete partial[key]
      expect(readyToPublish({...ready, validation:{...validation,checks:partial}})).toBe(false)
    }
  })
  it('points to the failing checks and disables publication until they pass', () => {
    const problem = {state:'attention',issues:['CC 111 LAB · 15 minutes remaining.']}
    const html = review({...ready, validation:{...validation, scheduled_minutes:285, checks:{...checks,hours:problem}}})
    expect(html).toContain('4h 45m / 5h')
    expect(html).toContain(problem.issues[0])
    expect(html).toContain('Review required weekly hours')
    expect(html).toMatch(/disabled=""[^>]*>Publish schedule/)
  })
  it('keeps published schedules read only and allows closing', () => {
    const html = review({...ready,status:'Published'})
    expect(html).toContain('>Close</button>')
    expect(html).not.toContain('>Publish schedule</button>')
    expect(html).not.toContain('>Save draft</button>')
  })
})

describe('Director record actions', () => {
  const dialog = (row,blocked) => renderToStaticMarkup(<RecordEditor {...recordFields('rooms',row)}
    remove={blocked} blocked={blocked} impact={blocked ? 'Linked record' : undefined}/>)
  it('uses a blank add form and prefilled edit form with a cancel button', () => {
    expect(dialog()).toContain('value=""')
    const edit = dialog({name:'Room 1'})
    expect(edit).toContain('value="Room 1"')
    expect(edit).toContain('type="button" class="secondary">Cancel')
    expect(edit).toContain('Change a field to enable Save.')
  })
  it('explains protected records and blocks removal', () => {
    const html = dialog({name:'Room 1'},true)
    expect(html).toContain('Linked record')
    expect(html).toMatch(/class="danger" disabled=""[^>]*>Remove/)
  })
})

describe('Seven-day timetables', () => {
  it('keeps empty days for public, instructor and room schedules', () => {
    const report = {assignments:[],meetings:[],blocks:[],breaks:[]}
    const grids = [<ScheduleWeek key="class" data={report}/>,...['teachers','rooms'].map(kind =>
      <ResourceSchedule key={kind} row={{name:'Test'}} action="schedule" kind={kind} report={report} shifts={[shift]}/>)]
    for (const grid of grids) {
      const html = renderToStaticMarkup(grid)
      for (const day of days) expect(html).toContain('scope="col">'+day+'</th>')
    }
  })
  it('merges a Sunday lab, shows the exact interval and blocks breaks on all seven days', () => {
    const html = renderToStaticMarkup(<WeekGrid shifts={[shift]} onPick={() => {}}
      breaks={[{break_name:'Lunch',start_time:'12:00',end_time:'13:00'}]}
      meetings={[{day:'Sunday',code:'CC 111',component:'LAB',start_time:'13:15',end_time:'16:15'}]}/>)
    expect(html.match(/Lunch/g)).toHaveLength(7)
    expect(html.match(/CC 111 LAB/g)).toHaveLength(1)
    expect(html).toContain('1:15–4:15 PM')
    expect(html).toContain('rowSpan="4"')
    expect(html).not.toContain('Plot Sunday 2:00 PM')
    expect(html).not.toContain('Plot Monday 12:00 PM')
  })
})

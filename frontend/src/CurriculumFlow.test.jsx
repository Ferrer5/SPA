import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { changedRequirements, codeCollisions, reviewedSubjects, components, firstIncomplete, progress, readyToPublish, roles, subjectOptions } from './curriculumFlow'
import { suggestedDuration } from './meetingConflicts'
import { days } from './availability'
import { matchesRoomChange, reviewedMeetingIds, roomReviewRows, sectionRooms } from './roomReview'
import RecordEditor from './RecordEditor'
import { recordFields } from './recordFields'
import WeekGrid from './WeekGrid'
import PlotSchedule from './PlotSchedule'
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

describe('Room changes', () => {
  const start = {day:'Monday',start_time:'08:00',end_time:'09:00'}
  const meetings = [{...start,id:1},{...start,id:2,day:'Friday'},{...start,id:3,day:'Sunday',shared_session:7}]
  const blocked = day => ({bookings:[{id:-1,room:5,day,start:480,end:540,unavailable:true}]})

  it('never swaps one selected meeting for another on a recheck', () => {
    const selected = reviewedMeetingIds(roomReviewRows(meetings,5,blocked('Monday')),null)
    expect(selected).toEqual([2])
    const changed = roomReviewRows(meetings,5,blocked('Friday'))
    expect(reviewedMeetingIds(changed,selected)).toEqual([])
    expect(reviewedMeetingIds(changed,[1])).toEqual([1])
    expect(reviewedMeetingIds(changed,[])).toEqual([])
  })

  it('ignores the meeting itself and adjacent times and excludes unresolved legacy records', () => {
    const bookings = [{id:1,room:5,day:'Monday',start:480,end:540},{id:9,room:5,day:'Friday',start:540,end:600}]
    expect(reviewedMeetingIds(roomReviewRows(meetings,5,{bookings}),null)).toEqual([1,2])
  })

  it('allows authorized instructor overlaps to move rooms while preserving room conflicts', () => {
    const meeting = {...meetings[0],instructor_overlaps:[{section:'BSIT - 4A',room:'Room 401'}]}
    expect(reviewedMeetingIds(roomReviewRows([meeting],5,{bookings:[]}),null)).toEqual([1])
    expect(reviewedMeetingIds(roomReviewRows([meeting],5,blocked('Monday')),null)).toEqual([])
  })

  it('verifies every requested meeting after an interrupted save', () => {
    const section = {default_room:5, curriculum_subjects:[{meetings:meetings.map(m => ({...m,room:5}))}]}
    expect(matchesRoomChange(section,5)).toBe(true)
    expect(matchesRoomChange(section,null)).toBe(false)
    expect(matchesRoomChange(section,5,[1,2])).toBe(true)
    expect(matchesRoomChange(section,5,[1,3])).toBe(false)
    expect(matchesRoomChange(section,5,[1,99])).toBe(false)
    section.curriculum_subjects[0].meetings[1].room = 4
    expect(matchesRoomChange(section,5,[1,2])).toBe(false)
  })

  it('uses the current room name and active state when reopening a draft', () => {
    const stale = [{id:5,name:'Lab',is_active:true}]
    const section = {default_room:5,default_room_name:'Annex',default_room_active:false}
    expect(sectionRooms(section,stale)).toEqual([{id:5,name:'Annex',is_active:false}])
    expect(sectionRooms(section,[])).toEqual(sectionRooms(section,stale))
    expect(stale[0].name).toBe('Lab')
  })
})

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
  it('counts a team once and protects each scheduled instructor, including identical names', () => {
    const teachers = [1,2,3].map(id => ({id,is_active:true,first_name:'Jo',last_name:'Santos'}))
    const meetings = [1,2].map(instructor => ({instructor,day:instructor === 1 ? 'Monday' : 'Tuesday',
      component:'LEC',start_time:'08:00',end_time:'09:00'}))
    const section = {curriculum_subjects:[{...item,lec_instructors:[1,2,3],copied_lab_hours:0,meetings}]}
    const rows = components(section)
    expect(progress(rows)).toEqual({assigned:1,required:120,booked:120})
    expect(rows[0].left).toBe(0)
    expect(components(section,{'5/lec':[]})[0].instructor).toBeNull()
    const html = renderToStaticMarkup(<CurriculumInstructors teachers={teachers} rows={rows}/>)
    expect(html.match(/>Scheduled</g)).toHaveLength(2)
    expect(html).not.toContain('Some scheduled instructors are missing from this assignment')
    expect(html).toContain('Remove Jo Santos (T-003) from CC 111 LEC')
    expect(html).not.toContain('Remove Jo Santos (T-001)')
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
    const teachers = [{id:1,first_name:'Old',is_active:true}, {id:2,first_name:'Alex',is_active:true}]
    const show = ids => {
      const meetings = ids.map(instructor => ({instructor,component:'LEC',start_time:'08:00',end_time:'09:00'}))
      const rows = components({curriculum_subjects:[{...item,meetings}]})
      return renderToStaticMarkup(<CurriculumInstructors section={draft} teachers={teachers} rows={rows}/>)
    }
    expect(show([2])).toContain('Assign Alex to match the schedule')
    expect(show([1])).not.toContain('to match the schedule')
    expect(show([2,1])).toContain('Some scheduled instructors are missing from this assignment')
    expect(show([2,1])).not.toContain('to match the schedule')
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
  it('offers dragging for remaining time only and keeps the existing plot and edit controls', () => {
    const section = {...draft,curriculum_subjects:[{...item,lab_instructor:2,meetings:[
      {id:1,day:'Sunday',component:'LEC',start_time:'07:00',end_time:'09:00'},
      {id:2,day:'Tuesday',component:'LAB',start_time:'10:00',end_time:'11:15'},
    ]}]}
    const render = readonly => renderToStaticMarkup(<PlotSchedule section={section} rows={components(section)}
      teachers={[]} shift={shift} readonly={readonly}/>)
    const html = render(false)
    expect(html.match(/class="plot-subject"/g)).toHaveLength(1)
    expect(html).toContain('Select CC 111 LAB for scheduling')
    expect(html).toContain('1h 45m left')
    expect(html).toContain('>Schedule class</button>')
    expect(html).toContain('>Schedule</button>')
    expect(html).toContain('Edit Sun 07:00')
    expect(html).toContain('data-day="Tuesday" data-start="11:15"')
    expect(html).not.toContain('data-day="Tuesday" data-start="11:00"')
    expect(render(true)).not.toMatch(/plot-subject|week-slot|plot-list/)
  })
  it('offers active default rooms for drafts and keeps the control after the last meeting', () => {
    const rooms = [{id:1,name:'Hall',is_active:true},{id:2,name:'Lab',is_active:true},{id:3,name:'Retired',is_active:false}]
    const render = (default_room, meetings, readonly = false) => {
      const section = {...draft,default_room,curriculum_subjects:[{...item,copied_lab_hours:0,meetings}]}
      return renderToStaticMarkup(<PlotSchedule section={section} rows={components(section)}
        teachers={[]} rooms={rooms} shift={shift} readonly={readonly}/>)
    }
    const saved = {id:1,room:1,component:'LEC',day:'Tuesday',start_time:'08:00',end_time:'10:00'}
    expect(render(null,[])).toContain('Choose per meeting')
    expect(render(2,[])).not.toContain('Apply to existing meetings')
    const complete = render(2,[saved])
    expect(complete).toContain('aria-label="Default room"')
    expect(complete).toContain('selected="">Lab</option>')
    expect(complete).not.toMatch(/Retired|Subject to schedule/)
    expect(complete).toContain('Apply to existing meetings')
    expect(render(1,[saved])).not.toContain('Apply to existing meetings')
    expect(render(2,[{...saved,shared_session:45}])).toContain('Review the legacy meeting records')
    expect(render(3,[saved])).toContain('The saved room is unavailable')
    expect(render(2,[saved],true)).not.toMatch(/Default room|Apply to existing meetings/)
  })
  it('keeps empty days for public, instructor and room schedules', () => {
    const report = {assignments:[],meetings:[],blocks:[],breaks:[]}
    const grids = [<ScheduleWeek key="class" data={report}/>,...['teachers','rooms'].map(kind =>
      <ResourceSchedule key={kind} row={{name:'Test'}} action="schedule" kind={kind} report={report} shifts={[shift]}/>)]
    for (const grid of grids) {
      const html = renderToStaticMarkup(grid)
      for (const day of days) expect(html).toContain('scope="col">'+day+'</th>')
    }
  })
  it('distinguishes scheduled time from a subject assignment in the teacher view', () => {
    const report = {assignments:[{id:2,component:'LEC',section:'A',code:'CC 111',minutes:120,booked_minutes:0}],
      meetings:[],blocks:[],breaks:[]}
    const html = renderToStaticMarkup(<ResourceSchedule row={{first_name:'Alex'}} kind="teachers"
      action="schedule" report={report} shifts={[shift]}/>)
    expect(html).toContain('2h 0m required · 0h 0m scheduled for this instructor')
    expect(html).toContain('No classes scheduled this term.')
    expect(html).not.toMatch(/\bbook(?:ed|ings?)\b/i)
  })
  it('shows partially overlapping classes once each and keeps adjacent classes separate', () => {
    const html = renderToStaticMarkup(<WeekGrid shifts={[shift]} meetings={[
      {day:'Monday',code:'CC 214',component:'LEC',start:480,end:600,detail:'Room 201'},
      {day:'Monday',code:'IT 412',component:'LAB',start:540,end:660,detail:'Room 401'},
      {day:'Monday',code:'IT 310',component:'LEC',start:660,end:720,detail:'Room 402'},
    ]}/>)
    for (const room of ['201','401','402']) expect(html.split('Room '+room)).toHaveLength(2)
    expect(html).toContain('8:00–10:00 AM')
    expect(html).toContain('9:00–11:00 AM')
    expect(html).toContain('rowSpan="3"')
    expect(html).not.toContain('rowSpan="4"')
  })
  it('merges a Sunday lab, shows the exact interval and blocks breaks on all seven days', () => {
    const html = renderToStaticMarkup(<WeekGrid shifts={[shift]} onPick={() => {}}
      breaks={[{break_name:'Lunch',start_time:'12:00',end_time:'13:00'}]}
      meetings={[{day:'Sunday',code:'CC 111',component:'LAB',start_time:'13:15',end_time:'16:15'}]}/>)
    expect(html.match(/Lunch/g)).toHaveLength(7)
    expect(html.match(/CC 111 LAB/g)).toHaveLength(1)
    expect(html).toContain('1:15–4:15 PM')
    expect(html).toContain('rowSpan="4"')
    expect(html).not.toContain('Schedule class on Sunday 2:00 PM')
    expect(html).not.toContain('Schedule class on Monday 12:00 PM')
    expect(html).not.toContain('data-start="12:00"')
    expect(html).not.toContain('data-day="Sunday" data-start="14:00"')
    expect(html).toContain('data-day="Sunday" data-start="16:15"')
  })
})

describe('Draft scheduling safeguards', () => {
  it('sends an invalid instructor team back to assignments even with saved IDs', () => {
    const section = {...draft, curriculum_subjects:[{...item,lab_instructor:2}],
      validation:{checks:{instructors:{state:'attention'}}}}
    expect(firstIncomplete(section)).toBe(2)
  })

  it('keeps an overage visible in the list without meeting details', () => {
    const [lecture] = components({curriculum_subjects:[{...item,meetings:undefined,
      scheduled_minutes:{LEC:135,LAB:0},lec_remaining:0}]})
    expect(lecture.left).toBe(-15)
    expect(lecture.booked).toBe(135)
  })

  it('suggests a valid split up to the next meeting, break or closing time', () => {
    const data = {start:420,end:1140,breaks:[{start:720,end:780}],
      bookings:[{day:'Monday',start:600,end:660}]}
    const suggest = (day,start_time,left) => suggestedDuration(data,{day,start_time},left)
    expect(suggest('Monday','09:00',120)).toBe(60)
    expect(suggest('Tuesday','09:00',120)).toBe(120)
    expect(suggest('Monday','11:00',75)).toBe(45)
    expect(suggest('Monday','11:30',59)).toBeNull()
    expect(suggest('Monday','12:00',60)).toBeNull()
    expect(suggest('Monday','18:30',60)).toBe(30)
    expect(suggest('Monday','18:40',60)).toBeNull()
  })

  it('keeps empty slots usable for moving a fully scheduled class without offering a new class', () => {
    const meetings = [{id:8,code:'CC111',component:'LEC',day:'Monday',start:480,end:540}]
    const html = renderToStaticMarkup(<WeekGrid meetings={meetings} shifts={[shift]} onMove={()=>{}} onEdit={()=>{}}/>)
    expect(html).toContain('week-booking movable')
    expect(html).toContain('data-day="Tuesday" data-start="09:00"')
    expect(html).not.toContain('Schedule class on')
    const readOnly = renderToStaticMarkup(<WeekGrid meetings={meetings} shifts={[shift]}/>)
    expect(readOnly).not.toContain('week-slot')
    expect(readOnly).not.toContain('movable')
  })
})

describe('Subject selection reviews', () => {
  const rates = {lec_minutes_per_unit:60, lab_minutes_per_unit:180}
  const lab = {id:10, code:'CC 111L', title:'Computing practical', lab_units:1, lec_units:0, is_active:true}
  const selected = [item.subject,lab.id]
  const before = reviewedSubjects(draft, selected, [lab], rates)

  it('reviews only additions and keeps previously copied hours independent', () => {
    expect(Object.keys(before.subjects)).toEqual(['10'])
    expect(changedRequirements(before,before)).toEqual([])
    const after = reviewedSubjects(draft,selected,[{...lab,code:'CC 222L',lab_units:3}],rates)
    expect(changedRequirements(before,after)[0]).toMatch(/CC 111L.*3h\nCurrent.*CC 222L.*9h/)
    expect(changedRequirements(before,{...before,lab_minutes_per_unit:120})[0]).toContain('1 × 120 min · 2h')
    expect(() => reviewedSubjects(draft,selected,[],rates)).toThrow(/Reopen Subjects/)
  })

  it('surfaces reused codes with both titles and never combines two records', () => {
    expect(codeCollisions(draft,selected,before)).toEqual([])
    const reuse = reviewedSubjects(draft,selected,[{...lab,code:'cc 111'}],rates)
    const groups = codeCollisions(draft,selected,reuse)
    expect(groups).toHaveLength(1)
    expect(groups[0].map(row => row.title)).toEqual([item.subject_title,lab.title])
    expect(codeCollisions(draft,[lab.id],reuse)).toEqual([])
  })
})

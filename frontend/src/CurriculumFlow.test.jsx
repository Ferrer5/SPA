import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { components, firstIncomplete, progress, roles, subjectOptions } from './curriculumFlow'
import { days } from './availability'
import WeekGrid from './WeekGrid'
import ScheduleWeek from './ScheduleWeek'
import ResourceSchedule from './ResourceSchedule'
import CurriculumWorkspace from './CurriculumWorkspace'

const signatures = Object.fromEntries(roles.flatMap(([role]) =>
  [[role+'_full_name','Demo'],[role+'_position','Dean']]))
const item = {id:5, subject:9, subject_code:'CC 111', subject_title:'Introduction to Computing',
  copied_lec_units:2, copied_lab_units:1, copied_lec_hours:2, copied_lab_hours:3,
  lec_instructor:1, lab_instructor:null, meetings:[]}
const draft = {...signatures, status:'Draft', curriculum_subjects:[item],id:8}
const shift = {id:1, name:'Day',starts_at:'07:00:00',ends_at:'19:00:00'}

describe('Curriculum workflow', () => {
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
  it('blocks plotting while a required component has no instructor', () => {
    const html = renderToStaticMarkup(<CurriculumWorkspace section={draft} teachers={[]} classTypes={[shift]}/>)
    expect(html).toContain('1 of 2 assigned')
    expect(html).toMatch(/<button class="primary" disabled="">Next · Plot schedule/)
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

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup as render } from 'react-dom/server'
import CampusConfiguration, { ProgramCatalog, SchedulingRules, TermCatalog } from './CampusConfiguration'
import { ResourceDirectory, YearsDirectory } from './Directory'
import { MoreActions } from './WorkspaceControls'

const settings = {campus_name:'Demo Campus',school_address:'Ginatilan, Cebu'}
const year = {id:12,name:'2026-2027',semester_count:2,curriculum_count:3}
const terms = [
  {id:1,school_year:12,sequence:2,label:'Second term'},
  {id:2,school_year:12,sequence:1,label:'First term'},
  {id:3,school_year:13,sequence:1,label:'Other year'},
]
const day = {id:1,name:'Day',starts_at:'07:00:00',ends_at:'19:00:00'}
const night = {id:2,name:'Night',starts_at:'16:00:00',ends_at:'21:00:00'}
const breaks = [{id:1,class_type:1,break_name:'Lunch',start_time:'12:00:00',end_time:'13:00:00'}]
const rate = {lec_minutes_per_unit:60,lab_minutes_per_unit:180}

describe('Director settings and lists', () => {
  it('starts on campus information and includes a dedicated Signatories tab', () => {
    const html = render(<CampusConfiguration settings={settings} classTypes={[day,night]}/>)
    expect(html.match(/role="tab"/g)).toHaveLength(5)
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1)
    for (const title of ['General','Programs','Scheduling Rules','Academic Terms','Signatories',
      settings.campus_name,settings.school_address,'Edit information']) expect(html).toContain(title)
    expect(html).not.toMatch(/Legacy signatories|department|academic structure|Add class type/i)
  })

  it('lets the director add a program immediately and manage it by code and title', () => {
    const empty = render(<ProgramCatalog programs={[]}/>)
    expect(empty).toContain('>Add program</button>')
    expect(empty).not.toMatch(/department|disabled=/i)
    const html = render(<ProgramCatalog programs={[{id:1,program_code:'BSIT',program_title:'Information Technology'}]}/>)
    for (const text of ['Program code','Program title','BSIT','Information Technology','Search programs',
      'Edit','View curriculums','Remove']) expect(html).toContain(text)
    expect(html).not.toMatch(/department|role="tablist"/i)
  })

  it('keeps both configured shifts, shows human-readable hours, and offers only relevant actions', () => {
    const html = render(<SchedulingRules classTypes={[night,day]} {...{rate,breaks}}/>)
    expect(html).not.toMatch(/:00:00|Add class type/)
    for (const text of ['1 LAB unit = 3 hours','1 LEC unit = 1 hour','7:00 AM','12:00 PM','1:00 PM','9:00 PM',
      'Edit conversion','Add break period','View schedules','Remove']) expect(html).toContain(text)
    expect(html.indexOf('>Day<')).toBeLessThan(html.indexOf('>Night<'))
    const partial = render(<SchedulingRules classTypes={[night]} breaks={[]} rate={{...rate,lab_minutes_per_unit:150}}/>)
    expect(partial).toContain('Add class type')
    expect(partial).toContain('1 LAB unit = 2h 30m')
    expect(partial).toContain('No breaks configured')
  })

  it('scopes terms to the selected year, orders them by sequence and respects read-only years', () => {
    const html = render(<TermCatalog {...{year,terms}}/>)
    expect(html).not.toContain('Other year')
    expect(html).toContain('Add academic term')
    expect(html.indexOf('First term')).toBeLessThan(html.indexOf('Second term'))
    for (const flag of ['locked','archived']) {
      const locked = render(<TermCatalog year={{...year,[flag]:true}} terms={terms}/>)
      expect(locked).toContain('Open curriculums')
      expect(locked).not.toMatch(/Add academic term|Remove|Edit/)
    }
  })

  it('identifies the affected row and keeps secondary actions in the picker', () => {
    const html = render(<MoreActions name="Room 1" choices={[['print','Print schedule'],['deactivate','Deactivate']]}/>)
    expect(html).toContain('aria-label="Actions for Room 1"')
    expect(html).toContain('Print schedule')
    expect(html).toContain('Deactivate')
    const list = render(<ResourceDirectory kind="rooms" selected={[]} rows={[{id:1,name:'Test room',is_active:false}]}/>)
    expect(list).toContain('Reactivate')
    expect(list).not.toContain('>Edit<')
    expect(list).not.toContain('aria-label="Bulk actions"')
  })

  it('keeps year status and classroom navigation visible', () => {
    const html = render(<YearsDirectory teachers={[]} rooms={[]} subjects={[]} semesters={terms}
      schoolYears={[{...year,is_current:true,locked:true}]}/>)
    expect(html).toContain('>Current<')
    expect(html).toContain('>Locked<')
    expect(html).toContain('>Open<')
    expect(html).toContain('Manage terms')
    expect(html).not.toContain('Delete year')
  })
})

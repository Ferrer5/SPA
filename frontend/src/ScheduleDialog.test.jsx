import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import AvailabilityGrid, { ConflictNotice } from './AvailabilityGrid'
import { findConflicts, timeRange } from './availability'
import { classifyConflicts } from './meetingConflicts'
import ScheduleDialog from './ScheduleDialog'

const form = { day: 'Wednesday', start_time: '08:17', duration_minutes: 90, component: 'LEC' }
const day = { start: 420, end: 1140, bookings: [] }
function render(data = day, values = form) {
  return renderToStaticMarkup(
    <ScheduleDialog subtitle="Section · IT 101">
      <AvailabilityGrid code="IT 101" data={data} form={values} conflicts={findConflicts(data, values)} />
    </ScheduleDialog>,
  )
}

describe('Weekly scheduling dialog', () => {
  it('lays out precise minutes on the same scale as occupied slots', () => {
    const html = render({ ...day, bookings: [
      { id: 1, day: 'Wednesday', start: 497, end: 587, section_name: 'Other' },
    ] })
    expect(html).toContain('aria-label="Close schedule"')
    expect(html).toContain('IT 101 LEC Wednesday 8:17–9:47 AM')
    expect(html).toContain('--day-height:504px')
    expect(html).toContain('week-selection is-conflict')
    expect(html.match(/height:12.5%/g)).toHaveLength(2)
    expect(html.match(/class="week-lunch"/g)).toHaveLength(7)
  })

  it('shows a five-hour evening slot without a lunch row', () => {
    const html = render({ ...day, start: 960, end: 1260, bookings: [] },
      { ...form, start_time: '16:00', duration_minutes: 300 })
    expect(html).toContain('--day-height:210px')
    expect(html).toContain('4:00–9:00 PM')
    expect(html).not.toContain('week-lunch')
  })

  it('distinguishes partial selections from actual proposals', () => {
    for (const partial of [{ day: '' }, { start_time: '' }, { duration_minutes: '' }]) {
      expect(render(day, { ...form, ...partial })).not.toContain('class="week-selection')
    }
    expect(timeRange(660, 720)).toBe('11:00 AM–12:00 PM')
    expect(timeRange(780, 900)).toBe('1:00–3:00 PM')
  })
})

describe('Resource conflicts', () => {
  const booking = {
    id: 12, instructor: 13, room: 7, section: 4, day: 'Wednesday', start: 497, end: 720,
    teacher: 'Test Teacher', room_name: 'Room 203', section_name: 'Group A', code: 'IT 211', component: 'LEC',
  }
  const check = { ...day, section: 4, bookings: [booking] }
  const proposed = { ...form, instructor: '13', room: '7' }

  it('keeps adjacent intervals available and detects one-minute and identical overlaps', () => {
    for (const [start_time, duration_minutes, count] of [
      ['07:17', 60, 0], ['07:17', 61, 1], ['08:17', 223, 1], ['11:59', 30, 1], ['12:00', 60, 0],
    ]) {
      expect(findConflicts(check, { ...proposed, start_time, duration_minutes })).toHaveLength(count)
    }
    expect(findConflicts(check, { ...proposed, day: 'Thursday' })).toHaveLength(0)
  })

  it('renders one occupied block before time selection and explains every matching resource', () => {
    const html = render(check, { ...proposed, day: '', start_time: '' })
    expect(html.match(/class="week-booking /g)).toHaveLength(1)
    expect(html).toContain('week-booking teacher-busy')
    const warnings = renderToStaticMarkup(<ConflictNotice conflicts={[booking]} form={proposed} data={check} />)
    for (const title of ['Teacher conflict.', 'Room conflict.', 'Curriculum conflict.']) {
      expect(warnings).toContain(title)
    }
    expect(warnings).toContain('from 8:17 AM to 12:00 PM')
    expect(warnings.match(/View schedule<\/button>/g)).toHaveLength(3)
  })

  it('distinguishes room and section occupancy without a matching instructor', () => {
    expect(render(check, { ...proposed, instructor: '22' })).toContain('week-booking section-busy')
    expect(render({ ...check, section: 9 }, { ...proposed, instructor: '22' })).toContain('week-booking room-busy')
  })
})

describe('Independent meetings', () => {
  const proposed = { ...form, room: '5', instructor: '13' }
  const other = { id: 1, instructor: 13, room: 5, day: form.day, start: 497, end: 587,
    curriculum_subject: 42, section: 7, component: 'LEC', section_name: 'Other' }
  const check = (rows,original) => classifyConflicts(rows,6,proposed,original)

  it('offers approval for instructor overlaps only, including partial times and different subjects', () => {
    const allowed = {...other,room:8,component:'LAB',end:600}
    expect(check([allowed]).review).toEqual([allowed])
    for (const row of [other,{...allowed,section:6},{...allowed,unavailable:true}]) {
      expect(check([row]).blocking).toEqual([row])
    }
    expect(check([allowed,other]).blocking).toEqual([other])
  })

  it('preserves approval only for the same instructor, component and time', () => {
    const original = {...proposed,instructor:13,end_time:'09:47'}
    const row = {...other,room:8,approved:true}
    expect(check([row],original).approved).toEqual([row])
    expect(check([{...row,room:5}],original).blocking).toHaveLength(1)
    for (const change of [{instructor:11},{day:'Friday'},{start_time:'07:17'},{component:'LAB'}]) {
      expect(check([row],{...original,...change}).review).toEqual([row])
    }
  })

  it('shows both simultaneous classes in availability', () => {
    const b = {...other,id:2,section:8,code:'IT 412',curriculum_subject:43,room:9}
    expect(render({...day,bookings:[other,b]}).match(/class="week-booking /g)).toHaveLength(2)
  })
})

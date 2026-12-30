import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import CurriculumDetails from './CurriculumDetails'
import CurriculumResult from './CurriculumResult'
import CurriculumWizard from './CurriculumWizard'

const options = {
  teachers: [
    { id: 31, is_active: true, first_name: 'Active', last_name: 'Teacher' },
    { id: 32, is_active: false, first_name: 'Former', last_name: 'Teacher' },
  ],
  classTypes: [{ id: 71, name: 'Night' }, { id: 82, name: 'Day' }, { id: 95, name: 'Other' }],
}
const defaults = Object.fromEntries(['maker', 'checker', 'approver'].flatMap(role => [
  [role + '_full_name', 'Current Name'], [role + '_position', 'Director'],
]))

describe('Curriculum details', () => {
  it('offers active teachers and available class types with complete signatories collapsed', () => {
    const html = renderToStaticMarkup(<CurriculumDetails {...options} defaults={defaults} />)
    expect(html).toContain('Active Teacher')
    expect(html).not.toContain('Former Teacher')
    expect(html).toContain('aria-pressed="true">Day')
    expect(html).toContain('Other</button>')
    expect(html).toContain('<details class="signatory-panel">')
    expect(html).toContain('Current Name')
  })

  it('expands signatories for missing or invalid defaults', () => {
    for (const value of ['', '123']) {
      const html = renderToStaticMarkup(<CurriculumDetails {...options} defaults={{ ...defaults, checker_position: value }} />)
      expect(html).toMatch(/<details [^>]*open=/)
    }
  })

  it('keeps inactive assignments, saved class type and historical signatories on edits', () => {
    const curriculum = { name: 'Section', adviser: 32, class_type: 71, maker_full_name: 'Saved Name', student_count: 50 }
    const html = renderToStaticMarkup(<CurriculumWizard {...options} year={{ name: '2026-2027' }}
      semester={{ id: 8, term: '2' }} current={0} curriculum={curriculum} defaults={defaults} />)
    expect(html).toContain('Section · 2nd Semester')
    expect(html).toContain('Former Teacher (inactive)')
    expect(html).toContain('aria-pressed="true">Night')
    expect(html).toContain('Saved Name')
    expect(html).not.toContain('Current Name')
    expect(html.match(/readOnly=/gi)).toHaveLength(6)
    expect(html.match(/aria-current="step"/g)).toHaveLength(1)
  })
})

describe('Curriculum subject selection', () => {
  const subjects = [
    { id: 1, code: 'A', title: 'Renamed', lec_units: 5, lab_units: 0, total_units: 5, is_active: false },
    { id: 2, code: 'B', title: 'Available', lec_units: 2, lab_units: 1, total_units: 3, is_active: true },
    { id: 3, code: 'C', title: 'Unavailable', is_active: false },
  ]

  function render(assignments) {
    return renderToStaticMarkup(<CurriculumWizard year={{ name: '2026-2027' }}
      semester={{ id: 8, term: '2' }} current={1} subjects={subjects}
      curriculum={{ name: 'Section', curriculum_subjects: assignments }} />)
  }

  it('preselects inactive historical assignments using copied units and master IDs', () => {
    const html = render([{ id: 2, subject: '1', subject_code: 'OLD', subject_title: 'Original',
      copied_lec_units: 1, copied_lab_units: 1 }])
    expect(html).toContain('Original')
    expect(html).toContain('Inactive')
    expect(html).toContain('Available')
    expect(html).not.toContain('Unavailable')
    expect(html).not.toContain('Renamed')
    expect(html.match(/checked=/g)).toHaveLength(1)
    expect(html).toContain('2 units in total')
    expect(html).toContain('1 subject')
    expect(html).toContain('Back to details')
  })

  it('requires a nonempty selection and excludes unassigned inactive subjects', () => {
    const html = render([])
    expect(html).toContain('0 subjects')
    expect(html).toMatch(/disabled="">Confirm subjects/)
    expect(html.match(/type="checkbox"/g)).toHaveLength(1)
  })
})

describe('Curriculum schedule checklist', () => {
  const item = {
    id: 81, subject: 12, subject_code: 'HIST', subject_title: 'History',
    copied_lec_units: 1, copied_lab_units: 1, copied_lec_hours: 1, copied_lab_hours: 3,
    lec_remaining: 0, lab_remaining: 1.5, schedule_state: 'partial',
    meetings: [
      { id: 3, component: 'LEC', instructor_name: 'A Teacher', room_name: 'Hall', day: 'Monday',
        start_time: '11:00:00', end_time: '12:00:00' },
      { id: 4, component: 'LAB', instructor_name: 'B Teacher', room_name: 'Lab', day: 'Friday',
        start_time: '13:15:00', end_time: '14:45:00',
        instructor_overlaps: [{ id: 82, section: 'Section B', code: 'HIST', component: 'LAB', room: 'Studio',
          day: 'Friday', start: '13:15', end: '14:45' }] },
    ],
  }
  function render(overrides = {}) {
    const curriculum = {
      name: 'Section', student_count: 40, adviser_name: 'Test Adviser', curriculum_subjects: [item],
      subject_count: 1, scheduled_subject_count: 0, schedule_state: 'partial', ...overrides,
    }
    return renderToStaticMarkup(<CurriculumWizard year={{ name: '2026-2027' }} semester={{ term: '1' }}
      current={2} curriculum={curriculum} />)
  }

  it('renders saved meetings, separate instructors and fractional remaining hours', () => {
    const html = render()
    for (const text of ['A Teacher', 'B Teacher', 'View instructor overlap',
      'Section B · HIST · LAB · Studio · Friday 13:15–14:45', '1:15–2:45 PM', '11:00 AM–12:00 PM',
      'Remaining LEC 0 min · LAB 1 hr 30 min', 'Partially scheduled', 'Adviser: Test Adviser']) {
      expect(html).toContain(text)
    }
    expect(html).not.toContain('Assignment:')
    expect(html).toContain('aria-valuenow="0"')
  })

  it('shows saved major and assignment in the schedule overview', () => {
    const html = render({ major: 'Computing', assignment: 'Classroom & grounds' })
    expect(html).toContain('Major: Computing')
    expect(html).toContain('Assignment: Classroom &amp; grounds')
  })

  it('requires authoritative readiness even when progress reaches 100 percent', () => {
    const complete = { schedule_state: 'complete', scheduled_subject_count: 1,
      curriculum_subjects: [{ ...item, schedule_state: 'complete' }] }
    expect(render(complete)).toContain('aria-valuenow="100"')
    expect(render(complete)).toMatch(/disabled=""[^>]*>Confirm and create schedule/)
    expect(render({ ...complete, schedule_ready: true })).toContain('Every subject is scheduled.')
    const invalid = render({ ...complete, curriculum_subjects: [{ ...item, schedule_state: 'invalid' }] })
    expect(invalid).toContain('Review schedule')
    expect(invalid).toMatch(/disabled=""[^>]*>Confirm and create schedule/)
  })

  it('handles empty selections and unavailable counts', () => {
    expect(render({ curriculum_subjects: [], subject_count: 0 })).toContain('Select subjects to start scheduling.')
    expect(render({ scheduled_subject_count: undefined })).toContain('Scheduling readiness is unavailable.')
  })
})

describe('Program by Section result', () => {
  const render = status => renderToStaticMarkup(<CurriculumResult curriculum={{
    id: 27, semester: 13, school_year_name: '2026-2027', name: 'Section B', status,
  }} />)

  it('uses the same authenticated print resource for full-size and embedded views', () => {
    const html = render('Draft')
    expect(html).toContain('Section B · Program by Section')
    expect(html).toContain('Schedule confirmed for Section B.')
    expect(html).toContain('Back to 2026-2027 curricula')
    expect(html).toContain('src="/api/management/curricula/27/print/?semester=13&amp;preview=1"')
    expect(html).toContain('href="/api/management/curricula/27/print/?semester=13"')
    expect(html).toContain('Loading official schedule preview')
    expect(html).not.toContain('<table')
    expect(html).not.toContain('<dialog')
    expect(html).toContain('Publish schedule')
  })

  it('keeps editing and printing available after publication', () => {
    const html = render('Published')
    expect(html).toContain('Students and teachers can view this schedule')
    expect(html).toContain('Print / Save PDF')
    expect(html).toContain('Edit schedule')
    expect(html).not.toContain('Publish schedule')
  })
})

import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import DirectorSidebar from './DirectorSidebar'
import SchoolYearsPage from './SchoolYearsPage'
import SchoolYearCurricula from './SchoolYearCurricula'

const destinations = [
  ['director', 'School Year'],
  ['teachers', 'Teachers'],
  ['subjects', 'Subjects'],
  ['rooms', 'Rooms'],
  ['settings', 'School Settings'],
]

it.each([...destinations, ['schoolyear', 'School Year'], ['curriculum', 'School Year']])('marks only the current destination for %s', (view, label) => {
  const html = renderToStaticMarkup(<DirectorSidebar view={view} />)
  const buttons = html.match(/<button\b.*?<\/button>/g)
  expect(buttons.map(button => button.replace(/<[^>]+>/g, ''))).toEqual(destinations.map(([, name]) => name))
  const selected = buttons.filter(button => button.includes('aria-current="page"'))
  expect(selected).toHaveLength(1)
  expect(selected[0]).toContain(label)
})

it('keeps subject import inside the single Subjects destination', () => {
  const html = renderToStaticMarkup(<DirectorSidebar view="subjects" />)
  expect(html).toContain('Subjects')
  expect(html).not.toContain('Subject Import')
})

it('lists newest years first with server counts and no inferred readiness', () => {
  const years = [
    { id: 9, name: '2025-2026', semester_count: 1, curriculum_count: 1 },
    { id: 2, name: '2026-2027', semester_count: 2, curriculum_count: 7 },
  ]
  const html = renderToStaticMarkup(<SchoolYearsPage years={years} name="" />)
  expect(html.indexOf('2026-2027')).toBeLessThan(html.indexOf('2025-2026'))
  expect(html).toContain('2 semesters · 7 curricula')
  expect(html).toContain('1 semester · 1 curriculum')
  expect(html).not.toContain('need a schedule')
})

it('shows empty academic states without offering an invalid curriculum destination', () => {
  const years = renderToStaticMarkup(<SchoolYearsPage years={[]} name="" />)
  expect(years).toContain('No school years yet.')
  const page = renderToStaticMarkup(
    <SchoolYearCurricula year={{ name: '2026-2027' }} terms={[]}>New Curriculum</SchoolYearCurricula>
  )
  expect(page).toContain('No semesters available')
  expect(page).not.toContain('New Curriculum')
})

it('shows the outstanding count only for years that need scheduling', () => {
  const years = [0, 3].map((count, id) => ({
    id, name: String(id), semester_count: 2, curriculum_count: 7, needs_schedule_count: count,
  }))
  const html = renderToStaticMarkup(<SchoolYearsPage years={years} name="" />)
  expect(html).toContain('2 semesters · 7 curricula · 3 need a schedule')
  expect(html).not.toContain('0 need a schedule')
})

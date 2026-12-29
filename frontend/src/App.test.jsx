import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import ImportPreview from './ImportPreview'
import { classTypeError, directorData, hasDirectorSession, logoutDirector, readImportResponse } from './managementResponses'
import ScheduleWeek from './ScheduleWeek'
import CurriculumList from './CurriculumList'
import { ListSkeleton, WeekSkeleton } from './ScheduleSkeleton'
import { DirectorNav, DirectorLoading, WorkspaceSkeleton, Overview } from './DirectorWorkspace'

describe('Director session restoration', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('requires a valid token and confirms logout before closing the workspace', async () => {
    const request = vi.fn().mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json({detail:'Logged out.'}))
    vi.stubGlobal('fetch', request)
    await logoutDirector(() => 'token')
    expect(request).toHaveBeenLastCalledWith('/api/management/auth/logout/', {
      method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': 'token' },
    })
  })

  it('surfaces token, network, server and malformed response failures', async () => {
    const request = vi.fn().mockRejectedValueOnce(new TypeError('Offline'))
      .mockResolvedValueOnce(new Response(null, {status: 500})).mockResolvedValueOnce(Response.json({}))
    vi.stubGlobal('fetch', request)
    await expect(logoutDirector(() => 'token')).rejects.toThrow('Offline')
    await expect(logoutDirector(() => 'token')).rejects.toThrow('session token')
    await expect(logoutDirector(() => '')).rejects.toThrow('Missing')
    expect(request).toHaveBeenCalledTimes(3)
    for (const result of [new Response(null,{status:503}), Response.json({}), new Response('html'), new TypeError('Offline')]) {
      request.mockResolvedValueOnce(Response.json({}))
      if (result instanceof Error) request.mockRejectedValueOnce(result)
      else request.mockResolvedValueOnce(result)
      await expect(logoutDirector(() => 'token')).rejects.toThrow()
    }
  })

  it.each([true,false])('checks session on logout retry when still authenticated is %s', async active => {
    const request = vi.fn().mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(new Response(null,{status:403}))
      .mockResolvedValueOnce(active ? Response.json({authenticated:true}) : new Response(null,{status:403}))
    vi.stubGlobal('fetch', request)
    const result = logoutDirector(() => 'token')
    if (active) await expect(result).rejects.toThrow()
    else await expect(result).resolves.toBeUndefined()
  })

  it('distinguishes a failed curriculum request from a genuinely empty term', () => {
    const props = { schoolYears: [], semesters: [{id:1,term:1}], semesterId:'1', programs:[], selected:[] }
    const failed = renderToStaticMarkup(<CurriculumList {...props} curriculaError />)
    expect(failed).toContain('role="alert"')
    expect(failed).toContain('Retry')
    expect(failed).not.toMatch(/No curriculums|Loading curriculums|New curriculum|Export Excel/)
    const empty = renderToStaticMarkup(<CurriculumList {...props} curriculums={[]} />)
    expect(empty).toContain('No curriculums in this term yet.')
    expect(empty).toContain('New curriculum')
  })

  it('verifies the current session with Django without replaying credentials', async () => {
    const request = vi.fn().mockResolvedValue(Response.json({ authenticated: true }))
    vi.stubGlobal('fetch', request)
    const { signal } = new AbortController()
    await expect(hasDirectorSession(signal)).resolves.toBe(true)
    expect(request).toHaveBeenCalledExactlyOnceWith('/api/management/status/', {
      credentials: 'include', cache: 'no-store', signal,
    })
  })

  it.each([401, 403])('keeps a visitor on public schedules after HTTP %i', async status => {
    vi.stubGlobal('fetch', async () => new Response(null, { status }))
    await expect(hasDirectorSession()).resolves.toBe(false)
  })

  it('rejects an unverified session or an unavailable workspace', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ authenticated: 'true' }))
    await expect(hasDirectorSession()).rejects.toThrow('Could not verify')
    vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }))
    await expect(hasDirectorSession()).rejects.toThrow('Could not verify')
    await expect(directorData('teachers')).rejects.toThrow('Management data')
  })
})

describe('Director request errors', () => {
  it('replaces a non-JSON import response with a readable error', async () => {
    await expect(readImportResponse(new Response('<html>Service error</html>', { status: 500 })))
      .rejects.toThrow('The import service returned an unexpected response')
  })

  it('uses the class type validation message for duplicates and reversed hours', () => {
    expect(classTypeError({ name: ['class type with this name already exists.'] }))
      .toBe('Class type with this name already exists.')
    expect(classTypeError({ ends_at: ['End time must be later.'] })).toBe('End time must be later.')
    expect(classTypeError(null)).toContain('Class type could not be saved')
  })
})

describe('Director subject preview', () => {
  const row = { row: 2, code: 'QA101', title: 'Sample Unit', lec_units: 2, lab_units: 1, total_units: 3, lab_code: 'QA101LAB', lec_code: 'QA101LEC', lec_hours: 2, lab_hours: 3, calculated_hours: 5, valid: true }
  const render = (rows, errors = [], allowed = true, busy = false) => renderToStaticMarkup(
    <ImportPreview preview={{ rows, errors, row_count: rows.length, can_confirm: allowed }} busy={busy} />)

  it('shows the subject, both unit values and calculated hours before confirmation', () => {
    const html = render([row])
    expect(html).toContain('1 valid row · 0 errors')
    const values = Array.from(html.matchAll(/<td data-label="[^"]+">([^<]+)<\/td>/g), match => match[1])
    expect(values).toEqual(['QA101','Sample Unit','3','QA101LAB','1','QA101LEC','2','2','3','5'])
    expect(html).toContain('<button type="button" class="primary">Import 1 subject</button>')
    expect(html).toContain('Back to file')
    expect(html).not.toContain('Preview subjects')
  })

  it('excludes duplicate and invalid rows from the valid count and displays the row error', () => {
    const duplicate = { ...row, database_duplicate: true, valid: false }
    const html = render([duplicate], ['Row 2: Code QA101 already exists.'], false)
    expect(html).toContain('0 valid rows · 1 error')
    expect(html).toContain('Already exists')
    expect(html).toContain('Row 2: Code QA101 already exists.')
    expect(html).toContain('disabled')
    const mixed = render([row, { ...row, row: 3, valid: false, duplicate_in_file: true }], ['Duplicate'])
    expect(mixed).toContain('1 valid row · 1 error')
    expect(mixed).toContain('Duplicate in file')
    expect(mixed).toContain('disabled')
  })

  it('blocks confirmation during loading, on an empty preview or when refused by the server', () => {
    expect(render([row], [], true, true)).toContain('disabled')
    expect(render([])).toContain('disabled')
    expect(render([row], [], false)).toContain('disabled')
  })
})

describe('P1 application shell', () => {
  it('keeps the opening decorative while the homepage loads underneath', () => {
    const markup = renderToStaticMarkup(<App />)
    expect(markup).toContain('class="spa-intro" aria-hidden="true"')
    expect(markup).toContain('SPA Scheduling System</strong><span>CTU Ginatilan</span>')
    expect(markup).toContain('Loading semesters…')
  })

  it('loads public schedules while the account check is pending', () => {
    const markup = renderToStaticMarkup(<App />)
    expect(markup).toContain('Published Schedules')
    expect(markup).toContain('workspace-account-placeholder')
    expect(markup).not.toContain('Log in')
  })

  it('renders the public and login shell without management data', () => {
    const markup = renderToStaticMarkup(<App />)
    expect(markup).not.toContain('School Years')
  })
})

describe('Schedule loading states', () => {
  it('shows the initial placeholders before showing a semester or empty state', () => {
    const markup = renderToStaticMarkup(<App />)
    expect(markup).toContain('Loading semesters…')
    expect(markup).toContain('skeleton-term')
    expect(markup).toContain('skeleton-switch')
    expect(markup).not.toContain('No published schedules')
  })

  it('keeps placeholders out of keyboard navigation and omits shifts for teachers', () => {
    const list = renderToStaticMarkup(<ListSkeleton teachers />)
    expect(list).toContain('role="status">Loading schedules…')
    expect(list).toContain('aria-hidden="true"')
    expect(list).not.toMatch(/skeleton-shift|skeleton-switch|<button|<input|<a /)
    expect(renderToStaticMarkup(<ListSkeleton />)).toContain('skeleton-shift')
  })

  it('announces the pending week without displaying meetings', () => {
    const markup = renderToStaticMarkup(<WeekSkeleton />)
    expect(markup).toContain('role="status">Loading schedule…')
    expect(markup).not.toContain('week-time')
  })
})

describe('Director workspace', () => {
  it('keeps Curriculums active when the Director opens a section', () => {
    const markup = renderToStaticMarkup(<DirectorNav view="curriculum" />)
    expect(markup.match(/aria-current="page"/g)).toHaveLength(1)
    expect(markup.split('</button>').find(button => button.includes('aria-current="page"'))).toContain('Curriculums')
    expect(markup).toContain('aria-expanded="false"')
  })

  it('counts active records only', () => {
    const active = { is_active: true }
    const markup = renderToStaticMarkup(
      <Overview teachers={[active, { is_active: false }]} subjects={[active, active]} rooms={[]} />
    )
    expect(markup).toContain('<strong>1</strong>Active teachers')
    expect(markup).toContain('<strong>2</strong>Active subjects')
    expect(markup).toContain('<strong>0</strong>Active rooms')
  })

  it('shows noninteractive skeletons while the dashboard, fields and bookings load', () => {
    for (const [component, layout] of [
      [<WorkspaceSkeleton key="dashboard" />, 'dashboard-placeholder'],
      [<DirectorLoading key="list">Loading curriculums…</DirectorLoading>, 'loading-records'],
      [<DirectorLoading key="fields" fields>Loading meetings…</DirectorLoading>, 'loading-fields'],
      [<DirectorLoading key="grid" grid>Checking availability…</DirectorLoading>, 'loading-grid'],
    ]) {
      const markup = renderToStaticMarkup(component)
      expect(markup).toContain(layout)
      expect(markup).toContain('role="status"')
      expect(markup).not.toMatch(/<button|<input|<select|<a /)
    }
  })
})

describe('Published schedule details', () => {
  const meeting = {
    id: 1, day: 'Monday', start_time: '07:40:00', end_time: '08:10:00',
    component: 'LEC', curriculum_subject: 10,
  }

  it('orders the week and resolves copied subjects by curriculum subject ID', () => {
    const data = {
      curriculum_subjects: [
        { id: 2, subject_code: 'BIO 102', subject_title: 'Biology' },
        { id: 10, subject_code: 'CS 101', subject_title: 'Computing' },
      ],
      meetings: [
        { ...meeting, id: 3, day: 'Friday' },
        { ...meeting, id: 2, start_time: '10:15:00', end_time: '11:15:00', curriculum_subject: 2, component: 'LAB' },
        meeting,
      ],
    }
    const markup = renderToStaticMarkup(<ScheduleWeek data={data} />)
    expect(markup).toMatch(/Monday.*07:40 – 08:10.*CS 101.*LEC.*Computing.*10:15 – 11:15.*BIO 102.*LAB.*Biology.*Friday/)
    expect(data.meetings.map(item => item.id)).toEqual([3, 2, 1])
  })

  it('shows the class instructor and room in both the grid and the daily list', () => {
    const data = { meetings: [{...meeting, instructor_name:'Demo Instructor', room_name:'Studio A'}] }
    const markup = renderToStaticMarkup(<ScheduleWeek data={data}/>)
    expect(markup.match(/Demo Instructor · Studio A/g)).toHaveLength(2)
  })

  it('keeps a rotating teacher interval together and shows the reported workload once', () => {
    const data = {
      workload_minutes: 30,
      meetings: [{
        ...meeting, arrangement: 'Rotating Instructor', code: 'CS 101',
        assignments: [
          { section: 'Section A', code: 'CS 101', room: 'Room 1' },
          { section: 'Section B', code: 'CS 101', room: 'Room 2' },
        ],
      }],
    }
    const markup = renderToStaticMarkup(<ScheduleWeek data={data} />)
    expect(markup.match(/07:40 – 08:10/g)).toHaveLength(1)
    expect(markup).toContain('Section A · CS 101 · Room 1')
    expect(markup).toContain('Section B · CS 101 · Room 2')
    expect(markup).toContain('Scheduled teaching time · 0h 30m')
  })

  it('shows an empty meeting list without inventing a day or time', () => {
    const markup = renderToStaticMarkup(<ScheduleWeek data={{ meetings: [] }} />)
    expect(markup).toContain('No meetings to display.')
    expect(markup).not.toContain('week-day')
  })
})

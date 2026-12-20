import { useCallback, useRef, useState } from 'react'
import './App.css'
import PublishedSchedules from './PublishedSchedules'
import DirectorLayout from './DirectorLayout'
import SchoolYearsPage from './SchoolYearsPage'
import SchoolYearCurricula from './SchoolYearCurricula'
import CurriculumResult from './CurriculumResult'
import CurriculumWizard from './CurriculumWizard'

const directorViews = ['director', 'schoolyear', 'curriculum', 'teachers', 'subjects', 'rooms', 'import', 'settings']

async function checkLoginResponse(response) {
  const isJson = response.headers.get('content-type')?.includes('application/json')
  const body = isJson ? await response.json().catch(() => null) : null
  if (response.ok && body) return
  if (typeof body?.detail === 'string') throw new Error(body.detail)
  if (response.status === 403) {
    throw new Error('Sign-in request blocked (403). Refresh the page and check the site address before trying again.')
  }
  throw new Error(`Sign-in service returned an unexpected response (HTTP ${response.status}). Please try again.`)
}

function App() {
  const [view, setView] = useState('public')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [schoolYearId, setSchoolYearId] = useState(null)
  const [semesterId, setSemesterId] = useState(null)
  const [managementTeachers, setManagementTeachers] = useState([])
  const [schoolYears, setSchoolYears] = useState([])
  const [semesters, setSemesters] = useState([])
  const [schoolYearName, setSchoolYearName] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [rooms, setRooms] = useState([])
  const [subjects, setSubjects] = useState([])
  const [classTypes, setClassTypes] = useState([])
  const [signatories, setSignatories] = useState([])
  const [settings, setSettings] = useState({ header_text: '', logo_files: [], footer_logo_files: [], print_options: {} })
  const [teacherForm, setTeacherForm] = useState({ first_name: '', middle_initial: '', last_name: '' })
  const [editingTeacherId, setEditingTeacherId] = useState(null)
  const [roomForm, setRoomForm] = useState({ name: '' })
  const [editingRoomId, setEditingRoomId] = useState(null)
  const [subjectForm, setSubjectForm] = useState({ code: '', title: '', lec_units: 0, lab_units: 0 })
  const [editingSubjectId, setEditingSubjectId] = useState(null)
  const [classTypeForm, setClassTypeForm] = useState({ name: '', starts_at: '07:00', ends_at: '19:00' })
  const [signatoryForm, setSignatoryForm] = useState({ role: '', full_name: '', position: '' })
  const [editingSignatoryId, setEditingSignatoryId] = useState(null)
  const [importFile, setImportFile] = useState(null)
  const [importPreview, setImportPreview] = useState(null)
  const [importWorksheets, setImportWorksheets] = useState([])
  const [importWorksheet, setImportWorksheet] = useState('')
  const [importHeaders, setImportHeaders] = useState([])
  const [importMapping, setImportMapping] = useState({ code: '', title: '', lec_units: '', lab_units: '' })
  const [selectedCurriculum, setSelectedCurriculum] = useState(null)
  const [curriculumSearch, setCurriculumSearch] = useState('')
  const [curriculumFilter, setCurriculumFilter] = useState('all')
  const [curriculumStage, setCurriculumStage] = useState('details')
  const wizardGuard = useRef(null)

  const navigation = useRef(0)
  const detailRequest = useRef(0)
  const session = useRef(0)
  const [savingYear, setSavingYear] = useState(false)
  const [yearError, setYearError] = useState('')
  const [refreshFailed, setRefreshFailed] = useState(false)
  const selectedYear = schoolYears.find(year => year.id === schoolYearId)
  const termsFor = yearId => semesters.filter(term => term.school_year === yearId)
    .sort((a, b) => Number(a.term) - Number(b.term))

  const yearsRequest = useRef(0)

  const loadManagementData = async () => {
    const activeSession = session.current
    const request = ++yearsRequest.current
    const [yearResponse, semesterResponse] = await Promise.all([
      fetch('/api/management/school-years/', { credentials: 'include' }),
      fetch('/api/management/semesters/', { credentials: 'include' }),
    ])
    if (activeSession !== session.current || request !== yearsRequest.current) return
    if ([yearResponse, semesterResponse].some(r => [401, 403].includes(r.status))) {
      onExpired()
      throw new Error('Your session expired. Please log in again.')
    }
    if (!yearResponse.ok || !semesterResponse.ok) {
      throw new Error('Management data could not be loaded.')
    }
    const yearData = await yearResponse.json()
    const semesterData = await semesterResponse.json()
    if (activeSession !== session.current || request !== yearsRequest.current) return
    setSchoolYears(yearData)
    setSemesters(semesterData)
    return semesterData
  }

  const loadP2Data = async () => {
    const paths = [
      ['/api/management/teachers/', setManagementTeachers],
      ['/api/management/rooms/', setRooms],
      ['/api/management/subjects/', setSubjects],
      ['/api/management/class-types/', setClassTypes],
      ['/api/management/signatories/', setSignatories],
    ]
    await Promise.all(paths.map(async ([path, setter]) => {
      const response = await fetch(path, { credentials: 'include' })
      if (response.ok) setter(await response.json())
    }))
    const settingsResponse = await fetch('/api/management/settings/', { credentials: 'include' })
    if (settingsResponse.ok) setSettings(await settingsResponse.json())
  }

  const endSession = useCallback((expired = false) => {
    session.current++
    navigation.current++
    setSelectedCurriculum(null)
    setSchoolYearId(null)
    setSemesterId(null)
    setSchoolYears([])
    setSemesters([])
    setSavingYear(false)
    setYearError('')
    setRefreshFailed(false)
    setCurriculumSearch('')
    setCurriculumFilter('all')
    setUsername('')
    setPassword('')
    setStatusMessage(expired ? 'Your session expired. Please log in again.' : '')
    setView(expired ? 'login' : 'public')
  }, [])

  const onExpired = useCallback(() => endSession(true), [endSession])

  function navigate(next) {
    if (wizardGuard.current && !wizardGuard.current.canLeave()) return
    setCurriculumStage('details')
    if (view === 'curriculum' && (next === 'schoolyear' || next === 'director')) void refreshYears()
    navigation.current++
    setStatusMessage('')
    setSelectedCurriculum(null)
    setView(next)
  }

  function selectSemester(id) {
    if (id === semesterId && view === 'schoolyear') return
    setCurriculumSearch('')
    setCurriculumFilter('all')
    setSemesterId(id)
    navigate('schoolyear')
  }

  function openSchoolYear(year) {
    setSchoolYearId(year.id)
    selectSemester(termsFor(year.id)[0]?.id ?? null)
  }

  const loadCurriculumDetail = async (curriculumId, open = false) => {
    const context = navigation.current
    const request = ++detailRequest.current
    const current = () => context === navigation.current && request === detailRequest.current
    if (open) setStatusMessage('Opening curriculum…')
    try {
      const response = await fetch(`/api/management/curricula/${curriculumId}/`, { credentials: 'include' })
      if (!current()) return false
      if ([401, 403].includes(response.status)) {
        onExpired()
        return false
      }
      if (!response.ok) throw new Error()
      const data = await response.json()
      if (!current()) return false
      if (data.semester !== semesterId) throw new Error()
      if (open) {
        navigate('curriculum')
        setCurriculumStage(data.curriculum_subjects.length ? 'schedule' : 'subjects')
        setSelectedCurriculum(data)
      } else {
        setSelectedCurriculum(previous => previous?.id === curriculumId ? data : previous)
      }
      return data
    } catch {
      if (current()) setStatusMessage('Curriculum unavailable. Please try again.')
      return false
    }
  }

  const getCsrfToken = () => {
    const csrfCookie = document.cookie
      .split('; ')
      .find((item) => item.startsWith('csrftoken='))
    return csrfCookie ? decodeURIComponent(csrfCookie.split('=')[1]) : ''
  }

  const submitLogin = async (event) => {
    event.preventDefault()
    setStatusMessage('')
    try {
      const csrf = await fetch('/api/csrf/', { credentials: 'include' })
      await checkLoginResponse(csrf)
      const token = getCsrfToken()
      if (!token) throw new Error('Sign-in requires cookies. Allow cookies for this site and refresh the page.')
      const response = await fetch('/api/management/auth/login/', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken': token,
        },
        body: JSON.stringify({ username, password }),
      })
      await checkLoginResponse(response)
      await loadManagementData()
      await loadP2Data()
      setPassword('')
      setView('director')
    } catch (error) {
      setStatusMessage(error.message)
    }
  }

  const submitLogout = async () => {
    if (wizardGuard.current && !wizardGuard.current.canLeave()) return
    await fetch('/api/csrf/', { credentials: 'include' })
    const response = await fetch('/api/management/auth/logout/', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-CSRFToken': getCsrfToken() },
    })
    if (!response.ok) {
      setStatusMessage('Log out failed. Please retry.')
      return
    }
    setSchoolYearName('')
    endSession()
  }

  async function refreshYears() {
    const activeSession = session.current
    try {
      await loadManagementData()
      if (activeSession !== session.current) return
      setRefreshFailed(false)
      setYearError('')
    } catch {
      if (activeSession !== session.current) return
      setRefreshFailed(true)
      setYearError('Could not refresh school years. Retry to load the latest records.')
    }
  }

  const createSchoolYear = async (event) => {
    event.preventDefault()
    if (savingYear) return
    const activeSession = session.current
    setSavingYear(true)
    setYearError('')
    try {
      const csrf = await fetch('/api/csrf/', { credentials: 'include' })
      if (activeSession !== session.current) return
      if (!csrf.ok) throw new Error()
      const response = await fetch('/api/management/school-years/', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
        body: JSON.stringify({ name: schoolYearName }),
      })
      if (activeSession !== session.current) return
      if (await expiredWrite(response, activeSession)) return
      if (!response.ok) {
        const body = await response.json()
        if (activeSession === session.current) setYearError(body.name?.[0] || body.detail || 'School year could not be created.')
        return
      }
      setSchoolYearName('')
      await refreshYears()
    } catch {
      if (activeSession === session.current) setYearError('Could not confirm school year creation. Check the list before retrying.')
    } finally {
      if (activeSession === session.current) setSavingYear(false)
    }
  }

  async function expiredWrite(response, activeSession) {
    if (![401, 403].includes(response.status)) return false
    const status = await fetch('/api/management/status/', { credentials: 'include' })
    if (activeSession !== session.current) return true
    if (![401, 403].includes(status.status)) return false
    onExpired()
    return true
  }

  const publishCurriculum = async () => {
    const active = session.current
    const { id, schedule_digest } = selectedCurriculum
    let failure = 'Publication could not be confirmed. Check the saved status before retrying.'
    try {
      const csrf = await fetch('/api/csrf/', { credentials: 'include' })
      if (active !== session.current) return
      if (!csrf.ok || !schedule_digest) throw new Error()
      const response = await fetch('/api/management/curricula/' + id + '/publish/', {
        method: 'POST', credentials: 'include',
        headers: { 'X-CSRFToken': getCsrfToken(), 'If-Match': '"' + schedule_digest + '"' },
      })
      if (active !== session.current || await expiredWrite(response, active)) return
      const data = await response.json()
      if (active !== session.current) return
      if (response.ok && data.id === id && data.status === 'Published' && data.schedule_ready) {
        setSelectedCurriculum(data)
        setStatusMessage('Schedule published for ' + data.name + '. Students and teachers can now view it.')
        void refreshYears()
        return
      }
      failure = data.detail || failure
    } catch {
      // A lost response can follow a committed publication. Read back before retrying.
    }
    if (active !== session.current) return
    const latest = await loadCurriculumDetail(id)
    if (active !== session.current) return
    setStatusMessage(latest ? failure : 'Schedule unavailable. Reopen it to check the latest status.')
    setCurriculumStage('schedule')
    void refreshYears()
  }

  const submitTeacher = async (event) => {
    event.preventDefault()
    await fetch('/api/csrf/', { credentials: 'include' })
    const path = editingTeacherId
      ? `/api/management/teachers/${editingTeacherId}/`
      : '/api/management/teachers/'
    const response = await fetch(path, {
      method: editingTeacherId ? 'PATCH' : 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
      body: JSON.stringify(teacherForm),
    })
    const body = await response.json()
    if (!response.ok) setStatusMessage(body.detail || 'Teacher could not be saved.')
    else {
      setTeacherForm({ first_name: '', middle_initial: '', last_name: '' })
      setEditingTeacherId(null)
      setStatusMessage('')
      await loadP2Data()
    }
  }

  const deactivateTeacher = async (teacherId) => {
    await fetch('/api/csrf/', { credentials: 'include' })
    await fetch(`/api/management/teachers/${teacherId}/`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { 'X-CSRFToken': getCsrfToken() },
    })
    await loadP2Data()
  }

  const submitRoom = async (event) => {
    event.preventDefault()
    await fetch('/api/csrf/', { credentials: 'include' })
    const path = editingRoomId ? `/api/management/rooms/${editingRoomId}/` : '/api/management/rooms/'
    const response = await fetch(path, {
      method: editingRoomId ? 'PATCH' : 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
      body: JSON.stringify(roomForm),
    })
    const body = await response.json()
    if (!response.ok) setStatusMessage(body.detail || body.name?.[0] || 'Room could not be saved.')
    else {
      setRoomForm({ name: '' })
      setEditingRoomId(null)
      setStatusMessage('')
      await loadP2Data()
    }
  }

  const deactivateRoom = async (roomId) => {
    await fetch('/api/csrf/', { credentials: 'include' })
    await fetch(`/api/management/rooms/${roomId}/`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { 'X-CSRFToken': getCsrfToken() },
    })
    await loadP2Data()
  }

  const submitSubject = async (event) => {
    event.preventDefault()
    await fetch('/api/csrf/', { credentials: 'include' })
    const path = editingSubjectId ? `/api/management/subjects/${editingSubjectId}/` : '/api/management/subjects/'
    const response = await fetch(path, {
      method: editingSubjectId ? 'PATCH' : 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
      body: JSON.stringify(subjectForm),
    })
    const body = await response.json()
    if (!response.ok) setStatusMessage(body.detail || body.code?.[0] || 'Subject could not be saved.')
    else {
      setSubjectForm({ code: '', title: '', lec_units: 0, lab_units: 0 })
      setEditingSubjectId(null)
      setStatusMessage('')
      await loadP2Data()
    }
  }

  const deactivateSubject = async (subjectId) => {
    await fetch('/api/csrf/', { credentials: 'include' })
    await fetch(`/api/management/subjects/${subjectId}/`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { 'X-CSRFToken': getCsrfToken() },
    })
    await loadP2Data()
  }

  const submitClassType = async (event) => {
    event.preventDefault()
    await fetch('/api/csrf/', { credentials: 'include' })
    const response = await fetch('/api/management/class-types/', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
      body: JSON.stringify(classTypeForm),
    })
    if (response.ok) {
      setStatusMessage('')
      setClassTypeForm({ name: '', starts_at: '07:00', ends_at: '19:00' })
      await loadP2Data()
    } else setStatusMessage('Class type could not be saved. Check the name and operating hours.')
  }

  const submitSignatory = async (event) => {
    event.preventDefault()
    await fetch('/api/csrf/', { credentials: 'include' })
    const path = editingSignatoryId
      ? `/api/management/signatories/${editingSignatoryId}/`
      : '/api/management/signatories/'
    const response = await fetch(path, {
      method: editingSignatoryId ? 'PATCH' : 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
      body: JSON.stringify(signatoryForm),
    })
    if (response.ok) {
      setSignatoryForm({ role: '', full_name: '', position: '' })
      setEditingSignatoryId(null)
      setStatusMessage('')
      await loadP2Data()
    } else setStatusMessage('Signatory could not be saved.')
  }

  const removeSignatory = async (signatoryId) => {
    await fetch('/api/csrf/', { credentials: 'include' })
    await fetch(`/api/management/signatories/${signatoryId}/`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { 'X-CSRFToken': getCsrfToken() },
    })
    await loadP2Data()
  }

  const saveSettings = async (event) => {
    event.preventDefault()
    await fetch('/api/csrf/', { credentials: 'include' })
    const response = await fetch('/api/management/settings/', {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
      body: JSON.stringify({ header_text: settings.header_text, print_options: settings.print_options }),
    })
    setStatusMessage(response.ok ? 'School settings saved.' : 'School settings could not be saved.')
  }

  const previewImport = async (event) => {
    event.preventDefault()
    if (!importFile) return
    await fetch('/api/csrf/', { credentials: 'include' })
    const form = new FormData()
    form.append('file', importFile)
    if (importWorksheet) form.append('worksheet', importWorksheet)
    form.append('mapping', JSON.stringify(importMapping))
    const response = await fetch('/api/management/import/subjectcodes/preview/', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-CSRFToken': getCsrfToken() },
      body: form,
    })
    const body = await response.json()
    setImportPreview(body)
  }

  const analyzeImport = async (file, worksheet = '') => {
    if (!file) return
    await fetch('/api/csrf/', { credentials: 'include' })
    const form = new FormData()
    form.append('file', file)
    if (worksheet) form.append('worksheet', worksheet)
    const response = await fetch('/api/management/import/subjectcodes/analyze/', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-CSRFToken': getCsrfToken() },
      body: form,
    })
    const body = await response.json()
    setImportWorksheets(body.worksheets || [])
    setImportWorksheet((body.worksheets || [])[0] || '')
    setImportHeaders(body.headers || [])
    setImportMapping({
      code: body.suggested_mapping?.code || '',
      title: body.suggested_mapping?.title || '',
      lec_units: body.suggested_mapping?.lec_units || '',
      lab_units: body.suggested_mapping?.lab_units || '',
    })
  }

  const confirmImport = async () => {
    if (!importFile || !importPreview?.can_confirm) return
    await fetch('/api/csrf/', { credentials: 'include' })
    const form = new FormData()
    form.append('file', importFile)
    if (importWorksheet) form.append('worksheet', importWorksheet)
    form.append('mapping', JSON.stringify(importMapping))
    const response = await fetch('/api/management/import/subjectcodes/confirm/', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-CSRFToken': getCsrfToken() },
      body: form,
    })
    const body = await response.json()
    setStatusMessage(body.confirmed ? `Imported ${body.imported_count} subjects.` : body.detail || 'Import blocked.')
    if (body.confirmed) await loadP2Data()
  }

  const director = directorViews.includes(view)

  return (
    <main className="app-shell">
      <header className={director ? "app-header app-header--director" : "app-header"}>
        <div className="app-header-inner">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round">
              <rect x="3" y="5" width="18" height="16" rx="3" />
              <path d="M3 10h18M8 3v4M16 3v4" />
            </svg>
          </span>
          <div className="brand-text">
            <strong>SPA Scheduling System</strong>
            <span>CTU Ginatilan · {director ? 'Campus Director' : 'Class and teacher schedules'}</span>
          </div>
          {director ? (
            <button type="button" className="login-action" onClick={submitLogout}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
              </svg>
              Log out
            </button>
          ) : (
            <button type="button" className="login-action" onClick={() => setView('login')}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
              </svg>
              Log in
            </button>
          )}
        </div>
      </header>

      {view === 'public' && <PublishedSchedules />}

      {view === 'login' && (
        <section className="login-shell">
          <nav className="breadcrumbs" aria-label="Breadcrumb"><a href="#public" onClick={() => setView('public')}>Public</a> / Log in</nav>
          <h1>Campus Director</h1>
          {statusMessage && <p className="status-message">{statusMessage}</p>}
          <form onSubmit={submitLogin}>
            <label>Username<input name="username" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" /></label>
            <label>Password<input name="password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label>
            <button type="submit">Log in</button>
          </form>
        </section>
      )}

      {director && (
        <DirectorLayout view={view} onNavigate={navigate}>
          {view === 'director' && (
            <SchoolYearsPage years={schoolYears} name={schoolYearName} onNameChange={setSchoolYearName}
              onCreate={createSchoolYear} saving={savingYear} error={yearError || statusMessage}
              onOpen={openSchoolYear} onRetry={refreshFailed ? refreshYears : null} />
          )}

          {view === 'teachers' && (
            <>
              <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => navigate('director')}>Director</button> / Teachers</nav>
              <h1>Teachers</h1>
              <form className="p2-form" onSubmit={submitTeacher}>
                <input placeholder="First name" value={teacherForm.first_name} onChange={(event) => setTeacherForm({...teacherForm, first_name: event.target.value})} />
                <input placeholder="Middle initial" value={teacherForm.middle_initial} onChange={(event) => setTeacherForm({...teacherForm, middle_initial: event.target.value})} />
                <input placeholder="Last name" value={teacherForm.last_name} onChange={(event) => setTeacherForm({...teacherForm, last_name: event.target.value})} />
                <button type="submit">{editingTeacherId ? 'Save' : 'Add'}</button>
              </form>
              {statusMessage && <p className="status-message">{statusMessage}</p>}
              <div className="master-list">
                {managementTeachers.map((teacher) => (
                  <article key={teacher.id}>
                    <span>{teacher.first_name} {teacher.middle_initial} {teacher.last_name}</span>
                    {teacher.is_active ? (
                      <>
                        <button type="button" onClick={() => { setEditingTeacherId(teacher.id); setTeacherForm({ first_name: teacher.first_name, middle_initial: teacher.middle_initial, last_name: teacher.last_name }) }}>Edit</button>
                        <button type="button" onClick={() => deactivateTeacher(teacher.id)}>Deactivate</button>
                      </>
                    ) : <span>Inactive</span>}
                  </article>
                ))}
              </div>
            </>
          )}

          {view === 'subjects' && (
            <>
              <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => navigate('director')}>Director</button> / All Subjects</nav>
              <h1>All Subjects</h1>
              <form className="p2-form" onSubmit={submitSubject}>
                <input placeholder="Code" value={subjectForm.code} onChange={(event) => setSubjectForm({...subjectForm, code: event.target.value})} />
                <input placeholder="Title" value={subjectForm.title} onChange={(event) => setSubjectForm({...subjectForm, title: event.target.value})} />
                <input type="number" min="0" placeholder="LEC units" value={subjectForm.lec_units} onChange={(event) => setSubjectForm({...subjectForm, lec_units: Number(event.target.value)})} />
                <input type="number" min="0" placeholder="LAB units" value={subjectForm.lab_units} onChange={(event) => setSubjectForm({...subjectForm, lab_units: Number(event.target.value)})} />
                <button type="submit">{editingSubjectId ? 'Save' : 'Add'}</button>
              </form>
              {statusMessage && <p className="status-message">{statusMessage}</p>}
              <div className="master-list">
                {subjects.map((subject) => (
                  <article key={subject.id}>
                    <span>{subject.code} - {subject.title} ({subject.total_units} units, {subject.hours_per_week} hours)</span>
                    {subject.is_active ? (
                      <>
                        <button type="button" onClick={() => { setEditingSubjectId(subject.id); setSubjectForm({ code: subject.code, title: subject.title, lec_units: subject.lec_units, lab_units: subject.lab_units }) }}>Edit</button>
                        <button type="button" onClick={() => deactivateSubject(subject.id)}>Deactivate</button>
                      </>
                    ) : <span>Inactive</span>}
                  </article>
                ))}
              </div>
            </>
          )}

          {view === 'schoolyear' && selectedYear && (
            <SchoolYearCurricula key={semesterId} classTypes={classTypes} message={statusMessage}
              search={curriculumSearch} onSearch={setCurriculumSearch}
              filter={curriculumFilter} onFilter={setCurriculumFilter}
              year={selectedYear} terms={termsFor(schoolYearId)} semesterId={semesterId}
              onBack={() => navigate('director')} onSelect={selectSemester} onExpired={onExpired}
              onOpen={id => loadCurriculumDetail(id, true)}
              onCreate={() => navigate('curriculum')} />
          )}

          {view === 'curriculum' && selectedYear && curriculumStage === 'result' && (
            <CurriculumResult curriculum={selectedCurriculum} guard={wizardGuard} navigate={navigate}
              message={statusMessage} onExpired={onExpired} onPublish={publishCurriculum}
              onEdit={() => {
                setStatusMessage('')
                setCurriculumStage('schedule')
                void loadCurriculumDetail(selectedCurriculum.id)
              }} />
          )}

          {view === 'curriculum' && selectedYear && curriculumStage !== 'result' && (
            <CurriculumWizard key={curriculumStage}
              year={selectedYear} semester={semesters.find(term => term.id === semesterId)}
              navigate={navigate} curriculum={selectedCurriculum} guard={wizardGuard}
              current={curriculumStage === 'details' ? 0 : curriculumStage === 'subjects' ? 1 : 2}
              subjects={subjects} rooms={rooms} message={statusMessage}
              dayStart={classTypes.find(type => type.id === selectedCurriculum?.class_type)?.starts_at?.slice(0, 5)}
              onRefresh={() => {
                void refreshYears()
                return loadCurriculumDetail(selectedCurriculum.id)
              }}
              onResult={() => setCurriculumStage('result')} onClearStatus={() => setStatusMessage('')}
              onEditSubjects={() => {
                detailRequest.current++
                setStatusMessage('')
                setCurriculumStage('subjects')
              }}
              onBack={() => {
                if (wizardGuard.current?.canLeave()) setCurriculumStage('details')
              }}
              onConfirmed={data => {
                detailRequest.current++
                setSelectedCurriculum(data)
                setCurriculumStage('schedule')
                void refreshYears()
              }}
              teachers={managementTeachers} classTypes={classTypes} getCsrfToken={getCsrfToken}
              onSaved={data => {
                detailRequest.current++
                setSelectedCurriculum(data)
                setCurriculumStage('subjects')
              }} />
          )}

          {view === 'rooms' && (
            <>
              <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => navigate('director')}>Director</button> / Rooms</nav>
              <h1>Rooms</h1>
              <form className="p2-form" onSubmit={submitRoom}>
                <input placeholder="Room name" value={roomForm.name} onChange={(event) => setRoomForm({ name: event.target.value })} />
                <button type="submit">{editingRoomId ? 'Save' : 'Add'}</button>
              </form>
              {statusMessage && <p className="status-message">{statusMessage}</p>}
              <div className="master-list">
                {rooms.map((room) => (
                  <article key={room.id}>
                    <span>{room.name}</span>
                    {room.is_active ? (
                      <>
                        <button type="button" onClick={() => { setEditingRoomId(room.id); setRoomForm({ name: room.name }) }}>Edit</button>
                        <button type="button" onClick={() => deactivateRoom(room.id)}>Deactivate</button>
                      </>
                    ) : <span>Inactive</span>}
                  </article>
                ))}
              </div>
            </>
          )}

          {view === 'import' && (
            <>
              <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => navigate('director')}>Director</button> / Subject Import</nav>
              <h1>Subject Import</h1>
              {statusMessage && <p role="status" className={'status-message' + (statusMessage.startsWith('Imported ') ? ' success' : '')}>{statusMessage}</p>}
              <a href="/api/management/import/subjectcodes/template/" target="_blank" rel="noreferrer">Download standard XLSX template</a>
              <form className="p2-form" onSubmit={previewImport}>
                <input aria-label="Subject import file" type="file" accept=".xlsx,.csv" onChange={(event) => { setImportPreview(null); setStatusMessage(''); const file = event.target.files?.[0] || null; setImportFile(file); analyzeImport(file) }} />
                <button type="submit">Preview</button>
              </form>
              {importWorksheets.length > 0 && (
                <label>Worksheet
                  <select value={importWorksheet} onChange={(event) => { setImportWorksheet(event.target.value); analyzeImport(importFile, event.target.value) }}>
                    {importWorksheets.map((sheet) => <option key={sheet} value={sheet}>{sheet}</option>)}
                  </select>
                </label>
              )}
              {importHeaders.length > 0 && (
                <div className="mapping-grid">
                  {[
                    ['code', 'Subject code'],
                    ['title', 'Subject title'],
                    ['lec_units', 'Lecture units'],
                    ['lab_units', 'Laboratory units'],
                  ].map(([field, label]) => (
                    <label key={field}>{label}
                      <select value={importMapping[field] || ''} onChange={(event) => setImportMapping({...importMapping, [field]: event.target.value})}>
                        <option value="">Not mapped</option>
                        {importHeaders.map((header) => <option key={header} value={header}>{header}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              )}
              {importPreview && (
                <>
                  <p>{importPreview.row_count} valid rows; {importPreview.errors?.length || 0} errors</p>
                  {(importPreview.errors || []).map((error, index) => <p className="status-message" key={index}>{error}</p>)}
                  <button type="button" disabled={!importPreview.can_confirm} onClick={confirmImport}>Confirm Import</button>
                </>
              )}
            </>
          )}

          {view === 'settings' && (
            <>
              <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => navigate('director')}>Director</button> / School Settings</nav>
              <h1>School Settings</h1>
              {statusMessage && <p role="status" className={'status-message' + (statusMessage === 'School settings saved.' ? ' success' : '')}>{statusMessage}</p>}
              <form className="p2-form" onSubmit={saveSettings}>
                <input placeholder="Institution header" value={settings.header_text || ''} onChange={(event) => setSettings({...settings, header_text: event.target.value})} />
                <button type="submit">Save Header</button>
              </form>
              <form className="p2-form" onSubmit={submitClassType}>
                <input placeholder="Class type" value={classTypeForm.name} onChange={(event) => setClassTypeForm({...classTypeForm, name: event.target.value})} />
                <input aria-label="Class start time" type="time" value={classTypeForm.starts_at} onChange={(event) => setClassTypeForm({...classTypeForm, starts_at: event.target.value})} />
                <input aria-label="Class end time" type="time" value={classTypeForm.ends_at} onChange={(event) => setClassTypeForm({...classTypeForm, ends_at: event.target.value})} />
                <button type="submit">Add Class Type</button>
              </form>
              <div className="master-list">
                {classTypes.map((classType) => <article key={classType.id}><span>{classType.name}: {classType.starts_at}-{classType.ends_at}</span></article>)}
              </div>
              <h3>Legacy signatories</h3>
              <p>Set names and positions on the new curriculum form. These legacy records do not change schedule PDFs.</p>
              <form className="p2-form" onSubmit={submitSignatory}>
                <input placeholder="Role" value={signatoryForm.role} onChange={(event) => setSignatoryForm({...signatoryForm, role: event.target.value})} />
                <input placeholder="Full name (pending approval)" value={signatoryForm.full_name} onChange={(event) => setSignatoryForm({...signatoryForm, full_name: event.target.value})} />
                <input placeholder="Position (pending approval)" value={signatoryForm.position} onChange={(event) => setSignatoryForm({...signatoryForm, position: event.target.value})} />
                <button type="submit">{editingSignatoryId ? 'Save Signatory' : 'Add Signatory'}</button>
              </form>
              <div className="master-list">
                {signatories.map((signatory) => (
                  <article key={signatory.id}>
                    <span>{signatory.role}: {signatory.full_name || 'Name pending'} - {signatory.position || 'Position pending'}</span>
                    <button type="button" onClick={() => { setEditingSignatoryId(signatory.id); setSignatoryForm({ role: signatory.role, full_name: signatory.full_name, position: signatory.position }) }}>Edit</button>
                    <button type="button" onClick={() => removeSignatory(signatory.id)}>Remove</button>
                  </article>
                ))}
              </div>
            </>
          )}
        </DirectorLayout>
      )}
    </main>
  )
}

export default App

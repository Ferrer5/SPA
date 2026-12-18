import { useEffect, useState } from 'react'
import './App.css'

function App() {
  const [view, setView] = useState('public')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [curricula, setCurricula] = useState([])
  const [managementTeachers, setManagementTeachers] = useState([])
  const [schoolYears, setSchoolYears] = useState([])
  const [semesters, setSemesters] = useState([])
  const [schoolYearName, setSchoolYearName] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [teachers, setTeachers] = useState([])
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
  const [curriculums, setCurriculums] = useState([])
  const [selectedCurriculum, setSelectedCurriculum] = useState(null)
  const [subjectSearch, setSubjectSearch] = useState('')
  const [curriculumForm, setCurriculumForm] = useState({
    name: '',
    major: '',
    student_count: 0,
    assignment: '',
    class_type: '',
    adviser: '',
  })
  const [selectedSubjectId, setSelectedSubjectId] = useState(null)
  const [publicSearch, setPublicSearch] = useState('')
  const [publicSemesterId, setPublicSemesterId] = useState('')
  const [selectedPublicCurriculum, setSelectedPublicCurriculum] = useState(null)
  const [selectedPublicTeacher, setSelectedPublicTeacher] = useState(null)
  const [curriculumMeetings, setCurriculumMeetings] = useState([])
  const [meetingForm, setMeetingForm] = useState({
    instructor: '',
    room: '',
    component: 'LEC',
    day: 'Monday',
    start_time: '07:00',
    duration_minutes: 60,
  })

  const loadPublicData = async () => {
    setStatusMessage('')
    try {
      const query = new URLSearchParams()
      if (publicSemesterId) query.set('semester', publicSemesterId)
      if (publicSearch.trim()) query.set('search', publicSearch.trim())
      const queryString = query.toString()
      const publicPath = `/api/public/curricula/${queryString ? `?${queryString}` : ''}`
      const [curriculumResponse, teacherResponse] = await Promise.all([
        fetch(publicPath, { credentials: 'include' }),
        fetch('/api/public/teachers/', { credentials: 'include' }),
      ])
      if (!curriculumResponse.ok || !teacherResponse.ok) {
        throw new Error('Public schedule data could not be loaded.')
      }
      setCurricula(await curriculumResponse.json())
      setTeachers(await teacherResponse.json())
    } catch (error) {
      setStatusMessage(error.message)
    }
  }

  const loadManagementData = async () => {
    const [yearResponse, semesterResponse] = await Promise.all([
      fetch('/api/management/school-years/', { credentials: 'include' }),
      fetch('/api/management/semesters/', { credentials: 'include' }),
    ])
    if (!yearResponse.ok || !semesterResponse.ok) {
      throw new Error('Management data could not be loaded.')
    }
    const yearData = await yearResponse.json()
    const semesterData = await semesterResponse.json()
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

  const loadCurriculums = async (semesterId) => {
    if (!semesterId) return
    const response = await fetch(`/api/management/semesters/${semesterId}/curricula/`, { credentials: 'include' })
    if (response.ok) setCurriculums(await response.json())
  }

  const loadCurriculumDetail = async (curriculumId) => {
    const response = await fetch(`/api/management/curricula/${curriculumId}/`, { credentials: 'include' })
    if (response.ok) setSelectedCurriculum(await response.json())
  }

  useEffect(() => {
    const loadInitialPublicData = async () => {
      try {
        const [curriculumResponse, teacherResponse] = await Promise.all([
          fetch('/api/public/curricula/', { credentials: 'include' }),
          fetch('/api/public/teachers/', { credentials: 'include' }),
        ])
        if (!curriculumResponse.ok || !teacherResponse.ok) {
          throw new Error('Public schedule data could not be loaded.')
        }
        setCurricula(await curriculumResponse.json())
        setTeachers(await teacherResponse.json())
      } catch (error) {
        setStatusMessage(error.message)
      }
    }
    void loadInitialPublicData()
  }, [])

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
      await fetch('/api/csrf/', { credentials: 'include' })
      const response = await fetch('/api/management/auth/login/', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken': getCsrfToken(),
        },
        body: JSON.stringify({ username, password }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.detail || 'Login failed.')
      const semesterData = await loadManagementData()
      await loadP2Data()
      if (semesterData?.[0]) await loadCurriculums(semesterData[0].id)
      setPassword('')
      setView('director')
    } catch (error) {
      setStatusMessage(error.message)
    }
  }

  const submitLogout = async () => {
    await fetch('/api/csrf/', { credentials: 'include' })
    await fetch('/api/management/auth/logout/', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-CSRFToken': getCsrfToken() },
    })
    setView('public')
    setUsername('')
    setPassword('')
    setStatusMessage('')
  }

  const createSchoolYear = async (event) => {
    event.preventDefault()
    setStatusMessage('')
    await fetch('/api/csrf/', { credentials: 'include' })
    const response = await fetch('/api/management/school-years/', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': getCsrfToken(),
      },
      body: JSON.stringify({ name: schoolYearName }),
    })
    const body = await response.json()
    if (!response.ok) {
      const message = body.name?.[0] || body.detail || 'School year could not be created.'
      setStatusMessage(message)
      return
    }
    setSchoolYearName('')
    await loadManagementData()
  }

  const createCurriculum = async (event) => {
    event.preventDefault()
    const semesterId = semesters[0]?.id
    if (!semesterId) return
    await fetch('/api/csrf/', { credentials: 'include' })
    const response = await fetch(`/api/management/semesters/${semesterId}/curricula/`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
      body: JSON.stringify({
        ...curriculumForm,
        student_count: Number(curriculumForm.student_count),
      }),
    })
    const body = await response.json()
    if (!response.ok) setStatusMessage(body.detail || body.name?.[0] || 'Curriculum could not be created.')
    else {
      setCurriculumForm({ name: '', major: '', student_count: 0, assignment: '', class_type: '', adviser: '' })
      await loadCurriculums(semesterId)
      setSelectedCurriculum(body)
      setView('curriculum')
    }
  }

  const addCurriculumSubject = async (subjectId) => {
    if (!selectedCurriculum) return
    await fetch('/api/csrf/', { credentials: 'include' })
    const response = await fetch(`/api/management/curricula/${selectedCurriculum.id}/subjects/`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
      body: JSON.stringify({ subject: subjectId }),
    })
    if (response.ok) await loadCurriculumDetail(selectedCurriculum.id)
  }

  const removeCurriculumSubject = async (itemId) => {
    await fetch('/api/csrf/', { credentials: 'include' })
    await fetch(`/api/management/curriculum-subjects/${itemId}/`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { 'X-CSRFToken': getCsrfToken() },
    })
    await loadCurriculumDetail(selectedCurriculum.id)
  }

  const loadMeetings = async (curriculumSubjectId) => {
    setSelectedSubjectId(curriculumSubjectId)
    const response = await fetch(`/api/management/curriculum-subjects/${curriculumSubjectId}/meetings/`, { credentials: 'include' })
    if (response.ok) setCurriculumMeetings(await response.json())
  }

  const saveMeeting = async (event) => {
    event.preventDefault()
    if (!selectedSubjectId) return
    await fetch('/api/csrf/', { credentials: 'include' })
    const response = await fetch(`/api/management/curriculum-subjects/${selectedSubjectId}/meetings/`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
      body: JSON.stringify(meetingForm),
    })
    const body = await response.json()
    if (!response.ok) setStatusMessage(body.detail || 'Meeting could not be saved.')
    else {
      setStatusMessage('')
      await loadMeetings(selectedSubjectId)
      await loadCurriculumDetail(selectedCurriculum.id)
    }
  }

  const removeMeeting = async (meetingId) => {
    await fetch('/api/csrf/', { credentials: 'include' })
    await fetch(`/api/management/meetings/${meetingId}/`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { 'X-CSRFToken': getCsrfToken() },
    })
    await loadMeetings(selectedSubjectId)
    await loadCurriculumDetail(selectedCurriculum.id)
  }

  const publishCurriculum = async () => {
    if (!selectedCurriculum) return
    await fetch('/api/csrf/', { credentials: 'include' })
    const response = await fetch(`/api/management/curricula/${selectedCurriculum.id}/publish/`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-CSRFToken': getCsrfToken() },
    })
    const body = await response.json()
    if (!response.ok) setStatusMessage(body.detail || 'Curriculum could not be published.')
    else {
      setStatusMessage('Curriculum published.')
      await loadCurriculumDetail(selectedCurriculum.id)
      await loadPublicData()
    }
  }

  const openPublicCurriculum = async (curriculumId) => {
    const response = await fetch(`/api/public/curricula/${curriculumId}/`, { credentials: 'include' })
    if (response.ok) setSelectedPublicCurriculum(await response.json())
  }

  const openPublicTeacher = async (teacherId) => {
    const response = await fetch(`/api/public/teachers/${teacherId}/schedule/`, { credentials: 'include' })
    if (response.ok) setSelectedPublicTeacher(await response.json())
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
      setClassTypeForm({ name: '', starts_at: '07:00', ends_at: '19:00' })
      await loadP2Data()
    }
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
      await loadP2Data()
    }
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
    if (response.ok) setStatusMessage('School settings saved.')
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

  return (
    <main className="app-shell">
      <header className="app-header">
        {view === 'director' ? (
          <button type="button" className="login-action" onClick={submitLogout}>Log out</button>
        ) : (
          <button type="button" className="login-action" onClick={() => setView('login')}>Log in</button>
        )}
        <div className="school-header"><strong>SPA Scheduling System</strong></div>
      </header>

      {view === 'public' && (
        <section className="public-shell">
          <h1>Published Schedules</h1>
          <div className="public-search">
            <input
              placeholder="Search curriculum"
              value={publicSearch}
              onChange={(event) => setPublicSearch(event.target.value)}
            />
            <select value={publicSemesterId} onChange={(event) => setPublicSemesterId(event.target.value)}>
              <option value="">All terms</option>
              {semesters.map((semester) => <option key={semester.id} value={semester.id}>{semester.term} Semester</option>)}
            </select>
            <button type="button" onClick={loadPublicData}>Search</button>
          </div>
          <div className="schedule-folders">
            <button type="button" onClick={loadPublicData}>Curriculum Schedules</button>
            <button type="button" onClick={loadPublicData}>Teacher Schedules</button>
          </div>
          {statusMessage && <p className="status-message">{statusMessage}</p>}
          <div className="public-results">
            {curricula.map((item) => (
              <article key={item.id} className="public-card">
                <button type="button" onClick={() => openPublicCurriculum(item.id)}>{item.name}</button>
                <a href={`/api/public/curricula/${item.id}/print/`} target="_blank" rel="noreferrer">Print / Save PDF</a>
              </article>
            ))}
            {teachers.map((item) => (
              <article key={item.id} className="public-card">
                <button type="button" onClick={() => openPublicTeacher(item.id)}>{item.first_name} {item.middle_initial} {item.last_name}</button>
              </article>
            ))}
          </div>
          {selectedPublicCurriculum && (
            <div className="public-detail">
              <h2>{selectedPublicCurriculum.name}</h2>
              <p>{selectedPublicCurriculum.student_count} students | {selectedPublicCurriculum.class_type_name} | {selectedPublicCurriculum.school_year} Term {selectedPublicCurriculum.term}</p>
              {(selectedPublicCurriculum.meetings || []).map((meeting) => (
                <p key={meeting.id}>{meeting.day} {meeting.start_time}-{meeting.end_time} | {meeting.component}</p>
              ))}
            </div>
          )}
          {selectedPublicTeacher && (
            <div className="public-detail">
              <h2>{selectedPublicTeacher.teacher.first_name} {selectedPublicTeacher.teacher.middle_initial} {selectedPublicTeacher.teacher.last_name}</h2>
              {(selectedPublicTeacher.meetings || []).map((meeting) => (
                <p key={meeting.id}>{meeting.day} {meeting.start_time}-{meeting.end_time} | {meeting.component}</p>
              ))}
            </div>
          )}
        </section>
      )}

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

      {view === 'director' && (
        <div className="director-layout">
          <aside className="director-sidebar">
            <nav aria-label="Director folders">
              <button type="button" onClick={() => setView('director')}>School Year</button>
              <button type="button" onClick={() => setView('curriculums')}>Curriculums</button>
              <button type="button" onClick={() => setView('teachers')}>Teachers</button>
              <button type="button" onClick={() => setView('subjects')}>All Subjects</button>
              <button type="button" onClick={() => setView('rooms')}>Rooms</button>
              <button type="button" onClick={() => setView('import')}>Subject Import</button>
              <button type="button" onClick={() => setView('settings')}>School Settings</button>
            </nav>
          </aside>
          <section className="director-main">
            {view === 'director' && (
              <>
                <nav className="breadcrumbs" aria-label="Breadcrumb">Director / School Year</nav>
                <h1>School Years</h1>
                <form className="school-year-form" onSubmit={createSchoolYear}>
                  <label>School year<input value={schoolYearName} onChange={(event) => setSchoolYearName(event.target.value)} placeholder="2026-2027" /></label>
                  <button type="submit">New</button>
                </form>
                {statusMessage && <p className="status-message">{statusMessage}</p>}
                <div className="folder-list">
                  {schoolYears.map((year) => (
                    <article key={year.id}>
                      <strong>{year.name}</strong>
                      <span>{semesters.filter((semester) => semester.school_year === year.id).length} semesters</span>
                    </article>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {view === 'teachers' && (
        <section className="director-main director-placeholder">
          <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => setView('director')}>Director</button> / Teachers</nav>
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
        </section>
      )}

      {view === 'subjects' && (
        <section className="director-main director-placeholder">
          <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => setView('director')}>Director</button> / All Subjects</nav>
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
        </section>
      )}

      {view === 'curriculums' && (
        <section className="director-main director-placeholder">
          <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => setView('director')}>Director</button> / Curriculums</nav>
          <h1>Curriculums</h1>
          <form className="p2-form" onSubmit={createCurriculum}>
            <input placeholder="Curriculum name" value={curriculumForm.name} onChange={(event) => setCurriculumForm({...curriculumForm, name: event.target.value})} />
            <input placeholder="Major" value={curriculumForm.major} onChange={(event) => setCurriculumForm({...curriculumForm, major: event.target.value})} />
            <input type="number" min="0" placeholder="Students" value={curriculumForm.student_count} onChange={(event) => setCurriculumForm({...curriculumForm, student_count: event.target.value})} />
            <input placeholder="Assignment" value={curriculumForm.assignment} onChange={(event) => setCurriculumForm({...curriculumForm, assignment: event.target.value})} />
            <select value={curriculumForm.class_type} onChange={(event) => setCurriculumForm({...curriculumForm, class_type: event.target.value})}>
              <option value="">Class type</option>
              {classTypes.map((classType) => <option key={classType.id} value={classType.id}>{classType.name}</option>)}
            </select>
            <select value={curriculumForm.adviser} onChange={(event) => setCurriculumForm({...curriculumForm, adviser: event.target.value})}>
              <option value="">Adviser</option>
              {managementTeachers.filter((teacher) => teacher.is_active).map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.first_name} {teacher.last_name}</option>)}
            </select>
            <button type="submit">New Curriculum</button>
          </form>
          {statusMessage && <p className="status-message">{statusMessage}</p>}
          <div className="folder-list">
            {curriculums.map((curriculum) => (
              <article key={curriculum.id}>
                <button type="button" onClick={() => { loadCurriculumDetail(curriculum.id); setView('curriculum') }}>{curriculum.name}</button>
                <span>{curriculum.status}</span>
              </article>
            ))}
          </div>
        </section>
      )}

      {view === 'curriculum' && selectedCurriculum && (
        <section className="director-main director-placeholder">
          <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => setView('curriculums')}>Curriculums</button> / {selectedCurriculum.name}</nav>
          <h1>{selectedCurriculum.name}</h1>
          <p>{selectedCurriculum.student_count} students | {selectedCurriculum.major || 'No major'} | {selectedCurriculum.status}</p>
          <p><strong>{selectedCurriculum.total_units}</strong> units | <strong>{selectedCurriculum.hours_per_week}</strong> hours/week | <strong>{selectedCurriculum.preparations}</strong> preparations</p>
          <div className="curriculum-actions">
            <button type="button" onClick={publishCurriculum}>Publish</button>
            <a href={`/api/management/curricula/${selectedCurriculum.id}/print/`} target="_blank" rel="noreferrer">Print / Save PDF</a>
          </div>
          <input placeholder="Search subjects" value={subjectSearch} onChange={(event) => setSubjectSearch(event.target.value)} />
          <div className="master-list">
            {subjects.filter((subject) => subject.is_active && `${subject.code} ${subject.title}`.toLowerCase().includes(subjectSearch.toLowerCase())).map((subject) => (
              <article key={subject.id}>
                <span>{subject.code} - {subject.title} ({subject.total_units} units, {subject.hours_per_week} hours)</span>
                <button type="button" onClick={() => addCurriculumSubject(subject.id)}>Select</button>
              </article>
            ))}
          </div>
          <h2>Selected Subjects</h2>
          <div className="master-list">
            {(selectedCurriculum.curriculum_subjects || []).map((item) => (
              <article key={item.id}>
                <span>{item.subject_code} - {item.subject_title}: LEC {item.lec_remaining}/{item.copied_lec_hours} remaining, LAB {item.lab_remaining}/{item.copied_lab_hours} remaining</span>
                <button type="button" onClick={() => removeCurriculumSubject(item.id)}>Remove</button>
                <button type="button" onClick={() => loadMeetings(item.id)}>Select the Teacher and Schedule</button>
              </article>
            ))}
          </div>
          {selectedSubjectId && (
            <div className="scheduling-panel">
              <h2>Monday-Sunday Scheduling</h2>
              <form className="p2-form" onSubmit={saveMeeting}>
                <select value={meetingForm.instructor} onChange={(event) => setMeetingForm({...meetingForm, instructor: event.target.value})}>
                  <option value="">Instructor</option>
                  {managementTeachers.filter((teacher) => teacher.is_active).map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.first_name} {teacher.last_name}</option>)}
                </select>
                <select value={meetingForm.room} onChange={(event) => setMeetingForm({...meetingForm, room: event.target.value})}>
                  <option value="">Room</option>
                  {rooms.filter((room) => room.is_active).map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
                </select>
                <select value={meetingForm.component} onChange={(event) => setMeetingForm({...meetingForm, component: event.target.value})}>
                  <option value="LEC">LEC</option>
                  <option value="LAB">LAB</option>
                </select>
                <select value={meetingForm.day} onChange={(event) => setMeetingForm({...meetingForm, day: event.target.value})}>
                  {['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].map((day) => <option key={day} value={day}>{day}</option>)}
                </select>
                <input type="time" value={meetingForm.start_time} onChange={(event) => setMeetingForm({...meetingForm, start_time: event.target.value})} />
                <input type="number" min="1" value={meetingForm.duration_minutes} onChange={(event) => setMeetingForm({...meetingForm, duration_minutes: Number(event.target.value)})} />
                <button type="submit">Save Meeting</button>
              </form>
              {statusMessage && <p className="status-message">{statusMessage}</p>}
              <div className="meeting-grid">
                {['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].map((day) => (
                  <div key={day}>
                    <strong>{day}</strong>
                    {curriculumMeetings.filter((meeting) => meeting.day === day).map((meeting) => (
                      <button type="button" key={meeting.id} onClick={() => removeMeeting(meeting.id)}>
                        {meeting.start_time}-{meeting.end_time} {meeting.component}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {view === 'rooms' && (
        <section className="director-main director-placeholder">
          <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => setView('director')}>Director</button> / Rooms</nav>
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
        </section>
      )}

      {view === 'import' && (
        <section className="director-main director-placeholder">
          <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => setView('director')}>Director</button> / Subject Import</nav>
          <h1>Subjectcodes Import</h1>
          <a href="/api/management/import/subjectcodes/template/" target="_blank" rel="noreferrer">Download standard XLSX template</a>
          <form className="p2-form" onSubmit={previewImport}>
            <input type="file" accept=".xlsx,.csv" onChange={(event) => { const file = event.target.files?.[0] || null; setImportFile(file); analyzeImport(file) }} />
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
        </section>
      )}

      {view === 'settings' && (
        <section className="director-main director-placeholder">
          <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => setView('director')}>Director</button> / School Settings</nav>
          <h1>School Settings</h1>
          <form className="p2-form" onSubmit={saveSettings}>
            <input placeholder="Institution header" value={settings.header_text || ''} onChange={(event) => setSettings({...settings, header_text: event.target.value})} />
            <button type="submit">Save Header</button>
          </form>
          <form className="p2-form" onSubmit={submitClassType}>
            <input placeholder="Class type" value={classTypeForm.name} onChange={(event) => setClassTypeForm({...classTypeForm, name: event.target.value})} />
            <input type="time" value={classTypeForm.starts_at} onChange={(event) => setClassTypeForm({...classTypeForm, starts_at: event.target.value})} />
            <input type="time" value={classTypeForm.ends_at} onChange={(event) => setClassTypeForm({...classTypeForm, ends_at: event.target.value})} />
            <button type="submit">Add Class Type</button>
          </form>
          <div className="master-list">
            {classTypes.map((classType) => <article key={classType.id}><span>{classType.name}: {classType.starts_at}-{classType.ends_at}</span></article>)}
          </div>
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
        </section>
      )}
    </main>
  )
}

export default App

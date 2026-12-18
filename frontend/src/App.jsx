import { useEffect, useState } from 'react'
import './App.css'

function App() {
  const [view, setView] = useState('public')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [curricula, setCurricula] = useState([])
  const [teachers, setTeachers] = useState([])
  const [schoolYears, setSchoolYears] = useState([])
  const [semesters, setSemesters] = useState([])
  const [schoolYearName, setSchoolYearName] = useState('')
  const [statusMessage, setStatusMessage] = useState('')

  const loadPublicData = async () => {
    setStatusMessage('')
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

  const loadManagementData = async () => {
    const [yearResponse, semesterResponse] = await Promise.all([
      fetch('/api/management/school-years/', { credentials: 'include' }),
      fetch('/api/management/semesters/', { credentials: 'include' }),
    ])
    if (!yearResponse.ok || !semesterResponse.ok) {
      throw new Error('Management data could not be loaded.')
    }
    setSchoolYears(await yearResponse.json())
    setSemesters(await semesterResponse.json())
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
      await loadManagementData()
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
          <div className="schedule-folders">
            <button type="button" onClick={loadPublicData}>Curriculum Schedules</button>
            <button type="button" onClick={loadPublicData}>Teacher Schedules</button>
          </div>
          {statusMessage && <p className="status-message">{statusMessage}</p>}
          <div className="public-results">
            {curricula.map((item) => <p key={item.id}>{item.name}</p>)}
            {teachers.map((item) => <p key={item.id}>{item.first_name} {item.last_name}</p>)}
          </div>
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
              <button type="button" onClick={() => setView('teachers')}>Teachers</button>
              <button type="button" onClick={() => setView('subjects')}>All Subjects</button>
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
          <p>Teacher management is part of P2.</p>
        </section>
      )}

      {view === 'subjects' && (
        <section className="director-main director-placeholder">
          <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => setView('director')}>Director</button> / All Subjects</nav>
          <h1>All Subjects</h1>
          <p>Subject management is part of P2.</p>
        </section>
      )}
    </main>
  )
}

export default App

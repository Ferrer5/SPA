import { useState } from 'react'
import './App.css'

function App() {
  const [view, setView] = useState('public')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [curricula, setCurricula] = useState([])
  const [teachers, setTeachers] = useState([])
  const [statusMessage, setStatusMessage] = useState('')

  const loadPublicData = async () => {
    setView('public')
    setStatusMessage('')
    try {
      const [curriculumResponse, teacherResponse] = await Promise.all([
        fetch('/api/public/curricula/'),
        fetch('/api/public/teachers/'),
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

  const submitLogin = async (event) => {
    event.preventDefault()
    setStatusMessage('')
    try {
      await fetch('/api/csrf/', { credentials: 'include' })
      const csrfCookie = document.cookie
        .split('; ')
        .find((item) => item.startsWith('csrftoken='))
      const response = await fetch('/api/management/auth/login/', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken': csrfCookie ? decodeURIComponent(csrfCookie.split('=')[1]) : '',
        },
        body: JSON.stringify({ username, password }),
      })
      if (!response.ok) throw new Error('Login failed.')
      setView('director')
    } catch (error) {
      setStatusMessage(error.message)
    }
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <button type="button" className="login-action" onClick={() => setView('login')}>
          Log in
        </button>
        <div className="school-header">
          <strong>SPA Scheduling System</strong>
        </div>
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
        <aside className="director-shell">
          <nav>
            <a href="#school-year">School Year</a>
            <a href="#teachers">Teachers</a>
            <a href="#subjects">All Subjects</a>
          </nav>
        </aside>
      )}
    </main>
  )
}

export default App

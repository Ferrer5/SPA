import { useCallback, useEffect, useRef, useState } from 'react'
import './App.css'
import RecordEditor from './RecordEditor'
import { recordFields } from './recordFields'
import ManagementActions from './ManagementActions'
import { nameOf, readOnly } from './actionClient'
import PublishedSchedules from './PublishedSchedules'
import CurriculumWorkspace from './CurriculumWorkspace'
import CurriculumList from './CurriculumList'
import SubjectCatalog from './SubjectCatalog'
import CampusConfiguration from './CampusConfiguration'
import { directorData, hasDirectorSession, logoutDirector } from './managementResponses'
import './DirectorActions.css'
import { DirectorNav, WorkspaceSkeleton } from './DirectorWorkspace'
import { ResourceDirectory, YearsDirectory } from './Directory'
import './WorkspaceControls.css'

async function checkLoginResponse(response) {
  const isJson = response.headers.get('content-type')?.includes('application/json')
  const body = isJson ? await response.json().catch(() => null) : null
  if (response.ok && body) return
  if (body?.detail === 'Login failed.') {
    throw new Error('Login failed. Check your username and password, including capital letters and any extra spaces.')
  }
  if (typeof body?.detail === 'string') throw new Error(body.detail)
  if (response.status === 403) {
    throw new Error('Sign-in request blocked (403). Refresh the page and check the site address before trying again.')
  }
  throw new Error(`Sign-in service returned an unexpected response (HTTP ${response.status}). Please try again.`)
}

function App() {
  const shell = useRef(null)
  const [showIntro, setShowIntro] = useState(true)
  const [sessionCheck, setSessionCheck] = useState('checking')
  const [logoutState, setLogoutState] = useState('idle')
  const [view, setView] = useState('public')
  const managing = view !== 'public' && view !== 'login'
  const [loadingWorkspace, setLoadingWorkspace] = useState(false)
  const [openingId, setOpeningId] = useState(null)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [signingIn, setSigningIn] = useState(false)
  const [semesterId, setSemesterId] = useState('')
  const [managementTeachers, setManagementTeachers] = useState([])
  const [schoolYears, setSchoolYears] = useState([])
  const yearRefresh = useRef(0)
  const [semesters, setSemesters] = useState([])
  const [editor,setEditor] = useState(null)
  const [status, setStatus] = useState({ message: '', success: false })
  useEffect(() => {
    if (!status.success || view !== 'settings') return
    const timer = window.setTimeout(() => setStatus(current => current === status ? {message:'',success:false} : current),6000)
    return () => window.clearTimeout(timer)
  },[status,view])
  const statusMessage = status.message
  const setStatusMessage = (message, success = false) => setStatus({ message, success })
  const feedback = statusMessage && (
    <p role="status" className={status.success ? 'status-message success' : 'status-message'}>{statusMessage}</p>
  )
  const [rooms, setRooms] = useState([])
  const [subjects, setSubjects] = useState([])
  const [classTypes, setClassTypes] = useState([])
  const [signatoryDefaults, setSignatoryDefaults] = useState({})
  const [settings, setSettings] = useState({ campus_name: '', school_address: '' })
  const [schoolInfo, setSchoolInfo] = useState({ campus_name: '' })
  const [schoolInfoFailed, setSchoolInfoFailed] = useState(false)
  const [schoolAttempt, setSchoolAttempt] = useState(0)
  const [programs, setPrograms] = useState([])
  const [curriculums, setCurriculums] = useState(null)
  const [curriculaError, setCurriculaError] = useState(false)
  const [selectedCurriculum, setSelectedCurriculum] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/public/school-info/', {signal:controller.signal, cache:'no-store'})
      .then(response => {
        if (!response.ok) throw new Error()
        return response.json()
      })
      .then(data => {
        if (typeof data.campus_name !== 'string') throw new Error()
        if (!controller.signal.aborted) {setSchoolInfo(data); setSchoolInfoFailed(false)}
      })
      .catch(() => {if (!controller.signal.aborted) setSchoolInfoFailed(true)})
    return () => controller.abort()
  }, [schoolAttempt])
  const [entryStep, setEntryStep] = useState(null)
  const saving = useRef(false)
  const [task,setTask] = useState(null)
  const [selected,setSelected] = useState([])
  const [revision,setRevision] = useState(0)
  const dirty = useRef(false)
  const termYear = schoolYears.find(y => y.id === semesters.find(t => String(t.id) === String(semesterId))?.school_year)
  const locked = readOnly(termYear)
  const showAction = (kind, action, rows, signedCopy=false) => {setStatusMessage('');setTask({kind,action,rows,signedCopy})}
  const check = row => <input type="checkbox" aria-label={'Select ' + nameOf(row)}
    checked={selected.includes(row.id)} onChange={e => setSelected(e.target.checked ?
      [...selected,row.id] : selected.filter(id => id !== row.id))}/>
  const discard = () => !saving.current && (!dirty.current || window.confirm('Leave with unsaved changes?'))
  useEffect(() => {
    function warn(event) {
      if (dirty.current || saving.current) { event.preventDefault(); event.returnValue = '' }
    }
    window.addEventListener('beforeunload',warn)
    return () => window.removeEventListener('beforeunload',warn)
  },[])
  const navigate = next => {
    if (view === 'subjects' && next === view) return true
    if (!discard()) return false
    setEditor(null)
    dirty.current = false
    setSelected([])
    setTask(null)
    setStatusMessage('')
    setOpeningId(null)
    if (next === 'director') loadManagementData().catch(() => setStatusMessage('Unable to refresh school years. Reopen School Year to retry.'))
    if (next === 'curriculums') {
      setCurriculums(null)
      setCurriculaError(false)
      setRevision(n => n+1)
    }
    setView(next)
    return true
  }
  const openTerm = id => {
    if (navigate('curriculums')) {
      setSemesterId(String(id))
    }
  }

  useEffect(() => {
    const root = shell.current
    const keyboard = () => { root.dataset.input = 'keyboard' }
    const pointer = () => { root.dataset.input = 'pointer' }
    // After a click on static text the next key can target the document body.
    document.addEventListener('keydown', keyboard, true)
    root.addEventListener('pointerdown', pointer, true)
    return () => {
      document.removeEventListener('keydown', keyboard, true)
      root.removeEventListener('pointerdown', pointer, true)
    }
  }, [])

  useEffect(() => {
    if (!managing) return
    if (shell.current.dataset.input === 'keyboard') {
      shell.current.querySelector('.director-main h1')?.focus({ preventScroll: true })
    }
    shell.current.querySelector('.director-layout > section')?.scrollTo(0,0)
    window.scrollTo(0, 0)
  }, [view, managing])

  useEffect(() => {
    if (!openingId) return
    const controller = new AbortController()
    fetch(`/api/management/curricula/${openingId}/`, { credentials: 'include', signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error()
        return response.json()
      })
      .then(data => {
        if (!controller.signal.aborted) {
          setSelectedCurriculum(data)
          setOpeningId(null)
          setView('curriculum')
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setStatusMessage('Curriculum unavailable. Refresh the semester list.')
          setOpeningId(null)
        }
      })
    return () => controller.abort()
  }, [openingId])

  const loadManagementData = useCallback(async (signal) => {
    const revision = ++yearRefresh.current
    const [years, terms] = await Promise.all([
      directorData('school-years', signal),
      directorData('semesters', signal),
    ])
    if (revision !== yearRefresh.current || signal?.aborted) return {years,terms}
    setSchoolYears(years)
    setSemesters(terms)
    const current = years.find(y => y.is_current)
    setSemesterId(previous => terms.some(t => String(t.id) === String(previous)) ? previous :
      String(terms.find(t => t.school_year === current?.id)?.id || ''))
    return {years, terms}
  }, [])

  // Keep creation counts current even before the next directory reload.
  // Navigating to School Year reloads all totals, including meeting progress.
  const sectionSaved = saved => {
    if (!selectedCurriculum && saved?.id) {
      const year = semesters.find(t => t.id === saved.semester)?.school_year
      setSchoolYears(rows => rows.map(row => row.id === year ?
        {...row,curriculum_count:row.curriculum_count+1} : row))
    }
    setSelectedCurriculum(saved)
  }

  const loadSignatoryDefaults = useCallback(async (signal) => {
    setSignatoryDefaults(await directorData('signatory-defaults', signal))
  }, [])

  const loadP2Data = useCallback(async (signal) => {
    const paths = [
      ['teachers', setManagementTeachers],
      ['rooms', setRooms],
      ['subjects', setSubjects],
      ['class-types', setClassTypes],
      ['settings', setSettings],
      ['programs', setPrograms],
    ]
    const records = await Promise.all(paths.map(([path]) => directorData(path, signal)))
    paths.forEach(([, setter], index) => setter(records[index]))
  }, [])

  const openWorkspace = useCallback(async (signal) => {
    setLoadingWorkspace(true)
    try {
      await Promise.all([loadManagementData(signal), loadP2Data(signal), loadSignatoryDefaults(signal)])
      if (!signal?.aborted) setView('director')
    } finally {
      if (!signal?.aborted) setLoadingWorkspace(false)
    }
  }, [loadManagementData, loadP2Data, loadSignatoryDefaults])

  useEffect(() => {
    if (sessionCheck !== 'checking') return
    const controller = new AbortController()
    const { signal } = controller
    async function restoreSession() {
      try {
        if (await hasDirectorSession(signal) && !signal.aborted) await openWorkspace(signal)
        if (!signal.aborted) setSessionCheck('done')
      } catch {
        if (!signal.aborted) setSessionCheck('failed')
      }
    }
    restoreSession()
    return () => controller.abort()
  }, [sessionCheck, openWorkspace])

  useEffect(() => {
    if (!semesterId || view !== 'curriculums') return
    const controller = new AbortController()
    const { signal } = controller
    directorData(`semesters/${semesterId}/curricula`, signal)
      .then(rows => {
        if (signal.aborted) return
        if (!Array.isArray(rows)) throw new Error('Invalid curriculum list.')
        setCurriculaError(false)
        setCurriculums(rows)
      })
      .catch(() => {
        if (signal.aborted) return
        setCurriculums(null)
        setCurriculaError(true)
      })
    return () => controller.abort()
  }, [semesterId, view, revision])

  const loadCurriculumDetail = async (curriculumId) => {
    const response = await fetch(`/api/management/curricula/${curriculumId}/`, { credentials: 'include' })
    if (!response.ok) {
      setStatusMessage('Curriculum unavailable. Refresh the semester list.')
      return false
    }
    const data = await response.json()
    setSelectedCurriculum(data)
    return true
  }

  const afterAction = async message => {
    if (task.action !== 'export') {
      const [{years,terms}] = await Promise.all([loadManagementData(), loadP2Data(), loadSignatoryDefaults()])
      if (task.action === 'current') {
        setSemesterId(String(terms.find(t => t.school_year === years.find(y => y.is_current)?.id)?.id || ''))
      }
      if (view === 'curriculum') {
        if (task.action === 'delete') {
          setSelectedCurriculum(null)
          setView('curriculums')
        } else if (!await loadCurriculumDetail(selectedCurriculum.id)) {
          throw new Error('Unable to refresh the saved curriculum.')
        }
      }
      setRevision(n => n+1)
    }
    setTask(null)
    setSelected([])
    setStatusMessage(message,true)
  }

  const getCsrfToken = () => {
    const csrfCookie = document.cookie
      .split('; ')
      .find((item) => item.startsWith('csrftoken='))
    return csrfCookie ? decodeURIComponent(csrfCookie.split('=')[1]) : ''
  }

  const submitLogin = async (event) => {
    event.preventDefault()
    if (signingIn) return
    setSigningIn(true)
    setShowPassword(false)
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
      setPassword('')
      setSessionCheck('done')
      await openWorkspace()
    } catch (error) {
      setStatusMessage(error instanceof TypeError ? 'Unable to connect. Check your connection and try again.' : error.message)
    } finally {
      setSigningIn(false)
    }
  }

  const submitLogout = async () => {
    if (logoutState === 'pending' || !discard()) return
    setLogoutState('pending')
    try {
      await logoutDirector(getCsrfToken)
    } catch {
      setLogoutState('failed')
      return
    }
    setLogoutState('idle')
    setCurriculaError(false)
    setSelectedCurriculum(null)
    dirty.current = false
    setTask(null)
    setSelected([])
    yearRefresh.current++
    setSemesterId('')
    setOpeningId(null)
    setCurriculums(null)
    setView('public')
    setSignatoryDefaults({})
    setUsername('')
    setPassword('')
    setStatusMessage('')
  }

  const edit = (kind,row) => {
    setStatusMessage('')
    setEditor(recordFields(kind,row,classTypes))
  }
  async function recordSaved(saved) {
    const {path,row} = editor
    setEditor(null)
    setSelected([])
    const message = path === 'school-years/' ? 'School year added.' :
      (nameOf(saved) || 'School information') + (row ? ' updated.' : ' added.')
    setStatusMessage(message,true)
    if (view !== 'settings') {
      requestAnimationFrame(() => shell.current?.querySelector('.director-layout > section .status-message')?.scrollIntoView({block:'nearest'}))
    }
    try {
      if (path === 'school-years/') await loadManagementData()
      else if (path === 'settings/') {setSettings(saved);setSchoolInfo(saved);setSchoolInfoFailed(false);setSchoolAttempt(n => n+1)}
      else await loadP2Data()
    } catch { setStatusMessage('Saved. Reload to see the latest records.') }
  }

  return (
    <main ref={shell} className={managing || loadingWorkspace ? 'app-shell director-shell' : 'app-shell'}
      onFocusCapture={showIntro ? () => setShowIntro(false) : undefined}>
      {showIntro && (
        <div className="spa-intro" aria-hidden="true" onPointerDown={() => setShowIntro(false)}
          onAnimationEnd={event => {
            if (event.target === event.currentTarget) setShowIntro(false)
          }}>
          <svg viewBox="0 0 80 80" fill="none" aria-hidden="true">
            <rect x="1" y="1" width="78" height="78" rx="21" fill="#fff" fillOpacity=".1" stroke="#ffffff38" />
            <g stroke="white" strokeWidth="3.5" strokeLinecap="round">
              <rect x="18" y="21" width="44" height="41" rx="7" />
              <path d="M18 34h44M29 16v11M51 16v11" />
            </g>
            <rect x="27" y="42" width="10" height="10" rx="2.5" fill="#ffffff66" />
            <rect className="intro-date" x="43" y="42" width="10" height="10" rx="2.5" fill="#ffcf56" />
          </svg>
          <strong>SPA Scheduling System</strong>
          <span>{['CTU', schoolInfo.campus_name].filter(Boolean).join(' ')}</span>
        </div>
      )}
      <header className="app-header">
        <div className="app-header-inner">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round">
              <rect x="3" y="5" width="18" height="16" rx="3" />
              <path d="M3 10h18M8 3v4M16 3v4" />
            </svg>
          </span>
          <div className="brand-text">
            <strong>SPA Scheduling System</strong>
            <span>{['CTU', schoolInfo.campus_name].filter(Boolean).join(' ')} · Class and teacher schedules</span>
            {schoolInfoFailed && <button type="button" className="campus-retry"
              onClick={() => {setSchoolInfoFailed(false); setSchoolAttempt(n => n+1)}}>
              Campus unavailable · Retry
            </button>}
          </div>
          {loadingWorkspace || sessionCheck === 'checking' ? (
            <span className="workspace-account-placeholder" aria-hidden="true" />
          ) : managing ? (
            <button type="button" className="login-action" disabled={logoutState === 'pending'} onClick={submitLogout}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
              </svg>
              {logoutState === 'pending' ? 'Logging out…' : logoutState === 'failed' ? 'Retry log out' : 'Log out'}
            </button>
          ) : view === 'login' ? (
            <button type="button" className="login-action" disabled={signingIn} onClick={() => {
              setUsername('')
              setPassword('')
              setShowPassword(false)
              setStatusMessage('')
              setView('public')
            }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M20 12H4m7-7-7 7 7 7" />
              </svg>
              Schedules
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
        {managing && logoutState === 'failed' && <div className="logout-warning" role="alert">
          Could not confirm log out. Check your connection and retry before leaving this device.
        </div>}
      </header>

      {view === 'public' && sessionCheck === 'failed' && (
        <div className="public-message is-error">
          <span role="alert">Could not restore your session. Check your connection and try again.</span>
          <button type="button" className="public-retry" onClick={() => setSessionCheck('checking')}>Retry session</button>
        </div>
      )}
      {view === 'public' && !loadingWorkspace && <PublishedSchedules />}

      {loadingWorkspace && <WorkspaceSkeleton />}

      {view === 'login' && !loadingWorkspace && (
        <section className="login-shell">
          <svg className="login-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
          </svg>
          <h1>Campus Director</h1>
          <p>Log in to manage schedules and school records.</p>
          <form onSubmit={submitLogin} aria-busy={signingIn}>
            <label>Username<input required readOnly={signingIn} name="username" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" autoCapitalize="none" spellCheck="false" /></label>
            <label>Password<input required readOnly={signingIn} name="password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" autoCapitalize="none" spellCheck="false" /></label>
            <label className="password-toggle">
              <input type="checkbox" checked={showPassword} disabled={signingIn} onChange={event => setShowPassword(event.target.checked)} />
              Show password
            </label>
            {statusMessage && <p role="alert" className="status-message">{statusMessage}</p>}
            <button type="submit" disabled={signingIn}>{signingIn ? 'Logging in…' : 'Log in'}</button>
          </form>
        </section>
      )}

      {managing && (
        <div className="director-layout">
          {editor && <RecordEditor {...editor} close={() => setEditor(null)} onSaved={recordSaved}/>}
          {task && <ManagementActions task={task} close={() => setTask(null)} onSaved={afterAction}
            years={schoolYears} teachers={managementTeachers} shifts={classTypes} refresh={loadManagementData}
            {...{semesters,programs,rooms,semesterId,openTerm}}/>}
          <DirectorNav view={view} navigate={navigate} />

          {view === 'director' && <YearsDirectory {...{schoolYears,semesters,teachers:managementTeachers,rooms,subjects,
            navigate,feedback,edit,showAction,openTerm}}/>}

          {(view === 'teachers' || view === 'rooms') && <ResourceDirectory key={view} kind={view}
            rows={view === 'teachers' ? managementTeachers : rooms}
            {...{subjects,setSubjects,setTeachers:setManagementTeachers,dirtyRef:dirty,savingRef:saving,notify:setStatusMessage}}
            {...{navigate,feedback,edit,check,showAction,selected,setSelected}}/>}

          {view === 'subjects' && (
            <SubjectCatalog {...{subjects, setSubjects, navigate, selected, setSelected, check, showAction,
              feedback, getCsrfToken, dirtyRef:dirty, notify: setStatusMessage}}/>
          )}

          {view === 'curriculums' && <CurriculumList {...{schoolYears, semesters, semesterId,
            termYear, curriculums, curriculaError, programs, classTypes, selected, setSelected, check, showAction,
            openTerm, openingId, navigate, feedback, notify:setStatusMessage}}
            onOpen={(id, step = null) => {
              setEntryStep(step)
              setSelected([])
              setStatusMessage('')
              if (id) setOpeningId(id)
              else {
                setSelectedCurriculum(null)
                setView('curriculum')
              }
            }}/>}

          {view === 'curriculum' && <CurriculumWorkspace {...{entryStep, programs, subjects, setSubjects,
            classTypes, rooms, setRooms, teachers:managementTeachers, semesterId, termYear, locked, signatoryDefaults,
            term:semesters.find(t => String(t.id) === String(semesterId)), loadSignatoryDefaults,
            section:selectedCurriculum, onSaved:sectionSaved, getCsrfToken, dirtyRef:dirty, savingRef:saving,
            feedback, notify:setStatusMessage, showAction, exit:() => navigate('curriculums')}}/>}

          {view === 'settings' && <CampusConfiguration {...{schoolYears,termYear,semesters,programs,classTypes,settings,
            setSignatoryDefaults,showAction,openTerm,navigate,feedback,edit,refreshTerms:loadManagementData,notify:setStatusMessage}}
            refreshPrograms={() => directorData('programs').then(setPrograms)}
            refreshSubjects={() => directorData('subjects').then(setSubjects)}/>}
        </div>
      )}
    </main>
  )
}

export default App

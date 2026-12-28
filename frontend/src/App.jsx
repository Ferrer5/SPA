import { useCallback, useEffect, useRef, useState } from 'react'
import './App.css'
import ManagementActions, { ActionMenu, BulkBar } from './ManagementActions'
import { nameOf, readOnly } from './actionClient'
import PublishedSchedules from './PublishedSchedules'
import MeetingEditor from './MeetingEditor'
import ImportPreview from './ImportPreview'
import CampusConfiguration from './CampusConfiguration'
import { classTypeError, directorData, hasDirectorSession, readImportResponse } from './managementResponses'
import { DirectorNav, DirectorLoading, WorkspaceSkeleton, EmptyRecords, Overview, RecordList, RecordForm, EditorRegion } from './DirectorWorkspace'

function remainingHours(hours) {
  const minutes = Math.round(hours * 60)
  if (minutes % 60 === 0) return String(hours)
  return Math.floor(minutes / 60) + 'h ' + minutes % 60 + 'm'
}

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
  const [view, setView] = useState('public')
  const managing = view !== 'public' && view !== 'login'
  const [loadingWorkspace, setLoadingWorkspace] = useState(false)
  const [openingId, setOpeningId] = useState(null)
  const [importProgress, setImportProgress] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [signingIn, setSigningIn] = useState(false)
  const [semesterId, setSemesterId] = useState('')
  const [managementTeachers, setManagementTeachers] = useState([])
  const [schoolYears, setSchoolYears] = useState([])
  const [semesters, setSemesters] = useState([])
  const [schoolYearName, setSchoolYearName] = useState('')
  const [status, setStatus] = useState({ message: '', success: false })
  const statusMessage = status.message
  const setStatusMessage = (message, success = false) => setStatus({ message, success })
  const feedback = statusMessage && (
    <p role="status" className={status.success ? 'status-message success' : 'status-message'}>{statusMessage}</p>
  )
  const [rooms, setRooms] = useState([])
  const [subjects, setSubjects] = useState([])
  const [classTypes, setClassTypes] = useState([])
  const [signatoryDefaults, setSignatoryDefaults] = useState({})
  const [signatories, setSignatories] = useState([])
  const [settings, setSettings] = useState({ campus_name: '', school_address: '' })
  const [schoolInfo, setSchoolInfo] = useState({ campus_name: 'Ginatilan' })
  const [programs, setPrograms] = useState([])
  const [editingClassTypeId, setEditingClassTypeId] = useState(null)
  const [programChoice, setProgramChoice] = useState('')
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
  const [curriculums, setCurriculums] = useState(null)
  const [selectedCurriculum, setSelectedCurriculum] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/public/school-info/', { signal: controller.signal }).then(r => r.ok ? r.json() : null).then(data => { if (data) setSchoolInfo(data) }).catch(() => {})
    return () => controller.abort()
  }, [])
  const [subjectSearch, setSubjectSearch] = useState('')
  const [curriculumForm, setCurriculumForm] = useState({
    name: '',
    program: '',
    major: '',
    student_count: 0,
    assignment: '',
    class_type: '',
    adviser: '',
  })
  const [selectedSubjectId, setSelectedSubjectId] = useState(null)
  const selectedSubject = selectedCurriculum?.curriculum_subjects?.find(item => item.id === selectedSubjectId)

  const [task,setTask] = useState(null)
  const [selected,setSelected] = useState([])
  const [savedSettings,setSavedSettings] = useState({})
  const [revision,setRevision] = useState(0)
  const dirty = useRef(false)
  const termYear = schoolYears.find(y => y.id === semesters.find(t => String(t.id) === String(semesterId))?.school_year)
  const locked = readOnly(termYear)
  const showAction = (kind, action, rows) => {setStatusMessage('');setTask({kind,action,rows})}
  const check = row => <input type="checkbox" aria-label={'Select ' + nameOf(row)}
    checked={selected.includes(row.id)} onChange={e => setSelected(e.target.checked ?
      [...selected,row.id] : selected.filter(id => id !== row.id))}/>
  const bulk = (kind,rows) => <BulkBar {...{kind,rows,selected,setSelected,locked,show:showAction}}/>
  const menu = (kind,row) => <ActionMenu {...{kind,row,year:termYear,show:showAction}}/>
  const discard = () => !dirty.current || window.confirm('Leave with unsaved changes?')
  useEffect(() => {
    function warn(event) {
      if (dirty.current) { event.preventDefault(); event.returnValue = '' }
    }
    window.addEventListener('beforeunload',warn)
    return () => window.removeEventListener('beforeunload',warn)
  },[])
  const navigate = next => {
    if (!discard()) return false
    if (dirty.current) {
      setSchoolYearName('')
      setEditingTeacherId(null)
      setEditingSubjectId(null)
      setEditingRoomId(null)
      setEditingClassTypeId(null)
      setEditingSignatoryId(null)
      setTeacherForm({first_name:'',middle_initial:'',last_name:''})
      setSubjectForm({code:'',title:'',lec_units:0,lab_units:0})
      setRoomForm({name:''})
      setCurriculumForm({name:'',program:'',major:'',student_count:0,assignment:'',class_type:'',adviser:''})
      setSignatoryForm({role:'',full_name:'',position:''})
      setClassTypeForm({name:'',starts_at:'07:00',ends_at:'19:00'})
      setSettings(savedSettings)
      setImportFile(null)
      setImportPreview(null)
      setImportWorksheets([])
      setImportHeaders([])
    }
    dirty.current = false
    setSelected([])
    setTask(null)
    setStatusMessage('')
    setSelectedSubjectId(null)
    setOpeningId(null)
    if (next === 'curriculums') setCurriculums(null)
    setView(next)
    return true
  }
  const openTerm = id => {
    if (navigate('curriculums')) {
      setSemesterId(String(id))
      setRevision(n => n+1)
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
          setProgramChoice(data.program ?? '')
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
    const [years, terms] = await Promise.all([
      directorData('school-years', signal),
      directorData('semesters', signal),
    ])
    setSchoolYears(years)
    setSemesters(terms)
    const current = years.find(y => y.is_current)
    setSemesterId(previous => terms.some(t => String(t.id) === String(previous)) ? previous :
      String(terms.find(t => t.school_year === current?.id)?.id || ''))
    return {years, terms}
  }, [])

  const loadSignatoryDefaults = useCallback(async (signal) => {
    setSignatoryDefaults(await directorData('signatory-defaults', signal))
  }, [])

  const loadP2Data = useCallback(async (signal) => {
    const paths = [
      ['teachers', setManagementTeachers],
      ['rooms', setRooms],
      ['subjects', setSubjects],
      ['class-types', setClassTypes],
      ['signatories', setSignatories],
      ['settings', setSettings],
      ['programs', setPrograms],
    ]
    const records = await Promise.all(paths.map(([path]) => directorData(path, signal)))
    setSavedSettings(records[paths.findIndex(([path]) => path === 'settings')])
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
    let active = true
    fetch(`/api/management/semesters/${semesterId}/curricula/`, { credentials: 'include' })
      .then(response => {
        if (!response.ok) throw new Error('Could not load this semester.')
        return response.json()
      })
      .then(rows => { if (active) setCurriculums(rows) })
      .catch(error => {
        if (active) {
          setCurriculums([])
          setStatusMessage(error.message)
        }
      })
    return () => { active = false }
  }, [semesterId, view, revision])

  const loadCurriculumDetail = async (curriculumId) => {
    const response = await fetch(`/api/management/curricula/${curriculumId}/`, { credentials: 'include' })
    if (!response.ok) {
      setStatusMessage('Curriculum unavailable. Refresh the semester list.')
      return false
    }
    const data = await response.json()
    setSelectedCurriculum(data)
    setProgramChoice(data.program ?? '')
    return true
  }

  const afterAction = async message => {
    if (task.action !== 'export') {
      const [{years,terms}] = await Promise.all([loadManagementData(), loadP2Data(), loadSignatoryDefaults()])
      if (task.action === 'current') {
        setSemesterId(String(terms.find(t => t.school_year === years.find(y => y.is_current)?.id)?.id || ''))
      }
      if (view === 'curriculum') {
        setSelectedSubjectId(null)
        if (task.action === 'delete') {
          setSelectedCurriculum(null)
          setView('curriculums')
        } else await loadCurriculumDetail(selectedCurriculum.id)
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
    if (!discard()) return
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
    setSelectedCurriculum(null)
    setSelectedSubjectId(null)
    dirty.current = false
    setTask(null)
    setSelected([])
    setSemesterId('')
    setOpeningId(null)
    setCurriculums(null)
    setView('public')
    setSignatoryDefaults({})
    setCurriculumForm({ name: '', program: '', major: '', student_count: 0, assignment: '', class_type: '', adviser: '' })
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
    dirty.current = false
    setSchoolYearName('')
    setStatusMessage('School year added.', true)
    await loadManagementData()
  }

  const createCurriculum = async (event) => {
    event.preventDefault()
    if (!semesterId) return
    await fetch('/api/csrf/', { credentials: 'include' })
    const response = await fetch(`/api/management/semesters/${semesterId}/curricula/`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
      body: JSON.stringify({
        ...signatoryDefaults,
        ...curriculumForm,
        program: curriculumForm.program || null,
        student_count: Number(curriculumForm.student_count),
      }),
    })
    const body = await response.json()
    if (!response.ok) {
      const field = Object.keys(body).find(key => /^(maker|checker|approver)_(full_name|position)$/.test(key))
      if (field) {
        event.target.elements.namedItem(field)?.focus()
        setStatusMessage(field.replaceAll('_', ' ') + ' - ' + body[field][0])
      } else {
        setStatusMessage(body.detail || body.name?.[0] || 'Curriculum could not be created.')
      }
    } else {
      dirty.current = false
      setCurriculumForm({ name: '', program: '', major: '', student_count: 0, assignment: '', class_type: '', adviser: '' })
      await loadSignatoryDefaults()
      setSelectedSubjectId(null)
      setSelectedCurriculum(body)
      setProgramChoice(body.program ?? '')
      setView('curriculum')
      await loadManagementData()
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

  const removeCurriculumSubject = async (item) => {
    if (!window.confirm(`Remove ${item.subject_code} and all its meetings from this curriculum?`)) return
    await fetch('/api/csrf/', { credentials: 'include' })
    const remove = (confirmation) => fetch(`/api/management/curriculum-subjects/${item.id}/`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
      body: JSON.stringify({ confirmation }),
    })
    let response = await remove()
    if (!response.ok) {
      const body = await response.json()
      const affected = body.removals?.[0]
      if (response.status !== 409 || !body.confirmation || !affected) {
        setStatusMessage(body.detail || 'Subject could not be removed.')
        return
      }
      const warning = body.published ? 'This change affects a published schedule. ' : ''
      if (!window.confirm(`${warning}Confirm removal of ${affected.code} (${affected.title})?\n` +
        `Meetings to delete: ${affected.meeting_count}\nAssigned teachers to unlink: ${affected.teacher_count}`)) return
      response = await remove(body.confirmation)
      if (!response.ok) {
        const error = await response.json()
        setStatusMessage(error.detail || 'Subject could not be removed.')
        return
      }
    }
    if (selectedSubjectId === item.id) setSelectedSubjectId(null)
    setStatusMessage('')
    await loadCurriculumDetail(selectedCurriculum.id)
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
      dirty.current = false
      setEditingTeacherId(null)
      await loadP2Data()
    }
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
      dirty.current = false
      setEditingRoomId(null)
      await loadP2Data()
    }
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
      dirty.current = false
      setEditingSubjectId(null)
      await loadP2Data()
    }
  }

  const submitClassType = async (event) => {
    event.preventDefault()
    setStatusMessage('')
    await fetch('/api/csrf/', { credentials: 'include' })
    const response = await fetch('/api/management/class-types/' + (editingClassTypeId ? editingClassTypeId + '/' : ''), {
      method: editingClassTypeId ? 'PATCH' : 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
      body: JSON.stringify(classTypeForm),
    })
    if (!response.ok) {
      const body = await response.json().catch(() => null)
      setStatusMessage(classTypeError(body))
      return
    }
    setClassTypeForm({ name: '', starts_at: '07:00', ends_at: '19:00' })
    setEditingClassTypeId(null)
    dirty.current=false
    setStatusMessage('Class type saved.', true)
    await loadP2Data()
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
      dirty.current = false
      setEditingSignatoryId(null)
      await loadP2Data()
    }
  }

  const removeSignatory = async (signatoryId) => {
    if (!window.confirm('Remove this legacy signatory?')) return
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
      body: JSON.stringify(Object.fromEntries(['campus_name','school_address'].map(key => [key, settings[key]]))),
    })
    if (response.ok) { const saved = await response.json(); setSettings(saved); setSavedSettings(saved); setSchoolInfo(saved); dirty.current = false }
    setStatusMessage(response.ok ? 'School settings saved.' : 'School settings could not be saved.', response.ok)
  }

  const runImportStep = async (label, action) => {
    if (importProgress) return
    setStatusMessage('')
    setImportProgress(label)
    try {
      await action()
    } catch (error) {
      setStatusMessage(error instanceof TypeError ? 'Connection interrupted. Check the subject list before retrying.' : error.message)
    } finally {
      setImportProgress('')
    }
  }

  const previewImport = async () => {
    setImportPreview(null)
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
    const body = await readImportResponse(response)
    if (!response.ok || !Array.isArray(body.rows)) {
      throw new Error(body.detail || body.errors?.[0] || 'Could not preview the subject rows.')
    }
    setImportPreview(body)
  }

  const analyzeImport = async (file, worksheet = '') => {
    setImportPreview(null)
    setImportHeaders([])
    setStatusMessage('')
    if (!worksheet) {
      setImportWorksheet('')
      setImportWorksheets([])
    }
    if (!file) return
    await runImportStep('Reading subject columns…', () => readColumns(file, worksheet))
  }

  const readColumns = async (file, worksheet) => {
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
    const body = await readImportResponse(response)
    setImportWorksheets(body.worksheets || [])
    setImportWorksheet(worksheet || body.worksheets?.[0] || '')
    if (!response.ok || !body.headers?.length) {
      throw new Error(body.detail || 'Could not read the file. Check its format and try again.')
    }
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
    setImportPreview(null)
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
    const body = await readImportResponse(response)
    if (!response.ok || !body.confirmed) {
      throw new Error(body.detail || body.errors?.[0] || 'Import blocked. Preview the file again.')
    }
    dirty.current=false
    setStatusMessage(`Imported ${body.imported_count} ${body.imported_count === 1 ? 'subject' : 'subjects'}.`, true)
    await loadP2Data()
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
          </div>
          {loadingWorkspace || sessionCheck === 'checking' ? (
            <span className="workspace-account-placeholder" aria-hidden="true" />
          ) : managing ? (
            <button type="button" className="login-action" onClick={submitLogout}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
              </svg>
              Log out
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
        <div className="director-layout" onChangeCapture={e => {
          if (!task && e.target.closest('.p2-form, .school-year-form, .meeting-fields')) dirty.current = true
        }}>
          {task && <ManagementActions task={task} close={() => setTask(null)} onSaved={afterAction}
            years={schoolYears} teachers={managementTeachers} shifts={classTypes} refresh={loadManagementData}
            {...{semesters,programs,rooms,semesterId,openTerm}}/>}
          <DirectorNav view={view} navigate={navigate} />

          {view === 'director' && (
            <section className="director-main">
              <nav className="breadcrumbs" aria-label="Breadcrumb">Director / School Year</nav>
              <h1 tabIndex={-1}>School Years</h1>
              <Overview teachers={managementTeachers} rooms={rooms} subjects={subjects} navigate={navigate} />
              <h2>Add a school year</h2>
              <p>New school years start with two semesters. Use Actions to manage terms or copy a year.</p>
              <RecordForm className="school-year-form" onSubmit={createSchoolYear}>
                <label>School year<input value={schoolYearName} onChange={(event) => setSchoolYearName(event.target.value)} placeholder="2026-2027" /></label>
                <button type="submit">New</button>
              </RecordForm>
              {feedback}
              <div className="list-heading"><h2>School years on file</h2>
                <button type="button" onClick={() => showAction('history','history',[])}>Activity &amp; recycle bin</button>
              </div>
              <div className="folder-list">
                {!schoolYears.length && <EmptyRecords illustrated>Add your first school year to start a curriculum.</EmptyRecords>}
                {[...schoolYears].sort((a,b) => Number(a.archived)-Number(b.archived)).map(year => (
                  <article key={year.id}>
                    <div className="year-title"><strong>{year.name}</strong>
                      {year.is_current && <span>Current</span>}{year.archived && <span>Archived</span>}{year.locked && <span>Locked</span>}
                      <small>{year.semester_count} academic terms · {year.curriculum_count} curriculums</small>
                    </div>
                    <button type="button" className="year-open" onClick={() => {
                      const first = semesters.find(t => t.school_year === year.id)
                      if (first) openTerm(first.id)
                      else showAction('years','terms',[year])
                    }}>Open</button>
                    {menu('years',year)}
                  </article>
                ))}
              </div>
            </section>
          )}

          {view === 'teachers' && (
            <section className="director-main">
              <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => navigate('director')}>Director</button> / Teachers</nav>
              <h1 tabIndex={-1}>Teachers</h1>
              <RecordForm className="p2-form" onSubmit={submitTeacher}>
                <label>First name<input placeholder="First name" value={teacherForm.first_name} onChange={(event) => setTeacherForm({...teacherForm, first_name: event.target.value})} /></label>
                <label>Middle initial<input placeholder="Middle initial" value={teacherForm.middle_initial} onChange={(event) => setTeacherForm({...teacherForm, middle_initial: event.target.value})} /></label>
                <label>Last name<input placeholder="Last name" value={teacherForm.last_name} onChange={(event) => setTeacherForm({...teacherForm, last_name: event.target.value})} /></label>
                <button type="submit">{editingTeacherId ? 'Save' : 'Add'}</button>
                {editingTeacherId && <button type="button" onClick={() => {dirty.current=false; setEditingTeacherId(null);setTeacherForm({ first_name:'', middle_initial:'', last_name:'' });setStatusMessage('')}}>Cancel</button>}
              </RecordForm>
              {feedback}
              {bulk('teachers',managementTeachers)}
              <RecordList rows={managementTeachers} name={row => [row.first_name, row.middle_initial, row.last_name].filter(Boolean).join(' ')} empty="No teachers yet. Add a teacher above.">
                {(teacher) => (
                  <article key={teacher.id}>
                    {check(teacher)}
                    <span>{teacher.first_name} {teacher.middle_initial} {teacher.last_name}</span>
                    {teacher.is_active ? (
                      <>
                        <button type="button" onClick={() => { setEditingTeacherId(teacher.id); setTeacherForm({ first_name: teacher.first_name, middle_initial: teacher.middle_initial, last_name: teacher.last_name }) }}>Edit</button>
                      </>
                    ) : <span>Inactive</span>}
                    {menu('teachers',teacher)}
                  </article>
                )}
              </RecordList>
            </section>
          )}

          {view === 'subjects' && (
            <section className="director-main">
              <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => navigate('director')}>Director</button> / All Subjects</nav>
              <h1 tabIndex={-1}>All Subjects</h1>
              <RecordForm className="p2-form" onSubmit={submitSubject}>
                <label>Code<input placeholder="Code" value={subjectForm.code} onChange={(event) => setSubjectForm({...subjectForm, code: event.target.value})} /></label>
                <label>Title<input placeholder="Title" value={subjectForm.title} onChange={(event) => setSubjectForm({...subjectForm, title: event.target.value})} /></label>
                <label>LEC units<input type="number" min="0" placeholder="LEC units" value={subjectForm.lec_units} onChange={(event) => setSubjectForm({...subjectForm, lec_units: Number(event.target.value)})} /></label>
                <label>LAB units<input type="number" min="0" placeholder="LAB units" value={subjectForm.lab_units} onChange={(event) => setSubjectForm({...subjectForm, lab_units: Number(event.target.value)})} /></label>
                <button type="submit">{editingSubjectId ? 'Save' : 'Add'}</button>
                {editingSubjectId && <button type="button" onClick={() => {dirty.current=false; setEditingSubjectId(null);setSubjectForm({ code:'', title:'', lec_units:0, lab_units:0 });setStatusMessage('')}}>Cancel</button>}
              </RecordForm>
              {feedback}
              {bulk('subjects',subjects)}
              <RecordList rows={subjects} name={row => row.code + ' ' + row.title} empty="Add a subject above or use Subject Import.">
                {(subject) => (
                  <article key={subject.id}>
                    {check(subject)}
                    <span>{subject.code} - {subject.title} ({subject.total_units} units, {remainingHours(subject.hours_per_week)} hours)</span>
                    {subject.is_active ? (
                      <>
                        <button type="button" onClick={() => { setEditingSubjectId(subject.id); setSubjectForm({ code: subject.code, title: subject.title, lec_units: subject.lec_units, lab_units: subject.lab_units }) }}>Edit</button>
                      </>
                    ) : <span>Inactive</span>}
                    {menu('subjects',subject)}
                  </article>
                )}
              </RecordList>
            </section>
          )}

          {view === 'curriculums' && (
            <section className="director-main">
              <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => navigate('director')}>Director</button> / Curriculums</nav>
              <h1 tabIndex={-1}>Curriculums</h1>
              <div className="curriculum-browser">
                <label className="term-picker">School year and academic term
                  <select required value={semesterId} onChange={(event) => {
                    setSelected([])
                    setCurriculums(null)
                    setOpeningId(null)
                    setSemesterId(event.target.value)
                    setStatusMessage('')
                    setSelectedSubjectId(null)
                  }}>
                    <option value="">Select an academic term</option>
                    {semesters.map(term => (
                      <option key={term.id} value={term.id}>
                        {schoolYears.find(year => year.id === term.school_year)?.name} - {term.label || (term.term === '1' ? '1st Semester' : term.term === '2' ? '2nd Semester' : 'Term ' + term.term)}
                      </option>
                    ))}
                  </select>
                </label>
                {!semesters.length && <EmptyRecords>Add a school year before creating a curriculum.</EmptyRecords>}
                {semesterId && !curriculums && <DirectorLoading>Loading curriculums…</DirectorLoading>}
                {locked && <p>This year is read-only. Use School Year actions to restore or unlock it.</p>}
                {semesterId && bulk('curricula',curriculums)}
                {openingId && <DirectorLoading>Opening curriculum…</DirectorLoading>}
                {semesterId && curriculums && !openingId && (
                  <div className="folder-list">
                    {!curriculums.length && !statusMessage && <EmptyRecords>No curriculums in this semester yet.</EmptyRecords>}
                    {curriculums.map(curriculum => (
                      <article key={curriculum.id}>
                        {check(curriculum)}
                        <button type="button" onClick={() => {
                          setSelectedSubjectId(null)
                          setStatusMessage('')
                          if (!discard()) return
                          if (dirty.current) setCurriculumForm({name:'',program:'',major:'',student_count:0,assignment:'',class_type:'',adviser:''})
                          dirty.current = false
                          setSelected([])
                          setOpeningId(curriculum.id)
                        }}>{curriculum.name}</button>
                        <span className="record-status" data-status={curriculum.status}>{curriculum.status}</span>
                        {menu('curricula',curriculum)}
                      </article>
                    ))}
                  </div>
                )}
              </div>
              {feedback}
              {!locked && <>
              <h2>Create a curriculum</h2>
              <RecordForm className="p2-form curriculum-form" onSubmit={createCurriculum}>
                <label>Curriculum name<input placeholder="Curriculum name" value={curriculumForm.name} onChange={(event) => setCurriculumForm({...curriculumForm, name: event.target.value})} /></label>
                <label>Program<select aria-label="Program" value={curriculumForm.program} onChange={event => setCurriculumForm({...curriculumForm, program: event.target.value})}><option value="">Unassigned</option>{programs.map(p => <option key={p.id} value={p.id}>{p.program_code} — {p.program_title}</option>)}</select></label>
                <label>Major<input placeholder="Major" value={curriculumForm.major} onChange={(event) => setCurriculumForm({...curriculumForm, major: event.target.value})} /></label>
                <label>Students<input type="number" min="0" placeholder="Students" value={curriculumForm.student_count} onChange={(event) => setCurriculumForm({...curriculumForm, student_count: event.target.value})} /></label>
                <label>Assignment<input placeholder="Assignment" value={curriculumForm.assignment} onChange={(event) => setCurriculumForm({...curriculumForm, assignment: event.target.value})} /></label>
                <label>Class type<select aria-label="class type" value={curriculumForm.class_type} onChange={(event) => setCurriculumForm({...curriculumForm, class_type: event.target.value})}>
                  <option value="">Class type</option>
                  {classTypes.map((classType) => <option key={classType.id} value={classType.id}>{classType.name}</option>)}
                </select></label>
                <label>Adviser<select aria-label="adviser" value={curriculumForm.adviser} onChange={(event) => setCurriculumForm({...curriculumForm, adviser: event.target.value})}>
                  <option value="">Adviser</option>
                  {managementTeachers.filter((teacher) => teacher.is_active).map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.first_name} {teacher.last_name}</option>)}
                </select></label>
                {[
                  ['maker', 'Prepared by'],
                  ['checker', 'Certified True & Correct'],
                  ['approver', 'Approved'],
                ].map(([role, label]) => (
                  <fieldset className="schedule-signatory" key={role}>
                    <legend>{label}</legend>
                    {['full_name', 'position'].map((field) => {
                      const key = role + '_' + field
                      return (
                        <label key={key}>
                          {field === 'full_name' ? 'Full name' : 'Position'}
                          <input required maxLength={200} pattern=".*\p{L}.*" title="Enter a value containing at least one letter." name={key}
                            value={curriculumForm[key] ?? signatoryDefaults[key] ?? ''}
                            onChange={(event) => setCurriculumForm({ ...curriculumForm, [key]: event.target.value })} />
                        </label>
                      )
                    })}
                  </fieldset>
                ))}
                <button type="submit" disabled={!semesterId || Boolean(openingId)}>New Curriculum</button>
              </RecordForm></>}
            </section>
          )}

          {view === 'curriculum' && selectedCurriculum && (
            <section className="director-main">
              <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => navigate('curriculums')}>Back to curriculums</button> / {selectedCurriculum.name}</nav>
              <h1 tabIndex={-1}>{selectedCurriculum.name}</h1>
              <p><span className="record-status" data-status={selectedCurriculum.status}>{selectedCurriculum.status}</span> {selectedCurriculum.student_count} students · {selectedCurriculum.major || 'No major'}</p>
              {!locked && selectedCurriculum.status === 'Draft' && <RecordForm className="p2-form" onSubmit={async event => {
                event.preventDefault()
                try {
                  await fetch('/api/csrf/', {credentials:'include'})
                  const response = await fetch('/api/management/curricula/' + selectedCurriculum.id + '/', {method:'PATCH',credentials:'include',headers:{'Content-Type':'application/json','X-CSRFToken':getCsrfToken()},body:JSON.stringify({program:programChoice || null})})
                  if (!response.ok) throw new Error('Program could not be saved.')
                  const saved = await response.json();setSelectedCurriculum(saved);setProgramChoice(saved.program ?? '');dirty.current=false;setStatusMessage('Program saved.',true)
                } catch (error) {setStatusMessage(error.message)}
              }}>
                <label>Program<select aria-label="Program" value={programChoice} onChange={e=>setProgramChoice(e.target.value)}><option value="">Unassigned</option>{programs.map(p=><option key={p.id} value={p.id}>{p.program_code} — {p.program_title}</option>)}</select></label>
                <button type="submit" disabled={String(programChoice) === String(selectedCurriculum.program ?? '')}>Save program</button>
              </RecordForm>}
              <p><strong>{selectedCurriculum.total_units}</strong> units | <strong>{remainingHours(selectedCurriculum.hours_per_week)}</strong> hours/week | <strong>{selectedCurriculum.preparations}</strong> {selectedCurriculum.preparations === 1 ? 'preparation' : 'preparations'}</p>
              <div className="curriculum-actions">
                {menu('curricula',selectedCurriculum)}
                {!locked && selectedCurriculum.status === 'Draft' &&
                  <button type="button" onClick={() => showAction('curricula','publish',[selectedCurriculum])}>Publish</button>}
                <a href={`/api/management/curricula/${selectedCurriculum.id}/print/?semester=${selectedCurriculum.semester}`} target="_blank" rel="noreferrer">Print / Save PDF</a>
              </div>
              {locked || selectedCurriculum.status === 'Published' ?
                <p>{locked ? 'This school year is read-only.' : 'Unpublish this section from Actions before editing the schedule.'}</p> : <>
              <h2>Subject catalog</h2>
              <input type="search" aria-label="Search subjects" placeholder="Search subjects" value={subjectSearch} onChange={(event) => setSubjectSearch(event.target.value)} />
              <div className="master-list subject-catalog">
                {subjects.filter((subject) => subject.is_active && `${subject.code} ${subject.title}`.toLowerCase().includes(subjectSearch.toLowerCase())).map((subject) => (
                  <article key={subject.id}>
                    <span>{subject.code} - {subject.title} ({subject.total_units} units, {remainingHours(subject.hours_per_week)} hours)</span>
                    <button type="button" onClick={() => addCurriculumSubject(subject.id)}>Select</button>
                  </article>
                ))}
              </div>
              </>}
              <h2>Selected Subjects</h2>
              <div className="master-list selected-subjects">
                {!selectedCurriculum.curriculum_subjects?.length && <EmptyRecords>Select a subject from the catalog to schedule its meetings.</EmptyRecords>}
                {(selectedCurriculum.curriculum_subjects || []).map((item) => (
                  <article key={item.id} className={selectedSubjectId === item.id ? 'selected' : ''}>
                    <span>{item.subject_code} - {item.subject_title}: LEC {remainingHours(item.lec_remaining)}/{remainingHours(item.copied_lec_hours)} remaining, LAB {remainingHours(item.lab_remaining)}/{remainingHours(item.copied_lab_hours)} remaining</span>
                    {!locked && selectedCurriculum.status === 'Draft' && <>
                    <button type="button" onClick={() => removeCurriculumSubject(item)}>Remove</button>
                    <button type="button" onClick={() => {
                      if (selectedSubjectId === item.id || !discard()) return
                      dirty.current=false; setStatusMessage(''); setSelectedSubjectId(item.id)
                    }}>Select the Teacher and Schedule</button></>}
                  </article>
                ))}
              </div>
              {feedback}
              {selectedSubject && !locked && selectedCurriculum.status === 'Draft' && (
                <EditorRegion key={selectedSubject.id}>
                  <MeetingEditor subject={selectedSubject} semester={selectedCurriculum.semester}
                    dayStart={classTypes.find(type => type.id === selectedCurriculum.class_type)?.starts_at.slice(0, 5)}
                    teachers={managementTeachers} rooms={rooms} getCsrfToken={getCsrfToken}
                    onRefresh={() => {dirty.current=false; return loadCurriculumDetail(selectedCurriculum.id)}}
                    onClearStatus={() => setStatusMessage('')} />
                </EditorRegion>
              )}
            </section>
          )}

          {view === 'rooms' && (
            <section className="director-main">
              <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => navigate('director')}>Director</button> / Rooms</nav>
              <h1 tabIndex={-1}>Rooms</h1>
              <RecordForm className="p2-form" onSubmit={submitRoom}>
                <label>Room name<input placeholder="Room name" value={roomForm.name} onChange={(event) => setRoomForm({ name: event.target.value })} /></label>
                <button type="submit">{editingRoomId ? 'Save' : 'Add'}</button>
                {editingRoomId && <button type="button" onClick={() => {dirty.current=false; setEditingRoomId(null);setRoomForm({ name:'' });setStatusMessage('')}}>Cancel</button>}
              </RecordForm>
              {feedback}
              {bulk('rooms',rooms)}
              <RecordList rows={rooms} name={row => row.name} empty="No rooms yet. Add a room above.">
                {(room) => (
                  <article key={room.id}>
                    {check(room)}
                    <span>{room.name}</span>
                    {room.is_active ? (
                      <>
                        <button type="button" onClick={() => { setEditingRoomId(room.id); setRoomForm({ name: room.name }) }}>Edit</button>
                      </>
                    ) : <span>Inactive</span>}
                    {menu('rooms',room)}
                  </article>
                )}
              </RecordList>
            </section>
          )}

          {view === 'import' && (
            <section className="director-main">
              <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => navigate('director')}>Director</button> / Subject Import</nav>
              <h1 tabIndex={-1}>Subjectcodes Import</h1>
              <p>Choose a CSV or XLSX file, check the column mapping and preview the rows before confirming.</p>
              {feedback}
              <a href="/api/management/import/subjectcodes/template/" target="_blank" rel="noreferrer">Download standard XLSX template</a>
              <RecordForm className="p2-form" onSubmit={() => runImportStep('Checking subject rows…', previewImport)}>
                <label>Subject file
                  <span className="subject-picker">
                    <input type="file" disabled={!!importProgress} accept=".xlsx,.csv"
                      aria-describedby="subject-filename"
                      onChange={event => {
                        const file = event.target.files?.[0] || null
                        setImportFile(file)
                        analyzeImport(file)
                      }} />
                    <span className="choose-file" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5" />
                      </svg>
                      Choose File
                    </span>
                    <span id="subject-filename" aria-hidden="true">{importFile?.name || 'No file chosen'}</span>
                  </span>
                </label>
                <button type="submit" disabled={!importFile || !importHeaders.length || !!importProgress}>Preview</button>
                {importFile && <button type="button" disabled={!!importProgress} onClick={e => {
                  e.target.form.querySelector('input[type=file]').value=''
                  setImportFile(null);setImportPreview(null);setImportWorksheets([]);setImportWorksheet('')
                  setImportHeaders([]);setImportMapping({code:'',title:'',lec_units:'',lab_units:''});setStatusMessage('')
                  dirty.current=false
                }}>Reset import</button>}
              </RecordForm>
              {importProgress && <DirectorLoading fields={!importHeaders.length}>{importProgress}</DirectorLoading>}
              {importWorksheets.length > 0 && (
                <label>Worksheet
                  <select disabled={!!importProgress} value={importWorksheet} onChange={(event) => { setImportWorksheet(event.target.value); analyzeImport(importFile, event.target.value) }}>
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
                      <select disabled={!!importProgress} value={importMapping[field] || ''} onChange={(event) => { setImportPreview(null); setImportMapping({...importMapping, [field]: event.target.value}) }}>
                        <option value="">Not mapped</option>
                        {importHeaders.map((header) => <option key={header} value={header}>{header}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              )}
              {importPreview && <ImportPreview preview={importPreview} busy={!!importProgress}
                onConfirm={() => runImportStep('Importing subjects…', confirmImport)} />}
            </section>
          )}

          {view === 'settings' && (
            <section className="director-main">
              <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => navigate('director')}>Director</button> / School Settings</nav>
              <h1 tabIndex={-1}>School Settings</h1>
              {feedback}
              <RecordForm className="p2-form" onSubmit={saveSettings}>
                 {[['campus_name','Campus name'],['school_address','School address']].map(([key,label]) => <label key={key}>{label}<input required={key !== 'campus_name'} value={settings[key] || ''} onChange={e=>setSettings({...settings,[key]:e.target.value})}/></label>)}
                <button type="submit">Save school information</button>
                <button type="button" onClick={() => {setSettings(savedSettings);dirty.current=false;setStatusMessage('')}}>Cancel changes</button>
              </RecordForm>
              <h2>Class types</h2>
              <RecordForm className="p2-form" onSubmit={submitClassType}>
                <label>Class type<select aria-label="Class type" required disabled={Boolean(editingClassTypeId)} value={classTypeForm.name} onChange={event => {const name = event.target.value;setClassTypeForm({name,starts_at:name==='Night'?'16:00':'07:00',ends_at:name==='Night'?'21:00':'19:00'})}}><option value="">Select class type</option>{['Day','Night'].filter(name=>editingClassTypeId || !classTypes.some(t=>t.name===name)).map(name=><option key={name}>{name}</option>)}</select></label>
                <label>Start time<input type="time" value={classTypeForm.starts_at} onChange={(event) => setClassTypeForm({...classTypeForm, starts_at: event.target.value})} /></label>
                <label>End time<input type="time" value={classTypeForm.ends_at} onChange={(event) => setClassTypeForm({...classTypeForm, ends_at: event.target.value})} /></label>
                <button type="submit">{editingClassTypeId ? 'Save class type' : 'Add Class Type'}</button>
                {editingClassTypeId && <button type="button" onClick={()=>{dirty.current=false;setEditingClassTypeId(null);setClassTypeForm({name:'',starts_at:'07:00',ends_at:'19:00'})}}>Cancel</button>}
              </RecordForm>
              <div className="master-list">
                {classTypes.map((classType) => <article key={classType.id}><span>{classType.name}: {classType.starts_at}-{classType.ends_at}</span><button type="button" onClick={()=>{setEditingClassTypeId(classType.id);setClassTypeForm({name:classType.name,starts_at:classType.starts_at.slice(0,5),ends_at:classType.ends_at.slice(0,5)})}}>Edit</button>
                  <button type="button" onClick={() => showAction('class-types','usage',[classType])}>View schedules</button></article>)}
              </div>
              <CampusConfiguration markDirty={value => {dirty.current=value}} showAction={showAction} openTerm={openTerm} key={classTypes.map(t=>t.id+':'+t.starts_at+':'+t.ends_at).join(',')} schoolYears={schoolYears} classTypes={classTypes} onRefresh={async ()=>{await Promise.all([loadManagementData(),directorData('subjects').then(setSubjects),directorData('programs').then(setPrograms)])}} />
              <h2>Legacy signatories</h2>
              <p>Set names and positions on the new curriculum form. These legacy records do not change schedule PDFs.</p>
              <RecordForm className="p2-form" onSubmit={submitSignatory}>
                <label>Role<input placeholder="Role" value={signatoryForm.role} onChange={(event) => setSignatoryForm({...signatoryForm, role: event.target.value})} /></label>
                <label>Full name<input placeholder="Full name (pending approval)" value={signatoryForm.full_name} onChange={(event) => setSignatoryForm({...signatoryForm, full_name: event.target.value})} /></label>
                <label>Position<input placeholder="Position (pending approval)" value={signatoryForm.position} onChange={(event) => setSignatoryForm({...signatoryForm, position: event.target.value})} /></label>
                <button type="submit">{editingSignatoryId ? 'Save Signatory' : 'Add Signatory'}</button>
                {editingSignatoryId && <button type="button" onClick={() => {dirty.current=false; setEditingSignatoryId(null);setSignatoryForm({ role:'', full_name:'', position:'' });setStatusMessage('')}}>Cancel</button>}
              </RecordForm>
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
        </div>
      )}
    </main>
  )
}

export default App

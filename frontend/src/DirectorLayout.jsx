import { useEffect, useRef, useState } from 'react'
import DirectorSidebar from './DirectorSidebar'
import { CloseIcon, MenuIcon } from './icons'
import './Director.css'

function DirectorDrawer({ view, onNavigate }) {
  const dialog = useRef(null)
  const toggle = useRef(null)
  const [open, setOpen] = useState(false)

  function containFocus(event) {
    if (event.key !== 'Tab') return
    const buttons = event.currentTarget.querySelectorAll('button')
    const first = buttons[0]
    const last = buttons[buttons.length - 1]
    if (event.shiftKey ? event.target === first : event.target === last) {
      event.preventDefault()
      const target = event.shiftKey ? last : first
      target.focus()
    }
  }

  function navigate(next) {
    dialog.current.close()
    onNavigate(next)
  }

  return (
    <>
      <button type="button" className="director-menu" ref={toggle} aria-expanded={open}
        aria-controls="director-drawer" aria-haspopup="dialog" onClick={() => {
          dialog.current.showModal()
          setOpen(true)
        }}>
        <MenuIcon /> Menu
      </button>
      <dialog id="director-drawer" ref={dialog} onKeyDown={containFocus} aria-label="Director navigation"
        onClick={event => {
          if (event.target === event.currentTarget) dialog.current.close()
        }}
        onClose={() => {
          setOpen(false)
          toggle.current.focus()
        }}>
        <button type="button" className="director-close" aria-label="Close navigation"
          onClick={() => dialog.current.close()}><CloseIcon /></button>
        <DirectorSidebar view={view} onNavigate={navigate} />
      </dialog>
    </>
  )
}

export default function DirectorLayout({ view, onNavigate, children }) {
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 900px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 900px)')
    const resize = () => setCompact(media.matches)
    resize()
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])

  return (
    <div className="director-layout">
      {compact
        ? <DirectorDrawer view={view} onNavigate={onNavigate} />
        : <DirectorSidebar view={view} onNavigate={onNavigate} />}
      <div className="director-content">
        <section className="director-main">{children}</section>
      </div>
    </div>
  )
}

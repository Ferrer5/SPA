import { useEffect, useRef } from 'react'
import { CloseIcon } from './icons'

export default function ScheduleDialog({ subtitle, trigger, busy, onClose, children }) {
  const dialog = useRef(null)
  const backdrop = useRef(false)

  useEffect(() => {
    const node = dialog.current
    const opener = trigger.current
    node.showModal()
    return () => {
      node.close()
      opener?.focus({ preventScroll: true })
    }
  }, [trigger])

  function outside(event) {
    if (event.target !== event.currentTarget) return false
    const rect = event.currentTarget.getBoundingClientRect()
    return event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom
  }

  return (
    <dialog className="schedule-dialog" ref={dialog} aria-labelledby="schedule-title" aria-describedby="schedule-description"
      onCancel={event => {
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        if (!busy) onClose()
      }}
      onPointerDown={event => { backdrop.current = outside(event) }}
      onClick={event => {
        if (!busy && backdrop.current && outside(event)) onClose()
        backdrop.current = false
      }}>
      <div className="schedule-dialog-header">
        <div>
          <h2 id="schedule-title">Select the Teacher and Schedule</h2>
          <p id="schedule-description">{subtitle}</p>
        </div>
        <button type="button" disabled={busy} onClick={onClose} aria-label="Close schedule"><CloseIcon /></button>
      </div>
      <div className="schedule-dialog-body">{children}</div>
    </dialog>
  )
}

import { useLayoutEffect, useRef } from 'react'

// Use the same focus, Escape and scroll behavior for every subject action.
export default function SubjectDialog({ title, step, variant = '', onCancel, locked, children }) {
  const ref = useRef(null)
  const heading = useRef(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useLayoutEffect(() => {
    const target = ref.current.querySelector('[data-initial-focus]') || heading.current
    target.focus({ preventScroll: true })
  }, [title])
  return <dialog className={'subject-dialog ' + variant} ref={ref}
    aria-labelledby="subject-dialog-title" aria-busy={Boolean(locked)}
    onCancel={e => {
      e.preventDefault()
      if (!locked) onCancel()
    }}>
    <header>
      {step && <span>Import subjects · Step {step} of 2</span>}
      <h2 ref={heading} tabIndex={-1} id="subject-dialog-title">{title}</h2>
    </header>
    {children}
  </dialog>
}

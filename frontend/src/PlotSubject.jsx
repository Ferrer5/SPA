import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { minutes, timeLabel } from './availability'
import { duration } from './curriculumFlow'

// Only the same empty slots that support a click can accept a subject.
// Include the cell padding, but never reach through sticky headers or dialogs.
function slotAt(grid, x, y) {
  const cell = document.elementFromPoint(x,y)?.closest('td')
  return cell && grid.contains(cell) ? cell.querySelector('.week-slot:not(:disabled)') : null
}

function scrollAtEdge(grid, x, y, edge) {
  const {top,bottom,left,right} = grid.getBoundingClientRect()
  if (x < left || x > right || y < top || y > bottom) return null
  const corner = grid.querySelector('thead th').getBoundingClientRect()
  const dx = x < corner.right && grid.scrollLeft > 0 ? -8 :
    x > right-24 && grid.scrollLeft + grid.clientWidth < grid.scrollWidth - 1 ? 8 : 0
  const dy = y < corner.bottom && grid.scrollTop > 0 ? -6 :
    y > bottom-14 && grid.scrollTop + grid.clientHeight < grid.scrollHeight - 1 ? 6 : 0
  if (!dx && !dy) return null
  // Crossing the edge on the way to a slot must not shift the destination.
  const now = performance.now()
  if (!edge || edge.dx !== dx || edge.dy !== dy) return {dx,dy,since:now}
  if (now - edge.since >= 350) grid.scrollBy(dx,dy)
  return edge
}

export default function PlotSubject({row,grid,onChoose,onPlot,children}) {
  const [preview,setPreview] = useState(null)
  const cancel = useRef(null)
  const dragged = useRef(false)
  useEffect(() => () => cancel.current?.(), [])

  function start(event) {
    if (!event.isPrimary || event.button !== 0 || cancel.current) return
    const {currentTarget:button,pointerId,clientX,clientY} = event
    const table = grid.current
    const controller = new AbortController()
    const options = {signal:controller.signal}
    let x = clientX, y = clientY, frame, target, edge
    dragged.current = false
    button.setPointerCapture(pointerId)

    function paint() {
      edge = scrollAtEdge(table,x,y,edge)
      const slot = slotAt(table,x,y)
      if (slot !== target) {
        target?.removeAttribute('data-drop')
        slot?.setAttribute('data-drop','')
        target = slot
      }
      const label = slot ? slot.dataset.day+' · '+timeLabel(minutes(slot.dataset.start)) : 'Choose an empty slot'
      setPreview(old => old?.x === x && old.y === y && old.label === label ? old : {x,y,label})
      frame = edge ? requestAnimationFrame(paint) : null
    }

    function queuePaint() {
      if (frame == null) frame = requestAnimationFrame(paint)
    }

    function move(e) {
      if (e.pointerId !== pointerId) return
      x = e.clientX
      y = e.clientY
      if (dragged.current) return queuePaint()
      if (Math.hypot(x-clientX,y-clientY) < 6) return
      dragged.current = true
      // A long subject list can put the entire week above the viewport.
      if (!children) table.scrollIntoView({block:'nearest',behavior:'instant'})
      window.addEventListener('scroll',queuePaint,{...options,capture:true})
      paint()
    }

    function stop() {
      controller.abort()
      cancel.current = null
      cancelAnimationFrame(frame)
      target?.removeAttribute('data-drop')
      setPreview(null)
    }

    function finish(e) {
      if (e.pointerId !== pointerId) return
      const slot = dragged.current && e.type === 'pointerup' && slotAt(table,e.clientX,e.clientY)
      stop()
      if (slot) onPlot(row,slot.dataset.day,slot.dataset.start)
      else if (dragged.current) button.scrollIntoView({block:'nearest'})
    }

    cancel.current = stop
    button.addEventListener('pointermove',move,options)
    for (const type of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(type,finish,options)
    window.addEventListener('blur',stop,options)
    window.addEventListener('keydown',e => {
      if (e.key !== 'Escape') return
      dragged.current = true
      stop()
      button.scrollIntoView({block:'nearest'})
    },options)
  }

  return <>
    <button type="button" className={children ? 'week-booking movable '+row.component : 'plot-subject'}
      aria-label={children ? 'Edit '+row.code+' '+row.component+' '+row.day+' '+timeLabel(row.start) :
        'Select '+row.item.subject_code+' '+row.component+' for scheduling'}
      title={children ? 'Drag to move or select to edit' : 'Drag to an empty slot or select this subject to schedule it'}
      data-dragging={!!preview}
      onPointerDown={start} onClick={event => {
        // Pointer capture sends a click to the handle even after a drop.
        if (!event.detail || !dragged.current) onChoose(row)
      }}>
      {children || <><svg width="12" height="20" viewBox="0 0 12 20" aria-hidden="true" fill="currentColor">
        <path d="M1 2h3v3H1zM8 2h3v3H8zM1 8h3v3H1zM8 8h3v3H8zM1 14h3v3H1zM8 14h3v3H8z"/>
      </svg>
      {row.item.subject_code} <span className={'component '+row.component}>{row.component}</span></>}
    </button>
    {preview && createPortal(<div className="plot-preview" aria-hidden="true"
      style={{'--pointer-x':preview.x+'px',top:preview.y}} data-below={preview.y < 96}>
      <strong>{row.item.subject_code} · {row.component} · {children ? duration(row.end-row.start) : duration(row.left)+' left'}</strong>
      {preview.label}
    </div>,document.body)}
  </>
}

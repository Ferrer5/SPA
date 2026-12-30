import { useState } from 'react'
import SubjectDialog from './SubjectDialog'
import { timeRange, useAvailability } from './availability'
import { reviewedMeetingIds, roomReviewRows } from './roomReview'

function RoomReview({ section, room, meetings, busy, saveRoom, recheckRooms, close }) {
  // A room query includes the entire term for this room, across all subjects.
  const {data, failed, refresh} = useAvailability(meetings[0].item.id, {room:room.id})
  const [checked,setChecked] = useState(null)
  const [error,setError] = useState('')
  const [checking,setChecking] = useState(false)
  const rows = data ? roomReviewRows(meetings,room.id,data) : []
  const ids = reviewedMeetingIds(rows,checked)
  const linked = rows.filter(m => m.shared_session).length
  const conflicts = rows.filter(m => m.reason && !m.shared_session).length
  const excluded = rows.length - ids.length - conflicts - linked

  async function recheck() {
    if (data) setChecked(ids)
    setError('')
    setChecking(true)
    if (await recheckRooms()) refresh()
    else close()
    setChecking(false)
  }

  async function apply() {
    setError('')
    try {
      await saveRoom(room.id, ids)
      close()
    } catch (err) {
      setChecked(ids)
      setError(err.message)
      refresh()
    }
  }
  return <SubjectDialog title="Review room changes" variant="room-review" locked={busy} onCancel={close}>
    <div className="subject-dialog-body">
      <strong>{section.name} · {room.name}</strong>
      <p>Only checked meetings will move. Uncheck any class that needs a different room.</p>
      {error && <p role="alert">{error}</p>}
      {data && <div className="flow-tools room-summary">
        <span role="status">{ids.length} selected · {excluded} excluded · {conflicts} {conflicts === 1 ? 'conflict' : 'conflicts'}{linked > 0 && ' · '+linked+' legacy'}</span>
        <button className="flow-link" disabled={busy} onClick={recheck}>Recheck availability</button>
      </div>}
      {failed ? <p role="alert">Could not check room availability. <button className="flow-link" disabled={busy} onClick={recheck}>Retry</button></p>
        : !data ? <p role="status">Checking room availability…</p>
        : rows.map(m => <label key={m.id} className="room-meeting">
          <input type="checkbox" checked={ids.includes(m.id)} disabled={!!m.reason || busy}
            onChange={e => setChecked(e.target.checked ? [...ids,m.id] : ids.filter(id => id !== m.id))}/>
          <span><strong>{m.code} · {m.component}</strong> · {m.day} {timeRange(m.start,m.end)}
            <small>Current room · {m.room_name}</small>
            {m.reason && <small className="room-warning">{m.reason}</small>}
          </span>
        </label>)}
      {data && !ids.length && <p role="status">No meetings selected. All existing rooms will stay the same.</p>}
    </div>
    <footer className="flow-tools">
      <button className="secondary" onClick={close} disabled={busy}>Cancel</button>
      <button className="primary" disabled={busy || !data || !ids.length} onClick={apply}>
        {checking ? 'Checking…' : busy ? 'Applying…' : data ? 'Move '+ids.length+(ids.length === 1 ? ' meeting' : ' meetings') : 'Move meetings'}
      </button>
    </footer>
  </SubjectDialog>
}

export default function SectionRoom({ section, activeRooms, defaultRoom, meetings, busy, saveRoom, recheckRooms, notify, children }) {
  const [review,setReview] = useState(false)
  const inactive = section.default_room && !defaultRoom
  const changes = defaultRoom ? meetings.filter(m => m.room !== defaultRoom.id) : []
  const canMove = changes.some(m => !m.shared_session)
  return <>
    <label className="room-picker">Default room
      <select aria-label="Default room" aria-describedby="room-hint" value={section.default_room ?? ''}
        disabled={!activeRooms.length && !inactive}
        onChange={e => saveRoom(Number(e.target.value) || null).catch(err => notify(err.message))}>
        <option value="">Choose per meeting</option>
        {inactive && <option value={section.default_room} disabled>Room unavailable</option>}
        {activeRooms.map(room => <option value={room.id} key={room.id}>{room.name}</option>)}
      </select>
    </label>
    {children}
    <div className="room-hint flow-tools">
      <span id="room-hint">{!activeRooms.length ? 'Add or reactivate a room in Rooms to schedule classes.'
        : inactive ? 'The saved room is unavailable. Choose another room.'
        : !defaultRoom ? 'Choose a default to fill in the room for new meetings.'
        : changes.length && !canMove ? 'Review the legacy meeting records before changing rooms.'
        : 'New meetings use this room. You can change it for individual classes.'}</span>
      {canMove && <button className="flow-link" onClick={() => setReview(true)}>Apply to existing meetings</button>}
    </div>
    {review && canMove && <RoomReview {...{section,saveRoom,recheckRooms,busy}} room={defaultRoom}
      meetings={changes} close={() => setReview(false)}/>}
  </>
}

import { BookIcon, BuildingIcon, CalendarIcon, SettingsIcon, UploadIcon, UsersIcon } from './icons'

const destinations = [
  ['director', 'School Year', CalendarIcon],
  ['teachers', 'Teachers', UsersIcon],
  ['subjects', 'All Subjects', BookIcon],
  ['rooms', 'Rooms', BuildingIcon],
  ['import', 'Subject Import', UploadIcon],
  ['settings', 'School Settings', SettingsIcon],
]

export default function DirectorSidebar({ view, onNavigate }) {
  const active = ['schoolyear', 'curriculum'].includes(view) ? 'director' : view
  return (
    <aside className="director-sidebar">
      <p className="manage-label">Manage</p>
      <nav aria-label="Director folders">
        {destinations.map(([id, label, Icon]) => (
          <button key={id} type="button" className="sidebar-item"
            aria-current={id === active ? 'page' : undefined} onClick={() => onNavigate(id)}>
            <Icon />
            {label}
          </button>
        ))}
      </nav>
    </aside>
  )
}

function OutlineIcon({ children, className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

export function CalendarIcon() {
  return <OutlineIcon><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></OutlineIcon>
}

export function FolderIcon() {
  return <OutlineIcon><path d="M2 7a2 2 0 0 1 2-2h6l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z" /></OutlineIcon>
}

export function UsersIcon() {
  return <OutlineIcon><circle cx="9" cy="8" r="3.5" /><path d="M2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 4 5v1" /></OutlineIcon>
}

export function BookIcon() {
  return <OutlineIcon><path d="M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14" /></OutlineIcon>
}

export function BuildingIcon() {
  return <OutlineIcon><path d="M3 21h18M5 21V3h14v18M9 7h1m4 0h1M9 11h1m4 0h1m-5 10v-5h4v5" /></OutlineIcon>
}

export function UploadIcon() {
  return <OutlineIcon><path d="M12 16V3m-5 5 5-5 5 5M3 16v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3" /></OutlineIcon>
}

export function SettingsIcon() {
  return <OutlineIcon><circle cx="12" cy="12" r="3" /><path d="m10 2-.6 2.4-2.2 1.3-2.4-.6-2 3.5 1.8 1.8v3.2l-1.8 1.8 2 3.5 2.4-.6 2.2 1.3L10 22h4l.6-2.4 2.2-1.3 2.4.6 2-3.5-1.8-1.8v-3.2l1.8-1.8-2-3.5-2.4.6-2.2-1.3L14 2Z" /></OutlineIcon>
}

export function MenuIcon() {
  return <OutlineIcon><path d="M3 6h18M3 12h18M3 18h18" /></OutlineIcon>
}

export function CloseIcon() {
  return <OutlineIcon><path d="m6 6 12 12M18 6 6 18" /></OutlineIcon>
}

export function ChevronIcon({ className }) {
  return <OutlineIcon className={className}><path d="m9 5 7 7-7 7" /></OutlineIcon>
}

export function SearchIcon() {
  return <OutlineIcon><circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" /></OutlineIcon>
}

export function PlusIcon() {
  return <OutlineIcon><path d="M12 4v16M4 12h16" /></OutlineIcon>
}

export function CheckIcon() {
  return <OutlineIcon><path d="m4 12 5 5L20 6" /></OutlineIcon>
}

export function WarnIcon() {
  return <OutlineIcon><path d="M12 3 1.5 21h21L12 3Zm0 6v5m0 3v.2" /></OutlineIcon>
}

export function InfoIcon() {
  return <OutlineIcon><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-9v.2" /></OutlineIcon>
}

export function PrintIcon() {
  return <OutlineIcon><path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11.5h1" /></OutlineIcon>
}

export function EditIcon() {
  return <OutlineIcon><path d="m15 5 4 4M4 16 17 3l4 4L8 20l-5 1z" /></OutlineIcon>
}

export function ArrowLeftIcon() {
  return <OutlineIcon><path d="M20 12H4m7-7-7 7 7 7" /></OutlineIcon>
}
